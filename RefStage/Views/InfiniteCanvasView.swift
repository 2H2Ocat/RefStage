import SwiftUI
import UIKit

struct InfiniteCanvasView: View {
    @ObservedObject var storage: BoardStorageManager
    @ObservedObject var sketchController: SketchLayerController
    @Binding var toolMode: WorkspaceToolMode
    @Binding var multiSelectMode: Bool
    @Binding var focusedItemID: UUID?
    let onInspectItem: (CanvasImageItem) -> Void
    let onEditLinked3D: (CanvasImageItem, Embedded3DScene) -> Void

    @State private var viewportOffset: CGSize = .zero
    @State private var viewportScale: CGFloat = 1.0
    @State private var panStartOffset: CGSize = .zero
    @State private var pinchStartScale: CGFloat = 1.0

    // Live item drag & resize offsets
    @State private var draggingItemID: UUID?
    @State private var draggingItemDelta: CGSize = .zero
    @State private var resizingItemID: UUID?
    @State private var resizingStartSize: CGSize = .zero

    // Eyedropper Loupe State
    @State private var loupeScreenPoint: CGPoint?
    @State private var loupeColor: SwatchColor?

    // Ruler & Protractor State (Screen space overlay)
    @State private var rulerStart: CGPoint = CGPoint(x: 90, y: 180)
    @State private var rulerEnd: CGPoint = CGPoint(x: 90, y: 260)
    @State private var rulerSegments: Int = 8

    var body: some View {
        GeometryReader { geo in
            ZStack {
                // 1. Subtle Dark Studio Background + Infinite Dot Grid
                canvasBackground(size: geo.size)

                // 2. World Coordinate Layer (Images + Sketch + Sticky Notes)
                if let board = storage.activeBoard {
                    ZStack(alignment: .topLeading) {
                        // Reference Images sorted by zIndex
                        ForEach(board.items.sorted(by: { $0.zIndex < $1.zIndex })) { item in
                            canvasImageCard(item: item, board: board)
                        }

                        // Free Sketch / Color Mixing / Smudge Layer (Over-painting & empty space mixing!)
                        if board.showAnnotations, let sketchImage = sketchController.currentImage() {
                            Image(uiImage: sketchImage)
                                .resizable()
                                .interpolation(.high)
                                .frame(
                                    width: CGFloat(sketchController.canvasSize),
                                    height: CGFloat(sketchController.canvasSize)
                                )
                                .position(x: 0, y: 0)
                                .allowsHitTesting(false)
                                .id(sketchController.revision)
                        }

                        // Sticky Notes
                        if board.showAnnotations {
                            ForEach(board.stickyNotes) { note in
                                StickyNoteCardView(
                                    note: note,
                                    scale: viewportScale,
                                    onUpdate: { storage.updateStickyNote($0) },
                                    onDelete: { storage.deleteStickyNote(id: note.id) }
                                )
                            }
                        }
                    }
                    .frame(width: 1, height: 1, alignment: .topLeading)
                    .scaleEffect(
                        x: board.isGlobalFlippedHorizontal ? -viewportScale : viewportScale,
                        y: viewportScale,
                        anchor: .topLeading
                    )
                    .offset(
                        x: board.isGlobalFlippedHorizontal ? (geo.size.width - viewportOffset.width) : viewportOffset.width,
                        y: viewportOffset.height
                    )
                }

                // 3. Pencil Drawing / Smudge / Eyedropper Touch Layer
                PencilDrawingOverlay(
                    toolMode: toolMode,
                    viewportOffset: viewportOffset,
                    viewportScale: viewportScale,
                    controller: sketchController,
                    onStrokeEnded: {
                        if let boardID = storage.activeBoardID {
                            sketchController.saveSketch(to: storage.sketchFileURL(for: boardID))
                        }
                    },
                    onEyedropperSample: { screenPt, worldPt in
                        loupeScreenPoint = screenPt
                        if let sampled = sampleCanvasColor(at: worldPt) {
                            loupeColor = sampled
                            sketchController.brushColor = sampled
                        }
                    },
                    onEyedropperEnded: {
                        loupeScreenPoint = nil
                    }
                )

                // 4. External Drop Receiver (Safari / Pinterest / Photos -> Canvas)
                ExternalImageDropReceiver { images, dropPoint in
                    let worldPt = screenToWorld(dropPoint)
                    for (idx, img) in images.enumerated() {
                        let pt = CGPoint(
                            x: worldPt.x + CGFloat(idx) * 24,
                            y: worldPt.y + CGFloat(idx) * 24
                        )
                        storage.addImage(img, title: "드롭 자료", at: pt)
                    }
                    storage.showStatus("\(images.count)장의 이미지를 캔버스에 추가했습니다.")
                }

                // 5. Proportion Ruler & Protractor Overlay
                if toolMode == .ruler {
                    RulerProtractorOverlayView(
                        startPoint: $rulerStart,
                        endPoint: $rulerEnd,
                        segments: $rulerSegments
                    )
                }

                // 6. Eyedropper Loupe HUD
                if let pt = loupeScreenPoint, let color = loupeColor {
                    EyedropperLoupeView(color: color)
                        .position(x: min(max(pt.x, 56), geo.size.width - 56), y: max(68, pt.y - 76))
                        .allowsHitTesting(false)
                }

                // 7. Focus Mode Full-Screen Image Overlay (Double-tap to toggle)
                if let focusID = focusedItemID,
                   let board = storage.activeBoard,
                   let focusItem = board.items.first(where: { $0.id == focusID }),
                   let uiImage = storage.renderedImage(for: focusItem, globalGrayscale: board.isGlobalGrayscale) {
                    FocusOverlayView(
                        image: uiImage,
                        item: focusItem,
                        onClose: { focusedItemID = nil }
                    )
                }

                // 8. Empty Canvas Hint
                if let board = storage.activeBoard, board.items.isEmpty && toolMode == .arrange {
                    VStack(spacing: 10) {
                        Image(systemName: "photo.on.rectangle.angled")
                            .font(.system(size: 36))
                            .foregroundColor(.secondary)
                        Text("폴더나 사진을 추가하거나\n사파리·사진 앱에서 드래그해 올리세요")
                            .font(.subheadline)
                            .multilineTextAlignment(.center)
                            .foregroundColor(.secondary)
                        Text("캔버스 이미지를 꾹 누르면 Procreate로 드래그 복사됩니다")
                            .font(.caption2)
                            .foregroundColor(.secondary.opacity(0.8))
                    }
                    .padding(20)
                    .allowsHitTesting(false)
                }
            }
            .clipped()
            .contentShape(Rectangle())
            .gesture(toolMode == .arrange ? canvasPanAndZoomGesture : nil)
            .onTapGesture {
                if toolMode == .arrange {
                    storage.selectedItemIDs.removeAll()
                }
            }
            .onAppear {
                syncViewportFromBoard()
            }
            .onChange(of: storage.activeBoardID) { _ in
                syncViewportFromBoard()
            }
        }
    }

