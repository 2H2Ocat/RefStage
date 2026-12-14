import SwiftUI
import SceneKit
import UIKit

/// 배경 컨셉 아트 & 판타지 랜드스케이프용 3D 매싱 · 투시 · 화각(FOV) 스테이지
struct PerspectiveStageView: View {
    @Binding var sceneState: PerspectiveSceneState
    let editingCanvasItemID: UUID?
    let onSendToCanvas: (UIImage, PerspectiveSceneState) -> Void

    @State private var selectedBlockID: UUID?
    @State private var controlSection: StageControlSection = .blocks
    @State private var snapshotTrigger: Int = 0
    @State private var pendingSnapshot: Bool = false

    enum StageControlSection: String, CaseIterable, Identifiable {
        case blocks = "도형"
        case camera = "화각·투시"
        case light = "광원·안개"
        var id: String { rawValue }
    }

    private var selectedBlockIndex: Int? {
        guard let id = selectedBlockID else { return nil }
        return sceneState.blocks.firstIndex(where: { $0.id == id })
    }

    var body: some View {
        VStack(spacing: 8) {
            // Top Action Row: Send to Infinite Canvas & Presets
            HStack(spacing: 6) {
                Menu {
                    Button("판타지 성채 & 절벽 프리셋") {
                        sceneState = .fantasyCastlePreset()
                        selectedBlockID = sceneState.blocks.first?.id
                    }
                    Button("빈 스테이지 (기준 블록 1개)") {
                        sceneState = .emptyPreset()
                        selectedBlockID = sceneState.blocks.first?.id
                    }
                } label: {
                    Label("프리셋", systemImage: "square.stack.3d.up")
                        .font(.caption.bold())
                }
                .buttonStyle(.bordered)

                Spacer()

                Text("\(sceneState.blocks.count)/\(PerspectiveSceneState.maxBlockCount)개 · \(Int(sceneState.focalLengthMM))mm")
                    .font(.caption2.monospacedDigit())
                    .foregroundColor(.secondary)

                Button {
                    pendingSnapshot = true
                    snapshotTrigger += 1
                } label: {
                    Label(editingCanvasItemID == nil ? "캔버스에 올리기" : "카드 업데이트", systemImage: "arrow.up.right.square.fill")
                        .font(.caption.bold())
                }
                .buttonStyle(.borderedProminent)
            }
            .padding(.horizontal, 10)
            .padding(.top, 6)

            // 3D SceneKit Viewport
            ZStack(alignment: .bottomLeading) {
                PerspectiveSceneKitView(
                    state: sceneState,
                    selectedBlockID: selectedBlockID,
                    snapshotTrigger: snapshotTrigger,
                    onSelectBlock: { id in
                        selectedBlockID = id
                    },
                    onSnapshotReady: { image in
                        guard pendingSnapshot else { return }
                        pendingSnapshot = false
                        onSendToCanvas(image, sceneState)
                    }
                )
                .frame(height: 250)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(Color.white.opacity(0.12), lineWidth: 1)
                )

                Text("드래그: 회전 · 두 손가락: 이동/줌 · 탭: 도형 선택")
                    .font(.system(size: 10))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(.ultraThinMaterial, in: Capsule())
                    .padding(8)
                    .allowsHitTesting(false)
            }
            .padding(.horizontal, 10)

            // Control Section Picker
            Picker("제어", selection: $controlSection) {
                ForEach(StageControlSection.allCases) { sec in
                    Text(sec.rawValue).tag(sec)
                }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 10)

            // Controls Area (Scrollable for 1/3 Split View Compact Width)
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    switch controlSection {
                    case .blocks:
                        blocksControlSection
                    case .camera:
                        cameraControlSection
                    case .light:
                        lightControlSection
                    }
                }
                .padding(.horizontal, 10)
                .padding(.bottom, 16)
            }
        }
        .onAppear {
            if selectedBlockID == nil {
                selectedBlockID = sceneState.blocks.first?.id
            }
        }
    }

    // MARK: - 1. Blockout Shapes Controls (Box, Cylinder, Cone, Ramp)

    private var blocksControlSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            // Add Shape Buttons
            HStack(spacing: 6) {
                ForEach(BlockShapeKind.allCases) { kind in
                    Button {
                        addBlock(shape: kind)
                    } label: {
                        VStack(spacing: 2) {
                            Image(systemName: kind.systemImage)
                                .font(.caption)
                            Text(kind.rawValue)
                                .font(.system(size: 10))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                    }
                    .buttonStyle(.bordered)
                    .disabled(sceneState.blocks.count >= PerspectiveSceneState.maxBlockCount)
                }
            }

            // Placed Block Selector Chips
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(sceneState.blocks) { block in
                        Button {
                            selectedBlockID = block.id
                        } label: {
                            Text(block.name)
                                .font(.caption2.bold())
                                .padding(.horizontal, 9)
                                .padding(.vertical, 5)
                                .background(
                                    selectedBlockID == block.id ? Color.accentColor : Color.secondary.opacity(0.2),
                                    in: Capsule()
                                )
                                .foregroundColor(selectedBlockID == block.id ? .white : .primary)
                        }
                    }
                }
            }

            // Selected Block Transform Sliders
            if let idx = selectedBlockIndex {
                let blockBinding = $sceneState.blocks[idx]
                VStack(spacing: 8) {
                    HStack {
                        Text(sceneState.blocks[idx].name)
                            .font(.caption.bold())
                        Spacer()
                        Button("바닥 맞춤") {
                            sceneState.blocks[idx].posY = sceneState.blocks[idx].scaleY * 0.5
                        }
                        .font(.caption2)
                        .buttonStyle(.bordered)

                        Button {
                            duplicateBlock(at: idx)
                        } label: {
                            Image(systemName: "plus.square.on.square")
                                .font(.caption)
                        }
                        .buttonStyle(.bordered)
                        .disabled(sceneState.blocks.count >= PerspectiveSceneState.maxBlockCount)

                        Button(role: .destructive) {
                            deleteBlock(at: idx)
                        } label: {
                            Image(systemName: "trash")
                                .font(.caption)
                        }
                        .buttonStyle(.bordered)
                    }

                    compactSlider("위치 X", value: blockBinding.posX, range: -20...20)
                    compactSlider("위치 Y", value: blockBinding.posY, range: 0...20)
                    compactSlider("위치 Z", value: blockBinding.posZ, range: -25...15)
                    Divider()
                    compactSlider("가로 W", value: blockBinding.scaleX, range: 0.4...18)
                    compactSlider("높이 H", value: blockBinding.scaleY, range: 0.4...22)
                    compactSlider("깊이 D", value: blockBinding.scaleZ, range: 0.4...18)
                    compactSlider("회전 Y", value: blockBinding.rotYDeg, range: -180...180, unit: "°")
                }
                .padding(10)
                .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
            }
        }
    }

    // MARK: - 2. Camera Focal Length (FOV) & Perspective Guides

    private var cameraControlSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("렌즈 화각 (35mm 환산 초점거리)")
                .font(.caption.bold())

            HStack(spacing: 5) {
                ForEach([14.0, 24.0, 35.0, 50.0, 85.0], id: \.self) { mm in
                    Button("\(Int(mm))mm") {
                        sceneState.focalLengthMM = mm
                    }
                    .font(.caption2.bold())
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .background(
                        abs(sceneState.focalLengthMM - mm) < 1.0 ? Color.accentColor : Color.secondary.opacity(0.2),
                        in: RoundedRectangle(cornerRadius: 7)
                    )
                    .foregroundColor(abs(sceneState.focalLengthMM - mm) < 1.0 ? .white : .primary)
                }
            }

            compactSlider("화각 미세", value: $sceneState.focalLengthMM, range: 12...100, unit: "mm")

            Divider()

            Toggle("원근 바닥 그리드 표시", isOn: $sceneState.showGrid)
                .font(.caption)
            if sceneState.showGrid {
                compactSlider("그리드 간격", value: $sceneState.gridSpacing, range: 1...6, unit: "m")
            }
            Toggle("지평선 (Eye Level) 가이드", isOn: $sceneState.showHorizon)
                .font(.caption)
            Toggle("선택 도형 투시 연장선", isOn: $sceneState.showVanishingLines)
                .font(.caption)
            Toggle("1.7m 사람 스케일 기준 실루엣", isOn: $sceneState.showHumanScaleBar)
                .font(.caption)
        }
        .padding(10)
        .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
    }

    // MARK: - 3. Sun Light & Atmospheric Fog (Landscape Depth)

    private var lightControlSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("태양 광원 & 그림자")
                .font(.caption.bold())
            compactSlider("광원 방위각", value: $sceneState.light.azimuthDeg, range: -180...180, unit: "°")
            compactSlider("태양 고도", value: $sceneState.light.elevationDeg, range: 5...85, unit: "°")
            compactSlider("주광 강도", value: $sceneState.light.intensity, range: 200...2200)
            compactSlider("환경광", value: $sceneState.light.ambientIntensity, range: 50...800)

            Divider()

            Toggle("대기 원근 안개 (근·중·원경 분리)", isOn: $sceneState.light.fogEnabled)
                .font(.caption)
            if sceneState.light.fogEnabled {
                compactSlider("안개 시작", value: $sceneState.light.fogStart, range: 5...45, unit: "m")
                compactSlider("안개 최대", value: $sceneState.light.fogEnd, range: 20...100, unit: "m")
            }
        }
        .padding(10)
        .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
    }

    // MARK: - Helpers

    private func compactSlider(_ label: String, value: Binding<Double>, range: ClosedRange<Double>, unit: String = "") -> some View {
        HStack(spacing: 6) {
            Text(label)
                .font(.caption2)
                .frame(width: 66, alignment: .leading)
            Slider(value: value, in: range)
            Text(String(format: "%.1f%@", value.wrappedValue, unit))
                .font(.caption2.monospacedDigit())
                .frame(width: 48, alignment: .trailing)
        }
    }

    private func addBlock(shape: BlockShapeKind) {
        guard sceneState.blocks.count < PerspectiveSceneState.maxBlockCount else { return }
        let idx = sceneState.blocks.count + 1
        let offset = Double((idx % 5) - 2) * 2.2
        let block = PerspectiveBlock(
            name: "\(shape.rawValue) \(idx)",
            shape: shape,
            posX: offset,
            posY: 1.5,
            posZ: -Double(idx / 5) * 3.0,
            scaleX: 2.2,
            scaleY: 3.0,
            scaleZ: 2.2
        )
        sceneState.blocks.append(block)
        selectedBlockID = block.id
    }

    private func duplicateBlock(at index: Int) {
        guard sceneState.blocks.count < PerspectiveSceneState.maxBlockCount else { return }
        var copy = sceneState.blocks[index]
        copy.id = UUID()
        copy.name = "\(copy.name) 복사"
        copy.posX += 2.0
        sceneState.blocks.append(copy)
        selectedBlockID = copy.id
    }

    private func deleteBlock(at index: Int) {
        sceneState.blocks.remove(at: index)
        selectedBlockID = sceneState.blocks.first?.id
    }
}

