import Foundation
import SwiftUI
import UIKit
import CoreImage
import ImageIO

@MainActor
final class BoardStorageManager: ObservableObject {
    @Published var boards: [Board] = []
    @Published var activeBoardID: UUID?
    @Published var selectedItemIDs: Set<UUID> = []
    @Published var lastStatusMessage: String?

    private let fileManager = FileManager.default
    private let ciContext = CIContext(options: [.useSoftwareRenderer: false])
    private let thumbnailCache = NSCache<NSString, UIImage>()
    private let filteredCache = NSCache<NSString, UIImage>()
    private var saveWorkItem: DispatchWorkItem?

    private let supportedImageExtensions: Set<String> = [
        "png", "jpg", "jpeg", "heic", "heif", "webp", "bmp", "tif", "tiff"
    ]

    init() {
        thumbnailCache.countLimit = 120
        thumbnailCache.totalCostLimit = 64 * 1024 * 1024 // ~64MB to stay friendly with Procreate
        filteredCache.countLimit = 60
        filteredCache.totalCostLimit = 48 * 1024 * 1024
        loadAllBoards()
        if boards.isEmpty {
            let initial = createBoard(name: "메인 레퍼런스 보드")
            activeBoardID = initial.id
        } else {
            activeBoardID = boards.first?.id
        }
    }

    // MARK: - Active Board Accessors

    var activeBoardIndex: Int? {
        guard let id = activeBoardID else { return nil }
        return boards.firstIndex(where: { $0.id == id })
    }

    var activeBoard: Board? {
        get {
            guard let idx = activeBoardIndex else { return nil }
            return boards[idx]
        }
        set {
            guard let newValue, let idx = boards.firstIndex(where: { $0.id == newValue.id }) else { return }
            boards[idx] = newValue
            boards[idx].updatedAt = Date()
            scheduleSave(board: boards[idx])
        }
    }

    var primarySelectedItem: CanvasImageItem? {
        guard let board = activeBoard, let id = selectedItemIDs.first else { return nil }
        return board.items.first(where: { $0.id == id })
    }

    // MARK: - Directories

    private var rootBoardsURL: URL {
        let docs = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first!
        let url = docs.appendingPathComponent("RefStageBoards", isDirectory: true)
        if !fileManager.fileExists(atPath: url.path) {
            try? fileManager.createDirectory(at: url, withIntermediateDirectories: true)
        }
        return url
    }

    func boardDirectoryURL(for boardID: UUID) -> URL {
        let url = rootBoardsURL.appendingPathComponent(boardID.uuidString, isDirectory: true)
        if !fileManager.fileExists(atPath: url.path) {
            try? fileManager.createDirectory(at: url, withIntermediateDirectories: true)
        }
        return url
    }

    func imagesDirectoryURL(for boardID: UUID) -> URL {
        let url = boardDirectoryURL(for: boardID).appendingPathComponent("Images", isDirectory: true)
        if !fileManager.fileExists(atPath: url.path) {
            try? fileManager.createDirectory(at: url, withIntermediateDirectories: true)
        }
        return url
    }

    func imageFileURL(boardID: UUID, fileName: String) -> URL {
        imagesDirectoryURL(for: boardID).appendingPathComponent(fileName)
    }

    func sketchFileURL(for boardID: UUID) -> URL {
        boardDirectoryURL(for: boardID).appendingPathComponent("sketch_layer.png")
    }

    // MARK: - Persistence

    func loadAllBoards() {
        guard let entries = try? fileManager.contentsOfDirectory(
            at: rootBoardsURL,
            includingPropertiesForKeys: [.isDirectoryKey],
            options: [.skipsHiddenFiles]
        ) else { return }

        var loaded: [Board] = []
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601

        for dir in entries {
            let metaURL = dir.appendingPathComponent("board.json")
            if let data = try? Data(contentsOf: metaURL),
               let board = try? decoder.decode(Board.self, from: data) {
                loaded.append(board)
            }
        }
        boards = loaded.sorted(by: { $0.updatedAt > $1.updatedAt })
    }

    @discardableResult
    func createBoard(name: String) -> Board {
        let board = Board(name: name)
        boards.insert(board, at: 0)
        activeBoardID = board.id
        selectedItemIDs.removeAll()
        saveImmediately(board: board)
        return board
    }