    // MARK: - Background Grid

    private func canvasBackground(size: CGSize) -> some View {
        ZStack {
            Color.black
            Canvas { ctx, canvasSize in
                let step = max(18.0, 32.0 * viewportScale)
                let startX = viewportOffset.width.truncatingRemainder(dividingBy: step)
                let startY = viewportOffset.height.truncatingRemainder(dividingBy: step)
                var x = startX
                while x < canvasSize.width {
                    var y = startY
                    while y < canvasSize.height {
                        let rect = CGRect(x: x - 1, y: y - 1, width: 2, height: 2)
                        ctx.fill(Path(ellipseIn: rect), with: .color(Color.white.opacity(0.22)))
                        y += step
                    }
                    x += step
                }
            }
        }
    }

    // MARK: - Canvas Pan & Pinch Gestures

    private var canvasPanAndZoomGesture: some Gesture {
        let drag = DragGesture(minimumDistance: 4)
            .onChanged { value in
                viewportOffset = CGSize(
                    width: panStartOffset.width + value.translation.width,
                    height: panStartOffset.height + value.translation.height
                )
            }
            .onEnded { _ in
                panStartOffset = viewportOffset
                persistViewportToBoard()
            }

        let magnify = MagnificationGesture()
            .onChanged { value in
                let next = pinchStartScale * value
                viewportScale = min(max(next, 0.2), 4.0)
            }
            .onEnded { _ in
                pinchStartScale = viewportScale
                persistViewportToBoard()
            }

        return SimultaneousGesture(drag, magnify)
    }