// MARK: - SceneKit Representable for Perspective & Landscape Stage

private struct PerspectiveSceneKitView: UIViewRepresentable {
    let state: PerspectiveSceneState
    let selectedBlockID: UUID?
    let snapshotTrigger: Int
    let onSelectBlock: (UUID?) -> Void
    let onSnapshotReady: (UIImage) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView()
        view.backgroundColor = UIColor(red: 0.14, green: 0.16, blue: 0.20, alpha: 1.0)
        view.antialiasingMode = .multisampling4X
        view.allowsCameraControl = true
        view.autoenablesDefaultLighting = false

        let scene = SCNScene()
        scene.background.contents = UIColor(red: 0.16, green: 0.19, blue: 0.24, alpha: 1.0)
        view.scene = scene

        // Camera setup (35mm full-frame equivalent sensorHeight = 24mm)
        let cameraNode = SCNNode()
        cameraNode.name = "mainCamera"
        let cam = SCNCamera()
        cam.sensorHeight = 24.0
        cam.focalLength = CGFloat(state.focalLengthMM)
        cam.zNear = 0.2
        cam.zFar = 250.0
        cameraNode.camera = cam
        cameraNode.position = SCNVector3(10, 8, 20)
        cameraNode.look(at: SCNVector3(Float(state.cameraTargetX), Float(state.cameraTargetY), Float(state.cameraTargetZ)))
        scene.rootNode.addChildNode(cameraNode)
        view.pointOfView = cameraNode

