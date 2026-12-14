import SwiftUI
import UIKit

/// 캔버스 빈 공간 및 레퍼런스/3D 장면 위 자유 스케치, 조색 브러시, 흐림(Smudge) 블렌딩, 지우개 엔진
@MainActor
final class SketchLayerController: ObservableObject {
    @Published var brushColor: SwatchColor = SwatchColor(hex: "#E66C4F")
    @Published var brushSize: CGFloat = 18.0
    @Published var brushOpacity: CGFloat = 0.88
    @Published var smudgeStrength: CGFloat = 0.78
    @Published var canUndo: Bool = false
    @Published var canRedo: Bool = false
    @Published var revision: Int = 0

    /// 논리 캔버스 크기 (무한 캔버스 중앙 -1024...+1024 영역 매핑)
    let canvasSize: Int = 2048
    let worldOriginOffset: CGFloat = -1024.0

    private(set) var pixelBuffer: [UInt8]
    private var undoStack: [Data] = []
    private var redoStack: [Data] = []
    private let maxUndoCount = 12
    private var currentBoardID: UUID?
    private var cachedImage: UIImage?

    init() {
        self.pixelBuffer = [UInt8](repeating: 0, count: 2048 * 2048 * 4)
    }

    func loadSketch(for boardID: UUID, fileURL: URL) {
        if currentBoardID == boardID { return }
        currentBoardID = boardID
        undoStack.removeAll()
        redoStack.removeAll()
        canUndo = false
        canRedo = false
        pixelBuffer = [UInt8](repeating: 0, count: canvasSize * canvasSize * 4)

        if let image = UIImage(contentsOfFile: fileURL.path), let cg = image.cgImage {
            pixelBuffer.withUnsafeMutableBytes { rawPtr in
                guard let base = rawPtr.baseAddress else { return }
                let colorSpace = CGColorSpaceCreateDeviceRGB()
                if let ctx = CGContext(
                    data: base,
                    width: canvasSize,
                    height: canvasSize,
                    bitsPerComponent: 8,
                    bytesPerRow: canvasSize * 4,
                    space: colorSpace,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
                ) {
                    ctx.draw(cg, in: CGRect(x: 0, y: 0, width: canvasSize, height: canvasSize))
                }
            }
        }
        rebuildImage()
    }

    func saveSketch(to fileURL: URL) {
        guard let image = cachedImage, let png = image.pngData() else { return }
        try? png.write(to: fileURL, options: [.atomic])
    }

    func pushUndoSnapshot() {
        let snap = Data(pixelBuffer)
        undoStack.append(snap)
        if undoStack.count > maxUndoCount {
            undoStack.removeFirst()
        }
        redoStack.removeAll()
        canUndo = !undoStack.isEmpty
        canRedo = false
    }

    func undo() {
        guard let prev = undoStack.popLast() else { return }
        redoStack.append(Data(pixelBuffer))
        pixelBuffer = [UInt8](prev)
        canUndo = !undoStack.isEmpty
        canRedo = !redoStack.isEmpty
        rebuildImage()
    }

    func redo() {
        guard let next = redoStack.popLast() else { return }
        undoStack.append(Data(pixelBuffer))
        pixelBuffer = [UInt8](next)
        canUndo = !undoStack.isEmpty
        canRedo = !redoStack.isEmpty
        rebuildImage()
    }

    func clearAll() {
        pushUndoSnapshot()
        pixelBuffer = [UInt8](repeating: 0, count: canvasSize * canvasSize * 4)
        rebuildImage()
    }

    func currentImage() -> UIImage? {
        if cachedImage == nil {
            rebuildImage()
        }
        return cachedImage
    }

    func worldToPixel(_ worldPoint: CGPoint) -> CGPoint {
        CGPoint(
            x: worldPoint.x - worldOriginOffset,
            y: worldPoint.y - worldOriginOffset
        )
    }