    // MARK: - Individual Reference Image Card

    @ViewBuilder
    private func canvasImageCard(item: CanvasImageItem, board: Board) -> some View {
        let isSelected = storage.selectedItemIDs.contains(item.id)
        let activeDelta = (draggingItemID == item.id) ? draggingItemDelta : .zero
        let uiImage = storage.renderedImage(for: item, globalGrayscale: board.isGlobalGrayscale)

        ZStack(alignment: .topLeading) {
            if let img = uiImage {
                Image(uiImage: img)
                    .resizable()
                    .scaledToFill()
                    .frame(width: item.width, height: item.height)
                    .scaleEffect(
                        x: item.isFlippedHorizontal ? -1 : 1,
                        y: item.isFlippedVertical ? -1 : 1
                    )
                    .clipped()
                    .overlay {
                        if item.gridMode != .none {
                            ImageGridOverlayView(mode: item.gridMode, divisions: item.gridDivisions)
                                .allowsHitTesting(false)
                        }
                    }
            } else {
                Rectangle()
                    .fill(Color.gray.opacity(0.25))
                    .frame(width: item.width, height: item.height)
            }

            // Selection Border
            if isSelected {
                Rectangle()
                    .stroke(Color.accentColor, lineWidth: max(2.0 / viewportScale, 1.5))
                    .frame(width: item.width, height: item.height)
                    .allowsHitTesting(false)
            }

            // Native Long-Press Procreate Drag & Drop + Immediate Canvas Move
            if toolMode == .arrange {
                ProcreateImageDragView(
                    imageProvider: {
                        storage.renderedImage(for: item, globalGrayscale: board.isGlobalGrayscale, forExport: true)
                    },
                    onTap: {
                        if multiSelectMode {
                            if storage.selectedItemIDs.contains(item.id) {
                                storage.selectedItemIDs.remove(item.id)
                            } else {
                                storage.selectedItemIDs.insert(item.id)
                            }
                        } else {
                            storage.selectedItemIDs = [item.id]
                            storage.bringToFront(itemID: item.id)
                        }
                    },
                    onDoubleTap: {
                        focusedItemID = item.id
                    },
                    onDragMoved: item.isLocked ? nil : { delta in
                        if draggingItemID != item.id {
                            draggingItemID = item.id
                            storage.bringToFront(itemID: item.id)
                            if !multiSelectMode {
                                storage.selectedItemIDs = [item.id]
                            }
                        }
                        draggingItemDelta = delta
                    },
                    onDragEnded: item.isLocked ? nil : { delta in
                        var updated = item
                        updated.x += Double(delta.width)
                        updated.y += Double(delta.height)
                        storage.updateItem(updated)
                        draggingItemID = nil
                        draggingItemDelta = .zero
                    }
                )
                .frame(width: item.width, height: item.height)
            }

            // Badges (Lock / 3D Live Re-edit)
            HStack(spacing: 4) {
                if item.isLocked {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 10, weight: .bold))
                        .padding(4)
                        .background(.ultraThinMaterial, in: Circle())
                }
                if let linked = item.linked3DScene {
                    Button {
                        onEditLinked3D(item, linked)
                    } label: {
                        Label(linked.badgeTitle, systemImage: "cube.transparent")
                            .font(.system(size: 10, weight: .semibold))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 3)
                            .background(Color.accentColor.opacity(0.9), in: Capsule())
                            .foregroundColor(.white)
                    }
                }
            }
            .padding(6)

            // Quick Edit & Resize Handles when Selected
            if isSelected && toolMode == .arrange {
                // Top-Right Inspect Button
                Button {
                    onInspectItem(item)
                } label: {
                    Image(systemName: "slider.horizontal.3")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundColor(.white)
                        .padding(6)
                        .background(Color.accentColor, in: Circle())
                }
                .position(x: item.width - 14, y: 14)

                // Bottom-Right Resize Handle
                if !item.isLocked {
                    Circle()
                        .fill(Color.white)
                        .overlay(Circle().stroke(Color.accentColor, lineWidth: 2))
                        .frame(width: 20, height: 20)
                        .position(x: item.width, y: item.height)
                        .gesture(
                            DragGesture()
                                .onChanged { value in
                                    if resizingItemID != item.id {
                                        resizingItemID = item.id
                                        resizingStartSize = CGSize(width: item.width, height: item.height)
                                    }
                                    let ratio = max(0.25, resizingStartSize.width / max(resizingStartSize.height, 1))
                                    let newW = max(70, min(900, resizingStartSize.width + value.translation.width))
                                    var updated = item
                                    updated.width = Double(newW)
                                    updated.height = Double(newW / ratio)
                                    storage.updateItem(updated)
                                }
                                .onEnded { _ in
                                    resizingItemID = nil
                                }
                        )
                }
            }
        }
        .frame(width: item.width, height: item.height)
        .rotationEffect(.degrees(item.rotationDegrees))
        .position(
            x: item.x + Double(activeDelta.width),
            y: item.y + Double(activeDelta.height)
        )
    }

    // MARK: - Eyedropper Pixel Sampling (Sketch Layer -> Topmost Image Layer -> Background)

    private func sampleCanvasColor(at worldPt: CGPoint) -> SwatchColor? {
        // 1. Check sketch / mixing layer first
        if let board = storage.activeBoard, board.showAnnotations,
           let sketchColor = sketchController.samplePixel(at: worldPt) {
            return sketchColor
        }

        // 2. Check reference images from top-most zIndex downward
        guard let board = storage.activeBoard else { return nil }
        let sorted = board.items.sorted(by: { $0.zIndex > $1.zIndex })
        for item in sorted {
            let localX = Double(worldPt.x) - item.x
            let localY = Double(worldPt.y) - item.y
            let rad = -item.rotationDegrees * .pi / 180.0
            let rx = localX * cos(rad) - localY * sin(rad)
            let ry = localX * sin(rad) + localY * cos(rad)

            let halfW = item.width * 0.5
            let halfH = item.height * 0.5
            guard abs(rx) <= halfW, abs(ry) <= halfH else { continue }

            var u = (rx + halfW) / max(item.width, 1)
            var v = (ry + halfH) / max(item.height, 1)
            if item.isFlippedHorizontal { u = 1.0 - u }
            if item.isFlippedVertical { v = 1.0 - v }

            if let uiImage = storage.renderedImage(for: item, globalGrayscale: board.isGlobalGrayscale),
               let picked = samplePixel(from: uiImage, normalizedX: u, normalizedY: v) {
                return picked
            }
        }

        return SwatchColor(red: 0.0, green: 0.0, blue: 0.0)
    }

    private func samplePixel(from image: UIImage, normalizedX: Double, normalizedY: Double) -> SwatchColor? {
        guard let cg = image.cgImage else { return nil }
        let px = min(cg.width - 1, max(0, Int(normalizedX * Double(cg.width))))
        let py = min(cg.height - 1, max(0, Int(normalizedY * Double(cg.height))))

        var pixel: [UInt8] = [0, 0, 0, 255]
        guard let ctx = CGContext(
            data: &pixel,
            width: 1,
            height: 1,
            bitsPerComponent: 8,
            bytesPerRow: 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
        ) else { return nil }

        ctx.translateBy(x: CGFloat(-px), y: CGFloat(-(cg.height - 1 - py)))
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height))

        return SwatchColor(
            red: Double(pixel[0]) / 255.0,
            green: Double(pixel[1]) / 255.0,
            blue: Double(pixel[2]) / 255.0
        )
    }

    // MARK: - Viewport Sync Helpers

    private func screenToWorld(_ screenPt: CGPoint) -> CGPoint {
        let scale = max(0.15, viewportScale)
        return CGPoint(
            x: (screenPt.x - viewportOffset.width) / scale,
            y: (screenPt.y - viewportOffset.height) / scale
        )
    }

    private func syncViewportFromBoard() {
        guard let board = storage.activeBoard else { return }
        viewportOffset = CGSize(width: board.viewportOffsetX, height: board.viewportOffsetY)
        panStartOffset = viewportOffset
        viewportScale = CGFloat(max(0.2, min(4.0, board.viewportScale)))
        pinchStartScale = viewportScale
        sketchController.loadSketch(for: board.id, fileURL: storage.sketchFileURL(for: board.id))
    }

    private func persistViewportToBoard() {
        guard var board = storage.activeBoard else { return }
        board.viewportOffsetX = Double(viewportOffset.width)
        board.viewportOffsetY = Double(viewportOffset.height)
        board.viewportScale = Double(viewportScale)
        storage.activeBoard = board
    }
}