        // Tap recognizer to pick blocks in 3D space
        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleTap(_:)))
        view.addGestureRecognizer(tap)

        context.coordinator.scnView = view
        context.coordinator.rebuildScene(state: state, selectedBlockID: selectedBlockID)
        return view
    }

    func updateUIView(_ uiView: SCNView, context: Context) {
        context.coordinator.parent = self
        context.coordinator.rebuildScene(state: state, selectedBlockID: selectedBlockID)

        if context.coordinator.lastSnapshotTrigger != snapshotTrigger {
            context.coordinator.lastSnapshotTrigger = snapshotTrigger
            DispatchQueue.main.async {
                let snap = uiView.snapshot()
                onSnapshotReady(snap)
            }
        }
    }

    final class Coordinator: NSObject {
        var parent: PerspectiveSceneKitView
        weak var scnView: SCNView?
        var lastSnapshotTrigger: Int = 0

        init(_ parent: PerspectiveSceneKitView) {
            self.parent = parent
        }

        @objc func handleTap(_ gesture: UITapGestureRecognizer) {
            guard let view = scnView else { return }
            let loc = gesture.location(in: view)
            let hits = view.hitTest(loc, options: [.searchMode: SCNHitTestSearchMode.closest.rawValue])
            for hit in hits {
                if let name = hit.node.name, name.hasPrefix("block_"),
                   let uuid = UUID(uuidString: String(name.dropFirst(6))) {
                    parent.onSelectBlock(uuid)
                    return
                }
            }
        }

        func rebuildScene(state: PerspectiveSceneState, selectedBlockID: UUID?) {
            guard let view = scnView, let scene = view.scene else { return }

            // Update active camera focal length (handles both default camera and SceneKit orbit camera)
            if let pov = view.pointOfView?.camera {
                pov.sensorHeight = 24.0
                pov.focalLength = CGFloat(state.focalLengthMM)
            }

            // Update Atmospheric Fog
            if state.light.fogEnabled {
                scene.fogStartDistance = CGFloat(state.light.fogStart)
                scene.fogEndDistance = CGFloat(state.light.fogEnd)
                scene.fogDensityExponent = 1.2
                scene.fogColor = SwatchColor(hex: state.light.fogColorHex).uiColor
            } else {
                scene.fogStartDistance = 0
                scene.fogEndDistance = 0
            }

            // Rebuild dynamic container node cleanly
            scene.rootNode.childNode(withName: "dynamicContent", recursively: false)?.removeFromParentNode()
            let container = SCNNode()
            container.name = "dynamicContent"

            // 1. Lights (Directional Sun + Ambient)
            let sunNode = SCNNode()
            let sunLight = SCNLight()
            sunLight.type = .directional
            sunLight.intensity = CGFloat(state.light.intensity)
            sunLight.color = SwatchColor(hex: state.light.colorHex).uiColor
            sunLight.castsShadow = true
            sunLight.shadowSampleCount = 4
            sunLight.shadowRadius = 3.0
            sunLight.shadowColor = UIColor.black.withAlphaComponent(0.55)
            sunNode.light = sunLight
            let az = Float(state.light.azimuthDeg * .pi / 180.0)
            let el = Float(state.light.elevationDeg * .pi / 180.0)
            sunNode.eulerAngles = SCNVector3(-el, az, 0)
            container.addChildNode(sunNode)

            let ambNode = SCNNode()
            let ambLight = SCNLight()
            ambLight.type = .ambient
            ambLight.intensity = CGFloat(state.light.ambientIntensity)
            ambLight.color = UIColor(red: 0.72, green: 0.80, blue: 0.92, alpha: 1.0)
            ambNode.light = ambLight
            container.addChildNode(ambNode)

            // 2. Subtle Ground Plane (receives shadows)
            let groundGeo = SCNFloor()
            groundGeo.reflectivity = 0.0
            let groundMat = SCNMaterial()
            groundMat.diffuse.contents = UIColor(red: 0.22, green: 0.24, blue: 0.28, alpha: 1.0)
            groundMat.roughness.contents = 0.95
            groundGeo.materials = [groundMat]
            let groundNode = SCNNode(geometry: groundGeo)
            groundNode.position = SCNVector3(0, 0, 0)
            container.addChildNode(groundNode)

            // 3. Perspective Ground Grid
            if state.showGrid {
                container.addChildNode(makeGridNode(spacing: Float(max(1.0, state.gridSpacing)), halfExtent: 36))
            }

            // 4. Horizon Ring (Eye Level Visual Guide at Far Distance)
            if state.showHorizon {
                let camY = view.pointOfView?.worldPosition.y ?? 2.5
                container.addChildNode(makeHorizonGuideNode(yLevel: camY, radius: 75))
            }

            // 5. 1.7m Human Scale Reference Silhouette
            if state.showHumanScaleBar {
                container.addChildNode(makeHumanScaleBarNode())
            }

            // 6. Placed Blockout Volumes
            for block in state.blocks {
                let isSelected = (block.id == selectedBlockID)
                let node = makeBlockNode(block: block, isSelected: isSelected)
                container.addChildNode(node)

                // Vanishing perspective extension lines from selected block
                if isSelected && state.showVanishingLines {
                    container.addChildNode(makeVanishingLinesNode(for: block))
                }
            }

            scene.rootNode.addChildNode(container)
        }

        private func makeBlockNode(block: PerspectiveBlock, isSelected: Bool) -> SCNNode {
            let geometry: SCNGeometry
            switch block.shape {
            case .box:
                geometry = SCNBox(width: CGFloat(block.scaleX), height: CGFloat(block.scaleY), length: CGFloat(block.scaleZ), chamferRadius: 0.03)
            case .cylinder:
                geometry = SCNCylinder(radius: CGFloat(max(block.scaleX, block.scaleZ) * 0.5), height: CGFloat(block.scaleY))
            case .cone:
                geometry = SCNCone(topRadius: 0.04, bottomRadius: CGFloat(max(block.scaleX, block.scaleZ) * 0.5), height: CGFloat(block.scaleY))
            case .ramp:
                let box = SCNBox(width: CGFloat(block.scaleX), height: CGFloat(block.scaleY * 0.35), length: CGFloat(block.scaleZ), chamferRadius: 0.02)
                geometry = box
            }

            let mat = SCNMaterial()
            mat.diffuse.contents = isSelected
                ? UIColor(red: 0.45, green: 0.72, blue: 0.98, alpha: 1.0)
                : SwatchColor(hex: block.colorHex).uiColor
            mat.roughness.contents = 0.85
            mat.lightingModel = .physicallyBased
            geometry.materials = [mat]

            let node = SCNNode(geometry: geometry)
            node.name = "block_\(block.id.uuidString)"
            node.position = SCNVector3(Float(block.posX), Float(block.posY), Float(block.posZ))
            if block.shape == .ramp {
                node.eulerAngles = SCNVector3(Float(-22.0 * .pi / 180.0), Float(block.rotYDeg * .pi / 180.0), 0)
            } else {
                node.eulerAngles = SCNVector3(0, Float(block.rotYDeg * .pi / 180.0), 0)
            }
            return node
        }

        private func makeGridNode(spacing: Float, halfExtent: Float) -> SCNNode {
            var vertices: [SCNVector3] = []
            var indices: [Int32] = []
            var idx: Int32 = 0

            var v = -halfExtent
            while v <= halfExtent + 0.001 {
                // Parallel to Z
                vertices.append(SCNVector3(v, 0.01, -halfExtent))
                vertices.append(SCNVector3(v, 0.01, halfExtent))
                indices.append(idx); indices.append(idx + 1)
                idx += 2

                // Parallel to X
                vertices.append(SCNVector3(-halfExtent, 0.01, v))
                vertices.append(SCNVector3(halfExtent, 0.01, v))
                indices.append(idx); indices.append(idx + 1)
                idx += 2

                v += spacing
            }

            let source = SCNGeometrySource(vertices: vertices)
            let element = SCNGeometryElement(indices: indices, primitiveType: .line)
            let geo = SCNGeometry(sources: [source], elements: [element])
            let mat = SCNMaterial()
            mat.diffuse.contents = UIColor.white.withAlphaComponent(0.24)
            mat.lightingModel = .constant
            geo.materials = [mat]
            return SCNNode(geometry: geo)
        }

        private func makeHorizonGuideNode(yLevel: Float, radius: Float) -> SCNNode {
            let segments = 64
            var vertices: [SCNVector3] = []
            var indices: [Int32] = []
            for i in 0..<segments {
                let a = Float(i) / Float(segments) * Float.pi * 2
                vertices.append(SCNVector3(cos(a) * radius, yLevel, sin(a) * radius))
                indices.append(Int32(i))
                indices.append(Int32((i + 1) % segments))
            }
            let source = SCNGeometrySource(vertices: vertices)
            let element = SCNGeometryElement(indices: indices, primitiveType: .line)
            let geo = SCNGeometry(sources: [source], elements: [element])
            let mat = SCNMaterial()
            mat.diffuse.contents = UIColor.systemCyan.withAlphaComponent(0.75)
            mat.lightingModel = .constant
            geo.materials = [mat]
            return SCNNode(geometry: geo)
        }

        private func makeVanishingLinesNode(for block: PerspectiveBlock) -> SCNNode {
            let parentNode = SCNNode()
            parentNode.position = SCNVector3(Float(block.posX), Float(block.posY), Float(block.posZ))
            parentNode.eulerAngles = SCNVector3(0, Float(block.rotYDeg * .pi / 180.0), 0)

            let hw = Float(block.scaleX * 0.5)
            let hh = Float(block.scaleY * 0.5)
            let hd = Float(block.scaleZ * 0.5)
            let ext: Float = 45.0

            // X-axis vanishing guide lines (Orange)
            let xLines: [(SCNVector3, SCNVector3)] = [
                (SCNVector3(-ext, -hh, -hd), SCNVector3(ext, -hh, -hd)),
                (SCNVector3(-ext, hh, -hd), SCNVector3(ext, hh, -hd)),
                (SCNVector3(-ext, -hh, hd), SCNVector3(ext, -hh, hd)),
                (SCNVector3(-ext, hh, hd), SCNVector3(ext, hh, hd))
            ]
            parentNode.addChildNode(makeLinesGeometryNode(segments: xLines, color: UIColor.systemOrange.withAlphaComponent(0.7)))

            // Z-axis vanishing guide lines (Green)
            let zLines: [(SCNVector3, SCNVector3)] = [
                (SCNVector3(-hw, -hh, -ext), SCNVector3(-hw, -hh, ext)),
                (SCNVector3(hw, -hh, -ext), SCNVector3(hw, -hh, ext)),
                (SCNVector3(-hw, hh, -ext), SCNVector3(-hw, hh, ext)),
                (SCNVector3(hw, hh, -ext), SCNVector3(hw, hh, ext))
            ]
            parentNode.addChildNode(makeLinesGeometryNode(segments: zLines, color: UIColor.systemGreen.withAlphaComponent(0.7)))

            return parentNode
        }

        private func makeLinesGeometryNode(segments: [(SCNVector3, SCNVector3)], color: UIColor) -> SCNNode {
            var verts: [SCNVector3] = []
            var indices: [Int32] = []
            for (i, seg) in segments.enumerated() {
                verts.append(seg.0)
                verts.append(seg.1)
                indices.append(Int32(i * 2))
                indices.append(Int32(i * 2 + 1))
            }
            let src = SCNGeometrySource(vertices: verts)
            let el = SCNGeometryElement(indices: indices, primitiveType: .line)
            let geo = SCNGeometry(sources: [src], elements: [el])
            let mat = SCNMaterial()
            mat.diffuse.contents = color
            mat.lightingModel = .constant
            geo.materials = [mat]
            return SCNNode(geometry: geo)
        }

        private func makeHumanScaleBarNode() -> SCNNode {
            let group = SCNNode()
            group.position = SCNVector3(1.8, 0, 5.5)

            let mat = SCNMaterial()
            mat.diffuse.contents = UIColor.systemYellow
            mat.lightingModel = .constant

            let body = SCNCapsule(capRadius: 0.16, height: 1.38)
            body.materials = [mat]
            let bodyNode = SCNNode(geometry: body)
            bodyNode.position = SCNVector3(0, 0.72, 0)

            let head = SCNSphere(radius: 0.12)
            head.materials = [mat]
            let headNode = SCNNode(geometry: head)
            headNode.position = SCNVector3(0, 1.58, 0)

            group.addChildNode(bodyNode)
            group.addChildNode(headNode)
            return group
        }
    }
}