    /// 브러시 / 흐림(Smudge) / 지우개 스트로크 세그먼트 렌더링
    func drawSegment(
        from worldStart: CGPoint,
        to worldEnd: CGPoint,
        tool: WorkspaceToolMode,
        pressure: CGFloat
    ) {
        let p0 = worldToPixel(worldStart)
        let p1 = worldToPixel(worldEnd)
        let dx = p1.x - p0.x
        let dy = p1.y - p0.y
        let dist = hypot(dx, dy)

        let pressureFactor = max(0.35, min(1.35, pressure > 0 ? pressure : 0.85))
        let radius = max(2.0, (brushSize * 0.5) * pressureFactor)
        let stepDist = max(1.0, radius * 0.28)
        let steps = max(1, Int(ceil(dist / stepDist)))

        var prevX = p0.x
        var prevY = p0.y

        for i in 0...steps {
            let t = steps == 0 ? 1.0 : CGFloat(i) / CGFloat(steps)
            let cx = p0.x + dx * t
            let cy = p0.y + dy * t

            switch tool {
            case .brush:
                dabBrush(cx: cx, cy: cy, radius: radius, color: brushColor, opacity: Double(brushOpacity * pressureFactor))
            case .smudge:
                dabSmudge(fromX: prevX, fromY: prevY, toX: cx, toY: cy, radius: radius, strength: Double(smudgeStrength))
            case .eraser:
                dabEraser(cx: cx, cy: cy, radius: radius * 1.2, opacity: 0.85)
            default:
                break
            }

            prevX = cx
            prevY = cy
        }

        rebuildImage()
    }

    /// 스케치 레이어 특정 좌표의 픽셀 색상 읽기
    func samplePixel(at worldPoint: CGPoint) -> SwatchColor? {
        let p = worldToPixel(worldPoint)
        let ix = Int(p.x)
        let iy = Int(p.y)
        guard ix >= 0, ix < canvasSize, iy >= 0, iy < canvasSize else { return nil }
        let idx = (iy * canvasSize + ix) * 4
        let a = Double(pixelBuffer[idx + 3]) / 255.0
        guard a > 0.08 else { return nil }
        // Un-premultiply
        let r = min(1.0, (Double(pixelBuffer[idx]) / 255.0) / a)
        let g = min(1.0, (Double(pixelBuffer[idx + 1]) / 255.0) / a)
        let b = min(1.0, (Double(pixelBuffer[idx + 2]) / 255.0) / a)
        return SwatchColor(red: r, green: g, blue: b)
    }

    // MARK: - Low-Level Pixel Painting & Real Smudge Blending

    private func dabBrush(cx: CGFloat, cy: CGFloat, radius: CGFloat, color: SwatchColor, opacity: Double) {
        let minX = max(0, Int(floor(cx - radius)))
        let maxX = min(canvasSize - 1, Int(ceil(cx + radius)))
        let minY = max(0, Int(floor(cy - radius)))
        let maxY = min(canvasSize - 1, Int(ceil(cy + radius)))
        guard minX <= maxX, minY <= maxY else { return }

        let r2 = Double(radius * radius)
        let invR = 1.0 / Double(radius)
        let srcR = color.red
        let srcG = color.green
        let srcB = color.blue
        let baseAlpha = min(1.0, max(0.05, opacity * 0.55))

        for y in minY...maxY {
            let dy = Double(y) - Double(cy)
            let dy2 = dy * dy
            let rowOffset = y * canvasSize
            for x in minX...maxX {
                let dx = Double(x) - Double(cx)
                let d2 = dx * dx + dy2
                if d2 > r2 { continue }

                // Soft feathered circular falloff
                let norm = sqrt(d2) * invR
                let falloff = (1.0 - norm * norm)
                let a = min(1.0, baseAlpha * falloff * falloff)
                if a <= 0.002 { continue }

                let idx = (rowOffset + x) * 4
                let dstR = Double(pixelBuffer[idx]) / 255.0
                let dstG = Double(pixelBuffer[idx + 1]) / 255.0
                let dstB = Double(pixelBuffer[idx + 2]) / 255.0
                let dstA = Double(pixelBuffer[idx + 3]) / 255.0

                // Premultiplied Porter-Duff Source-Over
                let outA = a + dstA * (1.0 - a)
                let outR = srcR * a + dstR * (1.0 - a)
                let outG = srcG * a + dstG * (1.0 - a)
                let outB = srcB * a + dstB * (1.0 - a)

                pixelBuffer[idx]     = UInt8(min(255, max(0, Int(outR * 255.0))))
                pixelBuffer[idx + 1] = UInt8(min(255, max(0, Int(outG * 255.0))))
                pixelBuffer[idx + 2] = UInt8(min(255, max(0, Int(outB * 255.0))))
                pixelBuffer[idx + 3] = UInt8(min(255, max(0, Int(outA * 255.0))))
            }
        }
    }