// MARK: - Image Grid Overlay

struct ImageGridOverlayView: View {
    let mode: ImageGridMode
    let divisions: Int

    var body: some View {
        Canvas { ctx, size in
            var path = Path()
            switch mode {
            case .none:
                break
            case .square:
                let count = max(2, divisions)
                for i in 1..<count {
                    let x = size.width * CGFloat(i) / CGFloat(count)
                    path.move(to: CGPoint(x: x, y: 0))
                    path.addLine(to: CGPoint(x: x, y: size.height))
                    let y = size.height * CGFloat(i) / CGFloat(count)
                    path.move(to: CGPoint(x: 0, y: y))
                    path.addLine(to: CGPoint(x: size.width, y: y))
                }
            case .thirds:
                for i in 1...2 {
                    let x = size.width * CGFloat(i) / 3.0
                    path.move(to: CGPoint(x: x, y: 0))
                    path.addLine(to: CGPoint(x: x, y: size.height))
                    let y = size.height * CGFloat(i) / 3.0
                    path.move(to: CGPoint(x: 0, y: y))
                    path.addLine(to: CGPoint(x: size.width, y: y))
                }
            case .perspective:
                path.move(to: .zero)
                path.addLine(to: CGPoint(x: size.width, y: size.height))
                path.move(to: CGPoint(x: size.width, y: 0))
                path.addLine(to: CGPoint(x: 0, y: size.height))
                path.move(to: CGPoint(x: size.width * 0.5, y: 0))
                path.addLine(to: CGPoint(x: size.width * 0.5, y: size.height))
                path.move(to: CGPoint(x: 0, y: size.height * 0.5))
                path.addLine(to: CGPoint(x: size.width, y: size.height * 0.5))
            }
            ctx.stroke(path, with: .color(.cyan.opacity(0.75)), lineWidth: 1.0)
        }
    }
}