    func deleteBoard(id: UUID) {
        boards.removeAll(where: { $0.id == id })
        let dir = boardDirectoryURL(for: id)
        try? fileManager.removeItem(at: dir)
        if boards.isEmpty {
            let fresh = createBoard(name: "새 레퍼런스 보드")
            activeBoardID = fresh.id
        } else if activeBoardID == id {
            activeBoardID = boards.first?.id
        }
        selectedItemIDs.removeAll()
    }

    func renameActiveBoard(to newName: String) {
        let trimmed = newName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, var board = activeBoard else { return }
        board.name = trimmed
        activeBoard = board
    }

    func scheduleSave(board: Board) {
        saveWorkItem?.cancel()
        let item = DispatchWorkItem { [weak self] in
            Task { @MainActor [weak self] in
                self?.saveImmediately(board: board)
            }
        }
        saveWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35, execute: item)
    }

    func saveImmediately(board: Board) {
        let metaURL = boardDirectoryURL(for: board.id).appendingPathComponent("board.json")
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.dateEncodingStrategy = .iso8601
        if let data = try? encoder.encode(board) {
            try? data.write(to: metaURL, options: [.atomic])
        }
    }

    // MARK: - Image Import (Folder, Files, UIImage, 3D Snapshots)

    func importFolder(at folderURL: URL) {
        guard activeBoard != nil else { return }
        let accessed = folderURL.startAccessingSecurityScopedResource()
        defer {
            if accessed { folderURL.stopAccessingSecurityScopedResource() }
        }

        var foundURLs: [URL] = []
        if let enumerator = fileManager.enumerator(
            at: folderURL,
            includingPropertiesForKeys: [.isRegularFileKey],
            options: [.skipsHiddenFiles]
        ) {
            for case let fileURL as URL in enumerator {
                let ext = fileURL.pathExtension.lowercased()
                if supportedImageExtensions.contains(ext) {
                    foundURLs.append(fileURL)
                }
            }
        }
        foundURLs.sort { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
        guard !foundURLs.isEmpty else {
            showStatus("폴더 안에서 이미지를 찾지 못했습니다.")
            return
        }

        var importedImages: [(UIImage, String)] = []
        for url in foundURLs.prefix(60) {
            if let img = loadDownsampledImage(from: url, maxPixelSize: 2048) {
                importedImages.append((img, url.deletingPathExtension().lastPathComponent))
            }
        }
        addBatchImages(importedImages)
        showStatus("폴더에서 \(importedImages.count)장을 캔버스에 정렬했습니다.")
    }

    func importImageFiles(urls: [URL]) {
        var loaded: [(UIImage, String)] = []
        for url in urls {
            let accessed = url.startAccessingSecurityScopedResource()
            defer {
                if accessed { url.stopAccessingSecurityScopedResource() }
            }
            if let img = loadDownsampledImage(from: url, maxPixelSize: 2048) {
                loaded.append((img, url.deletingPathExtension().lastPathComponent))
            }
        }
        if !loaded.isEmpty {
            addBatchImages(loaded)
            showStatus("\(loaded.count)장의 이미지를 추가했습니다.")
        }
    }

    @discardableResult
    func addImage(_ image: UIImage, title: String = "", at point: CGPoint? = nil, linked3D: Embedded3DScene? = nil) -> CanvasImageItem? {
        guard var board = activeBoard else { return nil }
        guard let fileName = saveImageToDisk(image, boardID: board.id) else { return nil }

        let targetWidth: Double = 220.0
        let ratio = image.size.height > 0 ? Double(image.size.width / image.size.height) : 1.0
        let targetHeight = max(80.0, min(420.0, targetWidth / max(ratio, 0.25)))
        let finalWidth = targetHeight * ratio

        let centerX: Double
        let centerY: Double
        if let pt = point {
            centerX = Double(pt.x)
            centerY = Double(pt.y)
        } else {
            // Place near current viewport center with slight cascade offset
            let cascade = Double(board.items.count % 6) * 18.0
            centerX = -board.viewportOffsetX + 160.0 + cascade
            centerY = -board.viewportOffsetY + 220.0 + cascade
        }

        let maxZ = (board.items.map(\.zIndex).max() ?? 0) + 1
        let item = CanvasImageItem(
            fileName: fileName,
            title: title,
            x: centerX,
            y: centerY,
            width: finalWidth,
            height: targetHeight,
            zIndex: maxZ,
            linked3DScene: linked3D
        )
        board.items.append(item)
        activeBoard = board
        selectedItemIDs = [item.id]
        return item
    }

    func update3DSnapshot(itemID: UUID, newImage: UIImage, scene: Embedded3DScene) {
        guard var board = activeBoard,
              let idx = board.items.firstIndex(where: { $0.id == itemID }) else { return }

        let oldFile = board.items[idx].fileName
        if let newFile = saveImageToDisk(newImage, boardID: board.id) {
            let oldURL = imageFileURL(boardID: board.id, fileName: oldFile)
            try? fileManager.removeItem(at: oldURL)
            thumbnailCache.removeObject(forKey: oldFile as NSString)
            board.items[idx].fileName = newFile
            board.items[idx].linked3DScene = scene
            let ratio = newImage.size.height > 0 ? Double(newImage.size.width / newImage.size.height) : 1.0
            board.items[idx].height = board.items[idx].width / max(ratio, 0.25)
            activeBoard = board
            filteredCache.removeAllObjects()
            showStatus("3D 장면 카드를 업데이트했습니다.")
        }
    }

    func addBatchImages(_ images: [(UIImage, String)]) {
        guard var board = activeBoard, !images.isEmpty else { return }

        let columns = max(2, min(4, Int(ceil(sqrt(Double(images.count))))))
        let cellWidth: Double = 190.0
        let gap: Double = 18.0
        let startX = -board.viewportOffsetX + 36.0
        let startY = -board.viewportOffsetY + 80.0
        var maxZ = (board.items.map(\.zIndex).max() ?? 0)

        var colHeights = Array(repeating: startY, count: columns)
        var newIDs: Set<UUID> = []

        for (index, entry) in images.enumerated() {
            let (image, title) = entry
            guard let fileName = saveImageToDisk(image, boardID: board.id) else { continue }
            let col = index % columns
            let ratio = image.size.height > 0 ? Double(image.size.width / image.size.height) : 1.0
            let height = max(70.0, min(320.0, cellWidth / max(ratio, 0.25)))
            let x = startX + Double(col) * (cellWidth + gap) + cellWidth * 0.5
            let y = colHeights[col] + height * 0.5
            colHeights[col] += height + gap
            maxZ += 1

            let item = CanvasImageItem(
                fileName: fileName,
                title: title,
                x: x,
                y: y,
                width: cellWidth,
                height: height,
                zIndex: maxZ
            )
            board.items.append(item)
            newIDs.insert(item.id)
        }

        activeBoard = board
        selectedItemIDs = newIDs
    }

    // MARK: - Item Updates & Auto Arrange

    func updateItem(_ updated: CanvasImageItem) {
        guard var board = activeBoard,
              let idx = board.items.firstIndex(where: { $0.id == updated.id }) else { return }
        board.items[idx] = updated
        activeBoard = board
    }

    func bringToFront(itemID: UUID) {
        guard var board = activeBoard,
              let idx = board.items.firstIndex(where: { $0.id == itemID }) else { return }
        let maxZ = (board.items.map(\.zIndex).max() ?? 0) + 1
        board.items[idx].zIndex = maxZ
        activeBoard = board
    }

    func deleteSelectedItems() {
        guard var board = activeBoard, !selectedItemIDs.isEmpty else { return }
        let toDelete = board.items.filter { selectedItemIDs.contains($0.id) }
        for item in toDelete {
            let url = imageFileURL(boardID: board.id, fileName: item.fileName)
            try? fileManager.removeItem(at: url)
            thumbnailCache.removeObject(forKey: item.fileName as NSString)
        }
        board.items.removeAll { selectedItemIDs.contains($0.id) }
        selectedItemIDs.removeAll()
        activeBoard = board
    }

    func autoArrange(style: AutoArrangeStyle) {
        guard var board = activeBoard, !board.items.isEmpty else { return }
        let targetIndices: [Int]
        if selectedItemIDs.count >= 2 {
            targetIndices = board.items.indices.filter { selectedItemIDs.contains(board.items[$0].id) && !board.items[$0].isLocked }
        } else {
            targetIndices = board.items.indices.filter { !board.items[$0].isLocked }
        }
        guard !targetIndices.isEmpty else { return }

        let gap: Double = 16.0
        let standardWidth: Double = 190.0
        let anchorX = targetIndices.map { board.items[$0].x }.min() ?? 100.0
        let anchorY = targetIndices.map { board.items[$0].y }.min() ?? 100.0

        switch style {
        case .grid:
            let cols = max(2, min(4, Int(ceil(sqrt(Double(targetIndices.count))))))
            var colY = Array(repeating: anchorY, count: cols)
            for (i, idx) in targetIndices.enumerated() {
                let col = i % cols
                let ratio = board.items[idx].aspectRatio
                let h = max(70.0, standardWidth / max(ratio, 0.25))
                board.items[idx].width = standardWidth
                board.items[idx].height = h
                board.items[idx].rotationDegrees = 0
                board.items[idx].x = anchorX + Double(col) * (standardWidth + gap) + standardWidth * 0.5
                board.items[idx].y = colY[col] + h * 0.5
                colY[col] += h + gap
            }
        case .row:
            var cursorX = anchorX
            for idx in targetIndices {
                let ratio = board.items[idx].aspectRatio
                let h = 180.0
                let w = max(80.0, h * ratio)
                board.items[idx].width = w
                board.items[idx].height = h
                board.items[idx].rotationDegrees = 0
                board.items[idx].x = cursorX + w * 0.5
                board.items[idx].y = anchorY + h * 0.5
                cursorX += w + gap
            }
        case .column:
            var cursorY = anchorY
            for idx in targetIndices {
                let ratio = board.items[idx].aspectRatio
                let w = standardWidth
                let h = max(70.0, w / max(ratio, 0.25))
                board.items[idx].width = w
                board.items[idx].height = h
                board.items[idx].rotationDegrees = 0
                board.items[idx].x = anchorX + w * 0.5
                board.items[idx].y = cursorY + h * 0.5
                cursorY += h + gap
            }
        }

        activeBoard = board
        showStatus("\(style.rawValue) 완료")
    }

    // MARK: - Sticky Notes & Palettes

    func addStickyNote() {
        guard var board = activeBoard else { return }
        let note = StickyNoteItem(
            text: "빛 방향 / 재질 메모",
            x: -board.viewportOffsetX + 160,
            y: -board.viewportOffsetY + 180
        )
        board.stickyNotes.append(note)
        activeBoard = board
    }

    func updateStickyNote(_ note: StickyNoteItem) {
        guard var board = activeBoard,
              let idx = board.stickyNotes.firstIndex(where: { $0.id == note.id }) else { return }
        board.stickyNotes[idx] = note
        activeBoard = board
    }

    func deleteStickyNote(id: UUID) {
        guard var board = activeBoard else { return }
        board.stickyNotes.removeAll { $0.id == id }
        activeBoard = board
    }

    func addPalette(_ palette: ColorPalette) {
        guard var board = activeBoard else { return }
        board.palettes.insert(palette, at: 0)
        activeBoard = board
    }

    func deletePalette(id: UUID) {
        guard var board = activeBoard else { return }
        board.palettes.removeAll { $0.id == id }
        activeBoard = board
    }

    func appendColorToFirstPalette(_ color: SwatchColor) {
        guard var board = activeBoard else { return }
        if board.palettes.isEmpty {
            board.palettes.append(ColorPalette(name: "스포이드 팔레트", colors: [color]))
        } else {
            if board.palettes[0].colors.count < 30 {
                board.palettes[0].colors.append(color)
            }
        }
        activeBoard = board
        showStatus("색상 \(color.hexString) 저장됨")
    }

    // MARK: - LOD Image Loading & CoreImage Filtering

    private func saveImageToDisk(_ image: UIImage, boardID: UUID) -> String? {
        let fileName = "\(UUID().uuidString).jpg"
        let url = imageFileURL(boardID: boardID, fileName: fileName)
        let data = image.jpegData(compressionQuality: 0.90) ?? image.pngData()
        guard let imageData = data else { return nil }
        do {
            try imageData.write(to: url, options: [.atomic])
            thumbnailCache.setObject(image, forKey: fileName as NSString)
            return fileName
        } catch {
            return nil
        }
    }

    func loadThumbnail(for item: CanvasImageItem, maxPixelSize: CGFloat = 1024) -> UIImage? {
        guard let boardID = activeBoardID else { return nil }
        let cacheKey = "\(item.fileName)_\(Int(maxPixelSize))" as NSString
        if let cached = thumbnailCache.object(forKey: cacheKey) {
            return cached
        }
        let url = imageFileURL(boardID: boardID, fileName: item.fileName)
        guard let img = loadDownsampledImage(from: url, maxPixelSize: maxPixelSize) else { return nil }
        thumbnailCache.setObject(img, forKey: cacheKey)
        return img
    }

    func loadFullImage(for item: CanvasImageItem) -> UIImage? {
        guard let boardID = activeBoardID else { return nil }
        let url = imageFileURL(boardID: boardID, fileName: item.fileName)
        return UIImage(contentsOfFile: url.path)
    }

    /// 캔버스 표시 및 Procreate 드래그 내보내기용 (크롭/반전/흑백/명도 단계화 반영)
    func renderedImage(for item: CanvasImageItem, globalGrayscale: Bool, forExport: Bool = false) -> UIImage? {
        let effectiveGray = item.isGrayscale || globalGrayscale
        let key = "\(item.fileName)_\(effectiveGray)_\(item.posterizeLevels)_\(item.isFlippedHorizontal)_\(item.isFlippedVertical)_\(item.cropRect.x)_\(item.cropRect.y)_\(item.cropRect.width)_\(item.cropRect.height)_\(forExport)" as NSString

        if !forExport, let cached = filteredCache.object(forKey: key) {
            return cached
        }

        guard let base = forExport ? loadFullImage(for: item) : loadThumbnail(for: item, maxPixelSize: 1024) else {
            return nil
        }

        // Fast path: no crop, no filter, no export flip needed
        if item.cropRect.isFull && !effectiveGray && item.posterizeLevels == 0 && !(forExport && (item.isFlippedHorizontal || item.isFlippedVertical)) {
            return base
        }

        var working = base

        // 1. Non-destructive Crop
        if !item.cropRect.isFull, let cg = working.cgImage {
            let w = CGFloat(cg.width)
            let h = CGFloat(cg.height)
            let rect = CGRect(
                x: CGFloat(item.cropRect.x) * w,
                y: CGFloat(item.cropRect.y) * h,
                width: max(8, CGFloat(item.cropRect.width) * w),
                height: max(8, CGFloat(item.cropRect.height) * h)
            ).integral
            if let cropped = cg.cropping(to: rect) {
                working = UIImage(cgImage: cropped, scale: working.scale, orientation: working.imageOrientation)
            }
        }

        // 2. CoreImage Grayscale & Posterize (Value Check)
        if effectiveGray || item.posterizeLevels >= 2 {
            if var ciImage = CIImage(image: working) {
                if effectiveGray {
                    let mono = CIFilter(name: "CIPhotoEffectMono")
                    mono?.setValue(ciImage, forKey: kCIInputImageKey)
                    if let out = mono?.outputImage { ciImage = out }
                }
                if item.posterizeLevels >= 2 {
                    let poster = CIFilter(name: "CIColorPosterize")
                    poster?.setValue(ciImage, forKey: kCIInputImageKey)
                    poster?.setValue(Double(item.posterizeLevels), forKey: "inputLevels")
                    if let out = poster?.outputImage { ciImage = out }
                }
                if let cgOut = ciContext.createCGImage(ciImage, from: ciImage.extent) {
                    working = UIImage(cgImage: cgOut, scale: working.scale, orientation: .up)
                }
            }
        }

        // 3. Bake flip when exporting to Procreate
        if forExport && (item.isFlippedHorizontal || item.isFlippedVertical) {
            let renderer = UIGraphicsImageRenderer(size: working.size)
            working = renderer.image { ctx in
                let cgCtx = ctx.cgContext
                cgCtx.translateBy(x: working.size.width * 0.5, y: working.size.height * 0.5)
                cgCtx.scaleBy(
                    x: item.isFlippedHorizontal ? -1 : 1,
                    y: item.isFlippedVertical ? -1 : 1
                )
                working.draw(in: CGRect(
                    x: -working.size.width * 0.5,
                    y: -working.size.height * 0.5,
                    width: working.size.width,
                    height: working.size.height
                ))
            }
        }

        if !forExport {
            filteredCache.setObject(working, forKey: key)
        }
        return working
    }

    func loadDownsampledImage(from url: URL, maxPixelSize: CGFloat) -> UIImage? {
        let sourceOptions: [CFString: Any] = [kCGImageSourceShouldCache: false]
        guard let source = CGImageSourceCreateWithURL(url as CFURL, sourceOptions as CFDictionary) else {
            return UIImage(contentsOfFile: url.path)
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixelSize
        ]
        guard let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            return UIImage(contentsOfFile: url.path)
        }
        return UIImage(cgImage: cgImage)
    }

    func showStatus(_ message: String) {
        lastStatusMessage = message
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in
            Task { @MainActor [weak self] in
                if self?.lastStatusMessage == message {
                    self?.lastStatusMessage = nil
                }
            }
        }
    }
}