    /// 진짜 디지털 페인팅 흐림(Smudge) 블렌딩: 이전 지점 주변의 색상을 평균 샘플링하여 다음 지점으로 부드럽게 밀고 섞음
    private func dabSmudge(fromX: CGFloat, fromY: CGFloat, toX: CGFloat, toY: CGFloat, radius: CGFloat, strength: Double) {
        let sampleX = Int(round(fromX))
        let sampleY = Int(round(fromY))
        guard sampleX >= 1, sampleX < canvasSize - 1, sampleY >= 1, sampleY < canvasSize - 1 else { return }

        // Average a small 5-point kernel around previous position for smooth color pickup
        var pickR = 0.0, pickG = 0.0, pickB = 0.0, pickA = 0.0
        let sampleOffsets: [(Int, Int)] = [(0, 0), (-2, 0), (2, 0), (0, -2), (0, 2)]
        var validCount = 0.0

        for (ox, oy) in sampleOffsets {
            let sx = min(canvasSize - 1, max(0, sampleX + ox))
            let sy = min(canvasSize - 1, max(0, sampleY + oy))
            let idx = (sy * canvasSize + sx) * 4
            let a = Double(pixelBuffer[idx + 3]) / 255.0
            if a > 0.01 {
                pickR += Double(pixelBuffer[idx]) / 255.0
                pickG += Double(pixelBuffer[idx + 1]) / 255.0
                pickB += Double(pixelBuffer[idx + 2]) / 255.0
                pickA += a
                validCount += 1.0
            }
        }

        guard validCount > 0 else { return }
        pickR /= validCount
        pickG /= validCount
        pickB /= validCount
        pickA /= validCount

        let minX = max(0, Int(floor(toX - radius)))
        let maxX = min(canvasSize - 1, Int(ceil(toX + radius)))
        let minY = max(0, Int(floor(toY - radius)))
        let maxY = min(canvasSize - 1, Int(ceil(toY + radius)))
        guard minX <= maxX, minY <= maxY else { return }

        let r2 = Double(radius * radius)
        let invR = 1.0 / Double(radius)
        let blendFactor = min(0.85, max(0.15, strength * 0.55))

        for y in minY...maxY {
            let dy = Double(y) - Double(toY)
            let dy2 = dy * dy
            let rowOffset = y * canvasSize
            for x in minX...maxX {
                let dx = Double(x) - Double(toX)
                let d2 = dx * dx + dy2
                if d2 > r2 { continue }

                let norm = sqrt(d2) * invR
                let weight = (1.0 - norm) * (1.0 - norm) * blendFactor
                if weight <= 0.002 { continue }

                let idx = (rowOffset + x) * 4
                let dstR = Double(pixelBuffer[idx]) / 255.0
                let dstG = Double(pixelBuffer[idx + 1]) / 255.0
                let dstB = Double(pixelBuffer[idx + 2]) / 255.0
                let dstA = Double(pixelBuffer[idx + 3]) / 255.0

                // Smoothly blend picked premultiplied color into destination
                let outR = dstR * (1.0 - weight) + pickR * weight
                let outG = dstG * (1.0 - weight) + pickG * weight
                let outB = dstB * (1.0 - weight) + pickB * weight
                let outA = dstA * (1.0 - weight) + pickA * weight

                pixelBuffer[idx]     = UInt8(min(255, max(0, Int(outR * 255.0))))
                pixelBuffer[idx + 1] = UInt8(min(255, max(0, Int(outG * 255.0))))
                pixelBuffer[idx + 2] = UInt8(min(255, max(0, Int(outB * 255.0))))
                pixelBuffer[idx + 3] = UInt8(min(255, max(0, Int(outA * 255.0))))
            }
        }
    }

    private func dabEraser(cx: CGFloat, cy: CGFloat, radius: CGFloat, opacity: Double) {
        let minX = max(0, Int(floor(cx - radius)))
        let maxX = min(canvasSize - 1, Int(ceil(cx + radius)))
        let minY = max(0, Int(floor(cy - radius)))
        let maxY = min(canvasSize - 1, Int(ceil(cy + radius)))
        guard minX <= maxX, minY <= maxY else { return }

        let r2 = Double(radius * radius)
        let invR = 1.0 / Double(radius)

        for y in minY...maxY {
            let dy = Double(y) - Double(cy)
            let dy2 = dy * dy
            let rowOffset = y * canvasSize
            for x in minX...maxX {
                let dx = Double(x) - Double(cx)
                let d2 = dx * dx + dy2
                if d2 > r2 { continue }

                let norm = sqrt(d2) * invR
                let eraseAmount = min(1.0, (1.0 - norm * norm) * opacity)
                let keep = 1.0 - eraseAmount

                let idx = (rowOffset + x) * 4
                pixelBuffer[idx]     = UInt8(Double(pixelBuffer[idx]) * keep)
                pixelBuffer[idx + 1] = UInt8(Double(pixelBuffer[idx + 1]) * keep)
                pixelBuffer[idx + 2] = UInt8(Double(pixelBuffer[idx + 2]) * keep)
                pixelBuffer[idx + 3] = UInt8(Double(pixelBuffer[idx + 3]) * keep)
            }
        }
    }