// MARK: - Sticky Note Card

struct StickyNoteCardView: View {
    let note: StickyNoteItem
    let scale: CGFloat
    let onUpdate: (StickyNoteItem) -> Void
    let onDelete: () -> Void

    @State private var text: String = ""
    @State private var dragDelta: CGSize = .zero

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Image(systemName: "note.text")
                    .font(.caption2)
                Spacer()
                Button(action: onDelete) {
                    Image(systemName: "xmark.circle.fill")
                        .font(.caption)
                }
            }
            .foregroundColor(.black.opacity(0.6))

            TextField("메모", text: $text, axis: .vertical)
                .font(.caption)
                .foregroundColor(.black)
                .lineLimit(1...6)
                .onChange(of: text) { newVal in
                    var updated = note
                    updated.text = newVal
                    onUpdate(updated)
                }
        }
        .padding(8)
        .frame(width: note.width)
        .background(SwatchColor(hex: note.colorHex).color.opacity(0.95))
        .cornerRadius(8)
        .shadow(color: .black.opacity(0.35), radius: 4, y: 2)
        .position(
            x: note.x + Double(dragDelta.width),
            y: note.y + Double(dragDelta.height)
        )
        .gesture(
            DragGesture()
                .onChanged { val in
                    dragDelta = val.translation
                }
                .onEnded { val in
                    var updated = note
                    updated.x += Double(val.translation.width)
                    updated.y += Double(val.translation.height)
                    dragDelta = .zero
                    onUpdate(updated)
                }
        )
        .onAppear {
            text = note.text
        }
    }
}

// MARK: - Proportion Ruler & Protractor Overlay

struct RulerProtractorOverlayView: View {
    @Binding var startPoint: CGPoint
    @Binding var endPoint: CGPoint
    @Binding var segments: Int