    private func rebuildImage() {
        let data = Data(pixelBuffer)
        guard let provider = CGDataProvider(data: data as CFData),
              let cgImage = CGImage(
                width: canvasSize,
                height: canvasSize,
                bitsPerComponent: 8,
                bitsPerPixel: 32,
                bytesPerRow: canvasSize * 4,
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue),
                provider: provider,
                decode: nil,
                shouldInterpolate: true,
                intent: .defaultIntent
              ) else { return }
        cachedImage = UIImage(cgImage: cgImage)
        revision += 1
    }
}

// MARK: - Touch / Apple Pencil Capture Overlay (Supports Pressure + Smudge + Eyedropper)

struct PencilDrawingOverlay: UIViewRepresentable {
    let toolMode: WorkspaceToolMode
    let viewportOffset: CGSize
    let viewportScale: CGFloat
    let controller: SketchLayerController
    let onStrokeEnded: () -> Void
    let onEyedropperSample: (CGPoint, CGPoint) -> Void // (screenPoint, worldPoint)
    let onEyedropperEnded: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> DrawingTouchView {
        let view = DrawingTouchView()
        view.backgroundColor = .clear
        view.isMultipleTouchEnabled = false
        view.coordinator = context.coordinator
        return view
    }

    func updateUIView(_ uiView: DrawingTouchView, context: Context) {
        context.coordinator.parent = self
        uiView.isUserInteractionEnabled = (toolMode.isDrawingTool || toolMode == .eyedropper)
    }

    final class DrawingTouchView: UIView {
        weak var coordinator: Coordinator?

        override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
            guard let touch = touches.first else { return }
            coordinator?.touchesBegan(touch, in: self)
        }

        override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
            guard let touch = touches.first else { return }
            let coalesced = event?.coalescedTouches(for: touch) ?? [touch]
            coordinator?.touchesMoved(coalesced, in: self)
        }

        override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
            coordinator?.touchesEnded()
        }

        override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
            coordinator?.touchesEnded()
        }
    }

    final class Coordinator {
        var parent: PencilDrawingOverlay
        private var lastWorldPoint: CGPoint?

        init(_ parent: PencilDrawingOverlay) {
            self.parent = parent
        }

        private func screenToWorld(_ screenPt: CGPoint) -> CGPoint {
            let scale = max(0.15, parent.viewportScale)
            return CGPoint(
                x: (screenPt.x - parent.viewportOffset.width) / scale,
                y: (screenPt.y - parent.viewportOffset.height) / scale
            )
        }

        @MainActor
        func touchesBegan(_ touch: UITouch, in view: UIView) {
            let pt = touch.location(in: view)
            let worldPt = screenToWorld(pt)

            if parent.toolMode == .eyedropper {
                parent.onEyedropperSample(pt, worldPt)
                return
            }

            if parent.toolMode.isDrawingTool {
                parent.controller.pushUndoSnapshot()
                lastWorldPoint = worldPt
                let pressure = touch.maximumPossibleForce > 0 ? (touch.force / touch.maximumPossibleForce) : 0.85
                parent.controller.drawSegment(from: worldPt, to: worldPt, tool: parent.toolMode, pressure: pressure)
            }
        }

        @MainActor
        func touchesMoved(_ touches: [UITouch], in view: UIView) {
            for touch in touches {
                let pt = touch.location(in: view)
                let worldPt = screenToWorld(pt)

                if parent.toolMode == .eyedropper {
                    parent.onEyedropperSample(pt, worldPt)
                    continue
                }

                if parent.toolMode.isDrawingTool {
                    let prev = lastWorldPoint ?? worldPt
                    let pressure = touch.maximumPossibleForce > 0 ? (touch.force / touch.maximumPossibleForce) : 0.85
                    parent.controller.drawSegment(from: prev, to: worldPt, tool: parent.toolMode, pressure: pressure)
                    lastWorldPoint = worldPt
                }
            }
        }

        @MainActor
        func touchesEnded() {
            if parent.toolMode == .eyedropper {
                parent.onEyedropperEnded()
                return
            }
            if parent.toolMode.isDrawingTool {
                lastWorldPoint = nil
                parent.onStrokeEnded()
            }
        }
    }
}