    private var unitDistance: CGFloat {
        max(1, hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y))
    }

    private var angleDegrees: Double {
        let rad = atan2(endPoint.y - startPoint.y, endPoint.x - startPoint.x)
        return Double(rad) * 180.0 / .pi
    }

    var body: some View {
        ZStack {
            Canvas { ctx, _ in
                let dx = endPoint.x - startPoint.x
                let dy = endPoint.y - startPoint.y
                let nx = -dy / unitDistance
                let ny = dx / unitDistance

                // Extended multi-head proportion line (1..segments)
                let farEnd = CGPoint(
                    x: startPoint.x + dx * CGFloat(segments),
                    y: startPoint.y + dy * CGFloat(segments)
                )
                var guidePath = Path()
                guidePath.move(to: startPoint)
                guidePath.addLine(to: farEnd)
                ctx.stroke(guidePath, with: .color(.yellow.opacity(0.85)), style: StrokeStyle(lineWidth: 1.5, dash: [5, 4]))

                // Base 1-unit segment highlighted
                var unitPath = Path()
                unitPath.move(to: startPoint)
                unitPath.addLine(to: endPoint)
                ctx.stroke(unitPath, with: .color(.orange), lineWidth: 2.5)

                // Tick marks for each head/unit proportion
                for i in 0...segments {
                    let px = startPoint.x + dx * CGFloat(i)
                    let py = startPoint.y + dy * CGFloat(i)
                    let tickLen: CGFloat = (i == 0 || i == 1) ? 14 : 9
                    var tick = Path()
                    tick.move(to: CGPoint(x: px - nx * tickLen, y: py - ny * tickLen))
                    tick.addLine(to: CGPoint(x: px + nx * tickLen, y: py + ny * tickLen))
                    ctx.stroke(tick, with: .color(i <= 1 ? .orange : .yellow), lineWidth: 1.5)
                }
            }
            .allowsHitTesting(false)

            // Handle A
            rulerHandle(label: "0", color: .orange)
                .position(startPoint)
                .gesture(DragGesture().onChanged { startPoint = $0.location })

            // Handle B (1-unit / 1등신 기준)
            rulerHandle(label: "1", color: .yellow)
                .position(endPoint)
                .gesture(DragGesture().onChanged { endPoint = $0.location })

            // HUD Readout
            VStack(spacing: 4) {
                Text(String(format: "각도 %.1f°  |  1기준 %.0fpt", angleDegrees, unitDistance))
                    .font(.caption.monospacedDigit().bold())
                HStack(spacing: 8) {
                    Text("등신 눈금: \(segments)")
                        .font(.caption2)
                    Stepper("", value: $segments, in: 2...10)
                        .labelsHidden()
                        .scaleEffect(0.8)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 10))
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .padding(.top, 56)
        }
    }

    private func rulerHandle(label: String, color: Color) -> some View {
        ZStack {
            Circle()
                .fill(color.opacity(0.9))
                .frame(width: 26, height: 26)
                .shadow(radius: 3)
            Text(label)
                .font(.caption2.bold())
                .foregroundColor(.black)
        }
    }
}

// MARK: - Eyedropper Loupe & Focus Overlay

struct EyedropperLoupeView: View {
    let color: SwatchColor

    var body: some View {
        VStack(spacing: 4) {
            Circle()
                .fill(color.color)
                .frame(width: 48, height: 48)
                .overlay(Circle().stroke(Color.white, lineWidth: 3))
                .shadow(color: .black.opacity(0.5), radius: 6)

            Text("\(color.hexString) · 명도 \(color.luminancePercent)%")
                .font(.caption2.monospacedDigit().bold())
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(.ultraThinMaterial, in: Capsule())
        }
    }
}

struct FocusOverlayView: View {
    let image: UIImage
    let item: CanvasImageItem
    let onClose: () -> Void

    var body: some View {
        ZStack {
            Color.black.opacity(0.92)
                .ignoresSafeArea()
                .onTapGesture(count: 2, perform: onClose)

            Image(uiImage: image)
                .resizable()
                .scaledToFit()
                .scaleEffect(
                    x: item.isFlippedHorizontal ? -1 : 1,
                    y: item.isFlippedVertical ? -1 : 1
                )
                .padding(16)
                .onTapGesture(count: 2, perform: onClose)

            VStack {
                HStack {
                    Spacer()
                    Button(action: onClose) {
                        Label("포커스 닫기", systemImage: "xmark.circle.fill")
                            .font(.subheadline.bold())
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(.ultraThinMaterial, in: Capsule())
                    }
                    .padding()
                }
                Spacer()
            }
        }
    }
}
