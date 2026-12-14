import SwiftUI
import SceneKit
import UIKit

/// 관절 조작 3D 포즈 & 광원 스튜디오 (두상 · 몸 전체 · 손)
struct Pose3DStudioView: View {
    @Binding var poseState: Pose3DState
    let editingCanvasItemID: UUID?
    let onSendToCanvas: (UIImage, Pose3DState) -> Void

    @State private var selectedJointID: String = "lShoulder"
    @State private var showLightControls: Bool = false
    @State private var snapshotTrigger: Int = 0
    @State private var pendingSnapshot: Bool = false

    private var descriptors: [JointDescriptor] {
        Pose3DState.descriptors(for: poseState.modelKind)
    }

    private var activeDescriptor: JointDescriptor {
        descriptors.first(where: { $0.id == selectedJointID }) ?? descriptors[0]
    }

    var body: some View {
        VStack(spacing: 8) {
            // Top Model Switcher + Send to Canvas
            HStack(spacing: 6) {
                Picker("모델", selection: Binding(
                    get: { poseState.modelKind },
                    set: { newKind in
                        poseState = Pose3DState.defaultState(for: newKind)
                        selectedJointID = Pose3DState.descriptors(for: newKind).first?.id ?? "neck"
                    }
                )) {
                    ForEach(PoseModelKind.allCases) { kind in
                        Text(kind.rawValue).tag(kind)
                    }
                }
                .pickerStyle(.segmented)

                Button {
                    pendingSnapshot = true
                    snapshotTrigger += 1
                } label: {
                    Label(editingCanvasItemID == nil ? "캔버스에 올리기" : "업데이트", systemImage: "arrow.up.right.square.fill")
                        .font(.caption.bold())
                }
                .buttonStyle(.borderedProminent)
            }
            .padding(.horizontal, 10)
            .padding(.top, 6)

            // 3D Articulated Model Viewport
            ZStack(alignment: .bottomLeading) {
                PoseSceneKitView(
                    state: poseState,
                    selectedJointID: selectedJointID,
                    snapshotTrigger: snapshotTrigger,
                    onJointTapped: { jointID in
                        selectedJointID = jointID
                    },
                    onSnapshotReady: { image in
                        guard pendingSnapshot else { return }
                        pendingSnapshot = false
                        onSendToCanvas(image, poseState)
                    }
                )
                .frame(height: 255)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(Color.white.opacity(0.12), lineWidth: 1)
                )

                Text("부위 탭: 관절 선택 · 드래그: 카메라 회전")
                    .font(.system(size: 10))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(.ultraThinMaterial, in: Capsule())
                    .padding(8)
                    .allowsHitTesting(false)
            }
            .padding(.horizontal, 10)

            // Toggle between Joint Controls & Light Controls
            HStack(spacing: 8) {
                Button {
                    showLightControls = false
                } label: {
                    Label("관절 조작", systemImage: "figure.walk")
                        .font(.caption.bold())
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .tint(!showLightControls ? .accentColor : .secondary)

                Button {
                    showLightControls = true
                } label: {
                    Label("광원 조절", systemImage: "sun.max.fill")
                        .font(.caption.bold())
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .tint(showLightControls ? .accentColor : .secondary)

                Menu {
                    posePresetsMenu
                } label: {
                    Label("포즈", systemImage: "sparkles")
                        .font(.caption.bold())
                }
                .buttonStyle(.bordered)
            }
            .padding(.horizontal, 10)

            ScrollView {
                if showLightControls {
                    lightControlsView
                } else {
                    jointControlsView
                }
            }
            .padding(.horizontal, 10)
        }
        .onAppear {
            if !descriptors.contains(where: { $0.id == selectedJointID }) {
                selectedJointID = descriptors.first?.id ?? "neck"
            }
        }
    }

    // MARK: - Joint Selector & Rotation Sliders

    private var jointControlsView: some View {
        VStack(alignment: .leading, spacing: 10) {
            // Joint Chips
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(descriptors) { desc in
                        Button {
                            selectedJointID = desc.id
                        } label: {
                            Text(desc.displayName)
                                .font(.caption2.bold())
                                .padding(.horizontal, 9)
                                .padding(.vertical, 5)
                                .background(
                                    selectedJointID == desc.id ? Color.orange : Color.secondary.opacity(0.2),
                                    in: Capsule()
                                )
                                .foregroundColor(selectedJointID == desc.id ? .black : .primary)
                        }
                    }
                }
            }

            // Active Joint Sliders
            let desc = activeDescriptor
            let currentAngle = poseState.angle(for: desc.id)

            VStack(spacing: 8) {
                HStack {
                    Text("선택 관절: \(desc.displayName)")
                        .font(.caption.bold())
                    Spacer()
                    Button("이 관절 초기화") {
                        poseState.setAngle(JointAngle(), for: desc.id)
                    }
                    .font(.caption2)
                }

                if desc.xRange.lowerBound < desc.xRange.upperBound {
                    angleSlider(
                        "앞뒤 굽힘 (X)",
                        value: Binding(
                            get: { currentAngle.x },
                            set: { v in
                                var a = poseState.angle(for: desc.id)
                                a.x = v
                                poseState.setAngle(a, for: desc.id)
                            }
                        ),
                        range: desc.xRange
                    )
                }

                if desc.yRange.lowerBound < desc.yRange.upperBound {
                    angleSlider(
                        "좌우 비틀기 (Y)",
                        value: Binding(
                            get: { currentAngle.y },
                            set: { v in
                                var a = poseState.angle(for: desc.id)
                                a.y = v
                                poseState.setAngle(a, for: desc.id)
                            }
                        ),
                        range: desc.yRange
                    )
                }

                if desc.zRange.lowerBound < desc.zRange.upperBound {
                    angleSlider(
                        "기울임·벌림 (Z)",
                        value: Binding(
                            get: { currentAngle.z },
                            set: { v in
                                var a = poseState.angle(for: desc.id)
                                a.z = v
                                poseState.setAngle(a, for: desc.id)
                            }
                        ),
                        range: desc.zRange
                    )
                }
            }
            .padding(10)
            .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
        }
        .padding(.bottom, 16)
    }

    private var lightControlsView: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("실시간 3D 조명 위치")
                .font(.caption.bold())
            angleSlider("광원 수평", value: $poseState.light.azimuthDeg, range: -180...180)
            angleSlider("광원 높이", value: $poseState.light.elevationDeg, range: -30...85)
            HStack(spacing: 6) {
                Text("주광 강도").font(.caption2).frame(width: 82, alignment: .leading)
                Slider(value: $poseState.light.intensity, in: 200...2200)
                Text("\(Int(poseState.light.intensity))").font(.caption2.monospacedDigit()).frame(width: 40, alignment: .trailing)
            }
            HStack(spacing: 6) {
                Text("환경광").font(.caption2).frame(width: 82, alignment: .leading)
                Slider(value: $poseState.light.ambientIntensity, in: 40...800)
                Text("\(Int(poseState.light.ambientIntensity))").font(.caption2.monospacedDigit()).frame(width: 40, alignment: .trailing)
            }
        }
        .padding(10)
        .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
        .padding(.bottom, 16)
    }

    @ViewBuilder
    private var posePresetsMenu: some View {
        Button("포즈 전체 초기화") {
            poseState = Pose3DState.defaultState(for: poseState.modelKind)
        }
        switch poseState.modelKind {
        case .head:
            Button("3/4 얼짱 각도") {
                poseState.joints["neck"] = JointAngle(x: 8, y: -28, z: -6)
                poseState.joints["head"] = JointAngle(x: 6, y: -10, z: 5)
            }
            Button("위 올려다보기 (앙각)") {
                poseState.joints["neck"] = JointAngle(x: -22, y: 12, z: 0)
                poseState.joints["head"] = JointAngle(x: -16, y: 0, z: 0)
            }
        case .fullBody:
            Button("역동적 액션 포즈") {
                poseState.joints["spine"] = JointAngle(x: 15, y: -18, z: -6)
                poseState.joints["lShoulder"] = JointAngle(x: -85, y: 20, z: -35)
                poseState.joints["lElbow"] = JointAngle(x: -75, y: 0, z: 0)
                poseState.joints["rShoulder"] = JointAngle(x: 35, y: -15, z: 25)
                poseState.joints["rElbow"] = JointAngle(x: -55, y: 0, z: 0)
                poseState.joints["lHip"] = JointAngle(x: -45, y: 0, z: -12)
                poseState.joints["lKnee"] = JointAngle(x: 55, y: 0, z: 0)
                poseState.joints["rHip"] = JointAngle(x: 28, y: 0, z: 10)
                poseState.joints["rKnee"] = JointAngle(x: 35, y: 0, z: 0)
            }
            Button("앉아있는 포즈") {
                poseState.joints["spine"] = JointAngle(x: 10, y: 0, z: 0)
                poseState.joints["lHip"] = JointAngle(x: -88, y: 0, z: -6)
                poseState.joints["lKnee"] = JointAngle(x: 90, y: 0, z: 0)
                poseState.joints["rHip"] = JointAngle(x: -88, y: 0, z: 6)
                poseState.joints["rKnee"] = JointAngle(x: 90, y: 0, z: 0)
                poseState.joints["lShoulder"] = JointAngle(x: -25, y: 0, z: -10)
                poseState.joints["lElbow"] = JointAngle(x: -60, y: 0, z: 0)
                poseState.joints["rShoulder"] = JointAngle(x: -25, y: 0, z: 10)
                poseState.joints["rElbow"] = JointAngle(x: -60, y: 0, z: 0)
            }
        case .hand:
            Button("주먹 쥐기") {
                for f in ["index", "middle", "ring", "pinky"] {
                    poseState.joints["\(f)1"] = JointAngle(x: 82, y: 0, z: 0)
                    poseState.joints["\(f)2"] = JointAngle(x: 95, y: 0, z: 0)
                    poseState.joints["\(f)3"] = JointAngle(x: 70, y: 0, z: 0)
                }
                poseState.joints["thumb1"] = JointAngle(x: 45, y: 40, z: -20)
                poseState.joints["thumb2"] = JointAngle(x: 55, y: 0, z: 0)
            }
            Button("검지 가리키기") {
                poseState.joints["index1"] = JointAngle(x: 0, y: 0, z: 0)
                poseState.joints["index2"] = JointAngle(x: 0, y: 0, z: 0)
                poseState.joints["index3"] = JointAngle(x: 0, y: 0, z: 0)
                for f in ["middle", "ring", "pinky"] {
                    poseState.joints["\(f)1"] = JointAngle(x: 82, y: 0, z: 0)
                    poseState.joints["\(f)2"] = JointAngle(x: 95, y: 0, z: 0)
                    poseState.joints["\(f)3"] = JointAngle(x: 65, y: 0, z: 0)
                }
                poseState.joints["thumb1"] = JointAngle(x: 35, y: 32, z: -15)
                poseState.joints["thumb2"] = JointAngle(x: 40, y: 0, z: 0)
            }
            Button("무기/물건 쥐기") {
                for f in ["index", "middle", "ring", "pinky"] {
                    poseState.joints["\(f)1"] = JointAngle(x: 55, y: 0, z: 0)
                    poseState.joints["\(f)2"] = JointAngle(x: 65, y: 0, z: 0)
                    poseState.joints["\(f)3"] = JointAngle(x: 40, y: 0, z: 0)
                }
                poseState.joints["thumb1"] = JointAngle(x: 32, y: 38, z: -10)
                poseState.joints["thumb2"] = JointAngle(x: 35, y: 0, z: 0)
            }
        }
    }

    private func angleSlider(_ label: String, value: Binding<Double>, range: ClosedRange<Double>) -> some View {
        HStack(spacing: 6) {
            Text(label)
                .font(.caption2)
                .frame(width: 82, alignment: .leading)
            Slider(value: value, in: range)
            Text("\(Int(value.wrappedValue))°")
                .font(.caption2.monospacedDigit())
                .frame(width: 40, alignment: .trailing)
        }
    }
}

// MARK: - SceneKit Representable for Articulated Head, Full Body & Hand

private struct PoseSceneKitView: UIViewRepresentable {
    let state: Pose3DState
    let selectedJointID: String
    let snapshotTrigger: Int
    let onJointTapped: (String) -> Void
    let onSnapshotReady: (UIImage) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView()
        view.backgroundColor = UIColor(red: 0.13, green: 0.14, blue: 0.17, alpha: 1.0)
        view.antialiasingMode = .multisampling4X
        view.allowsCameraControl = true
        view.autoenablesDefaultLighting = false

        let scene = SCNScene()
        scene.background.contents = UIColor(red: 0.13, green: 0.14, blue: 0.17, alpha: 1.0)
        view.scene = scene

        let camNode = SCNNode()
        camNode.name = "poseCamera"
        let cam = SCNCamera()
        cam.fieldOfView = 40
        camNode.camera = cam
        scene.rootNode.addChildNode(camNode)
        view.pointOfView = camNode

        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleTap(_:)))
        view.addGestureRecognizer(tap)

        context.coordinator.scnView = view
        context.coordinator.syncModel(state: state, selectedJointID: selectedJointID, resetCamera: true)
        return view
    }

    func updateUIView(_ uiView: SCNView, context: Context) {
        context.coordinator.parent = self
        let modelChanged = (context.coordinator.currentModelKind != state.modelKind)
        context.coordinator.syncModel(state: state, selectedJointID: selectedJointID, resetCamera: modelChanged)

        if context.coordinator.lastSnapshotTrigger != snapshotTrigger {
            context.coordinator.lastSnapshotTrigger = snapshotTrigger
            DispatchQueue.main.async {
                let snap = uiView.snapshot()
                onSnapshotReady(snap)
            }
        }
    }

    final class Coordinator: NSObject {
        var parent: PoseSceneKitView
        weak var scnView: SCNView?
        var currentModelKind: PoseModelKind?
        var lastSnapshotTrigger: Int = 0
        private var jointNodes: [String: SCNNode] = [:]
        private var jointMarkerMaterials: [String: SCNMaterial] = [:]
        private var keyLightNode: SCNNode?
        private var ambientLightNode: SCNNode?

        init(_ parent: PoseSceneKitView) {
            self.parent = parent
        }

        @objc func handleTap(_ gesture: UITapGestureRecognizer) {
            guard let view = scnView else { return }
            let loc = gesture.location(in: view)
            let hits = view.hitTest(loc, options: [:])
            for hit in hits {
                var cursor: SCNNode? = hit.node
                while let node = cursor {
                    if let name = node.name, name.hasPrefix("joint_") {
                        let jointID = String(name.dropFirst(6))
                        parent.onJointTapped(jointID)
                        return
                    }
                    cursor = node.parent
                }
            }
        }

        func syncModel(state: Pose3DState, selectedJointID: String, resetCamera: Bool) {
            guard let view = scnView, let scene = view.scene else { return }

            if currentModelKind != state.modelKind {
                currentModelKind = state.modelKind
                rebuildRig(in: scene, kind: state.modelKind)
            }

            if resetCamera, let camNode = scene.rootNode.childNode(withName: "poseCamera", recursively: false) {
                switch state.modelKind {
                case .head:
                    camNode.position = SCNVector3(0.4, 0.25, 2.2)
                    camNode.look(at: SCNVector3(0, 0.15, 0))
                case .fullBody:
                    camNode.position = SCNVector3(0.8, 1.15, 4.6)
                    camNode.look(at: SCNVector3(0, 0.95, 0))
                case .hand:
                    camNode.position = SCNVector3(0.25, 0.55, 2.3)
                    camNode.look(at: SCNVector3(0, 0.45, 0))
                }
                view.pointOfView = camNode
            }

            // Apply all joint rotations
            for (jointID, node) in jointNodes {
                let angle = state.angle(for: jointID)
                node.eulerAngles = SCNVector3(
                    Float(angle.x * .pi / 180.0),
                    Float(angle.y * .pi / 180.0),
                    Float(angle.z * .pi / 180.0)
                )
            }

            // Highlight currently selected joint sphere
            for (jointID, mat) in jointMarkerMaterials {
                if jointID == selectedJointID {
                    mat.diffuse.contents = UIColor.systemOrange
                    mat.emission.contents = UIColor.systemOrange.withAlphaComponent(0.35)
                } else {
                    mat.diffuse.contents = UIColor(red: 0.68, green: 0.72, blue: 0.78, alpha: 1.0)
                    mat.emission.contents = UIColor.black
                }
            }

            // Update Light Direction & Intensity
            if let keyLightNode, let light = keyLightNode.light {
                let az = Float(state.light.azimuthDeg * .pi / 180.0)
                let el = Float(state.light.elevationDeg * .pi / 180.0)
                keyLightNode.eulerAngles = SCNVector3(-el, az, 0)
                light.intensity = CGFloat(state.light.intensity)
                light.color = SwatchColor(hex: state.light.colorHex).uiColor
            }
            if let ambientLightNode, let amb = ambientLightNode.light {
                amb.intensity = CGFloat(state.light.ambientIntensity)
            }
        }

        private func rebuildRig(in scene: SCNScene, kind: PoseModelKind) {
            scene.rootNode.childNode(withName: "rigRoot", recursively: false)?.removeFromParentNode()
            jointNodes.removeAll()
            jointMarkerMaterials.removeAll()

            let root = SCNNode()
            root.name = "rigRoot"

            // Key Directional Light
            let keyNode = SCNNode()
            let keyLight = SCNLight()
            keyLight.type = .directional
            keyLight.castsShadow = true
            keyLight.shadowRadius = 2.5
            keyLight.shadowColor = UIColor.black.withAlphaComponent(0.6)
            keyNode.light = keyLight
            root.addChildNode(keyNode)
            self.keyLightNode = keyNode

            // Ambient Light
            let ambNode = SCNNode()
            let ambLight = SCNLight()
            ambLight.type = .ambient
            ambLight.color = UIColor(red: 0.72, green: 0.78, blue: 0.88, alpha: 1.0)
            ambNode.light = ambLight
            root.addChildNode(ambNode)
            self.ambientLightNode = ambNode

            // Rim Back Light for clear silhouette
            let rimNode = SCNNode()
            let rimLight = SCNLight()
            rimLight.type = .directional
            rimLight.intensity = 320
            rimLight.color = UIColor(red: 0.55, green: 0.75, blue: 1.0, alpha: 1.0)
            rimNode.light = rimLight
            rimNode.eulerAngles = SCNVector3(-0.3, Float.pi * 0.85, 0)
            root.addChildNode(rimNode)

            switch kind {
            case .head:
                root.addChildNode(buildAsaroHeadRig())
            case .fullBody:
                root.addChildNode(buildFullBodyRig())
            case .hand:
                root.addChildNode(buildHandRig())
            }

            scene.rootNode.addChildNode(root)
        }

        // MARK: - Material & Joint Factory Helpers

        private func bodyMaterial() -> SCNMaterial {
            let mat = SCNMaterial()
            mat.diffuse.contents = UIColor(red: 0.86, green: 0.84, blue: 0.81, alpha: 1.0)
            mat.roughness.contents = 0.75
            mat.lightingModel = .physicallyBased
            return mat
        }

        private func makeJoint(id: String, position: SCNVector3, markerRadius: CGFloat) -> SCNNode {
            let joint = SCNNode()
            joint.name = "joint_\(id)"
            joint.position = position

            let mat = SCNMaterial()
            mat.roughness.contents = 0.6
            mat.lightingModel = .physicallyBased
            jointMarkerMaterials[id] = mat

            let sphere = SCNSphere(radius: markerRadius)
            sphere.materials = [mat]
            let marker = SCNNode(geometry: sphere)
            marker.name = "joint_\(id)"
            joint.addChildNode(marker)

            jointNodes[id] = joint
            return joint
        }

        private func makeLimbSegment(geometry: SCNGeometry, offset: SCNVector3, jointID: String) -> SCNNode {
            geometry.materials = [bodyMaterial()]
            let node = SCNNode(geometry: geometry)
            node.position = offset
            node.name = "joint_\(jointID)"
            return node
        }

        // MARK: - 1. Planar Asaro-Style Head Rig (Neck + Head + Jaw)

        private func buildAsaroHeadRig() -> SCNNode {
            let base = SCNNode()

            // Shoulder Bust Pedestal
            let bust = SCNBox(width: 0.95, height: 0.28, length: 0.45, chamferRadius: 0.08)
            bust.materials = [bodyMaterial()]
            let bustNode = SCNNode(geometry: bust)
            bustNode.position = SCNVector3(0, -0.35, 0)
            base.addChildNode(bustNode)

            let neck = makeJoint(id: "neck", position: SCNVector3(0, -0.20, 0), markerRadius: 0.07)
            neck.addChildNode(makeLimbSegment(geometry: SCNCylinder(radius: 0.13, height: 0.28), offset: SCNVector3(0, 0.14, 0), jointID: "neck"))
            base.addChildNode(neck)

            let head = makeJoint(id: "head", position: SCNVector3(0, 0.28, 0.02), markerRadius: 0.06)
            // Cranium (Main planar block with chamfer for sharp light/shadow planes)
            let cranium = SCNBox(width: 0.44, height: 0.48, length: 0.50, chamferRadius: 0.11)
            head.addChildNode(makeLimbSegment(geometry: cranium, offset: SCNVector3(0, 0.24, -0.02), jointID: "head"))

            // Brow Ridge Plane (creates realistic eye-socket shadow)
            let brow = SCNBox(width: 0.40, height: 0.08, length: 0.14, chamferRadius: 0.02)
            head.addChildNode(makeLimbSegment(geometry: brow, offset: SCNVector3(0, 0.28, 0.21), jointID: "head"))

            // Cheekbones (Left & Right planes)
            let cheekL = SCNBox(width: 0.14, height: 0.12, length: 0.12, chamferRadius: 0.03)
            head.addChildNode(makeLimbSegment(geometry: cheekL, offset: SCNVector3(-0.15, 0.15, 0.19), jointID: "head"))
            let cheekR = SCNBox(width: 0.14, height: 0.12, length: 0.12, chamferRadius: 0.03)
            head.addChildNode(makeLimbSegment(geometry: cheekR, offset: SCNVector3(0.15, 0.15, 0.19), jointID: "head"))

            // Nose Bridge Wedge
            let nose = SCNBox(width: 0.07, height: 0.15, length: 0.12, chamferRadius: 0.015)
            let noseNode = makeLimbSegment(geometry: nose, offset: SCNVector3(0, 0.18, 0.26), jointID: "head")
            noseNode.eulerAngles = SCNVector3(-0.22, 0, 0)
            head.addChildNode(noseNode)

            // Ears
            let earL = SCNBox(width: 0.04, height: 0.15, length: 0.09, chamferRadius: 0.015)
            head.addChildNode(makeLimbSegment(geometry: earL, offset: SCNVector3(-0.23, 0.17, -0.02), jointID: "head"))
            let earR = SCNBox(width: 0.04, height: 0.15, length: 0.09, chamferRadius: 0.015)
            head.addChildNode(makeLimbSegment(geometry: earR, offset: SCNVector3(0.23, 0.17, -0.02), jointID: "head"))

            // Articulated Jaw
            let jaw = makeJoint(id: "jaw", position: SCNVector3(0, 0.09, 0.05), markerRadius: 0.04)
            let chin = SCNBox(width: 0.28, height: 0.16, length: 0.26, chamferRadius: 0.05)
            jaw.addChildNode(makeLimbSegment(geometry: chin, offset: SCNVector3(0, -0.06, 0.11), jointID: "jaw"))
            head.addChildNode(jaw)

            neck.addChildNode(head)
            return base
        }

        // MARK: - 2. Full Body Articulated Mannequin Rig

        private func buildFullBodyRig() -> SCNNode {
            let root = SCNNode()

            // Pelvis (Root Joint)
            let pelvis = makeJoint(id: "pelvis", position: SCNVector3(0, 0.96, 0), markerRadius: 0.06)
            pelvis.addChildNode(makeLimbSegment(geometry: SCNBox(width: 0.34, height: 0.18, length: 0.22, chamferRadius: 0.06), offset: SCNVector3(0, 0, 0), jointID: "pelvis"))
            root.addChildNode(pelvis)

            // Spine -> Chest -> Neck -> Head
            let spine = makeJoint(id: "spine", position: SCNVector3(0, 0.11, 0), markerRadius: 0.055)
            spine.addChildNode(makeLimbSegment(geometry: SCNCylinder(radius: 0.12, height: 0.18), offset: SCNVector3(0, 0.09, 0), jointID: "spine"))
            pelvis.addChildNode(spine)

            let chest = makeJoint(id: "chest", position: SCNVector3(0, 0.18, 0), markerRadius: 0.055)
            chest.addChildNode(makeLimbSegment(geometry: SCNBox(width: 0.40, height: 0.34, length: 0.24, chamferRadius: 0.08), offset: SCNVector3(0, 0.17, 0), jointID: "chest"))
            spine.addChildNode(chest)

            let neck = makeJoint(id: "neck", position: SCNVector3(0, 0.36, 0), markerRadius: 0.045)
            neck.addChildNode(makeLimbSegment(geometry: SCNCylinder(radius: 0.06, height: 0.10), offset: SCNVector3(0, 0.05, 0), jointID: "neck"))
            neck.addChildNode(makeLimbSegment(geometry: SCNBox(width: 0.20, height: 0.25, length: 0.22, chamferRadius: 0.07), offset: SCNVector3(0, 0.21, 0.02), jointID: "neck"))
            chest.addChildNode(neck)

            // Arms (Left & Right)
            buildArm(parent: chest, side: -1, prefix: "l")
            buildArm(parent: chest, side: 1, prefix: "r")

            // Legs (Left & Right)
            buildLeg(parent: pelvis, side: -1, prefix: "l")
            buildLeg(parent: pelvis, side: 1, prefix: "r")

            return root
        }

        private func buildArm(parent: SCNNode, side: Float, prefix: String) {
            let shoulder = makeJoint(id: "\(prefix)Shoulder", position: SCNVector3(side * 0.25, 0.29, 0), markerRadius: 0.055)
            shoulder.addChildNode(makeLimbSegment(geometry: SCNCapsule(capRadius: 0.055, height: 0.32), offset: SCNVector3(0, -0.16, 0), jointID: "\(prefix)Shoulder"))
            parent.addChildNode(shoulder)

            let elbow = makeJoint(id: "\(prefix)Elbow", position: SCNVector3(0, -0.31, 0), markerRadius: 0.048)
            elbow.addChildNode(makeLimbSegment(geometry: SCNCapsule(capRadius: 0.046, height: 0.28), offset: SCNVector3(0, -0.14, 0), jointID: "\(prefix)Elbow"))
            shoulder.addChildNode(elbow)

            let wrist = makeJoint(id: "\(prefix)Wrist", position: SCNVector3(0, -0.27, 0), markerRadius: 0.038)
            wrist.addChildNode(makeLimbSegment(geometry: SCNBox(width: 0.08, height: 0.15, length: 0.04, chamferRadius: 0.015), offset: SCNVector3(0, -0.08, 0), jointID: "\(prefix)Wrist"))
            elbow.addChildNode(wrist)
        }

        private func buildLeg(parent: SCNNode, side: Float, prefix: String) {
            let hip = makeJoint(id: "\(prefix)Hip", position: SCNVector3(side * 0.11, -0.06, 0), markerRadius: 0.06)
            hip.addChildNode(makeLimbSegment(geometry: SCNCapsule(capRadius: 0.075, height: 0.44), offset: SCNVector3(0, -0.22, 0), jointID: "\(prefix)Hip"))
            parent.addChildNode(hip)

            let knee = makeJoint(id: "\(prefix)Knee", position: SCNVector3(0, -0.43, 0), markerRadius: 0.055)
            knee.addChildNode(makeLimbSegment(geometry: SCNCapsule(capRadius: 0.06, height: 0.42), offset: SCNVector3(0, -0.21, 0), jointID: "\(prefix)Knee"))
            hip.addChildNode(knee)

            let ankle = makeJoint(id: "\(prefix)Ankle", position: SCNVector3(0, -0.41, 0), markerRadius: 0.045)
            ankle.addChildNode(makeLimbSegment(geometry: SCNBox(width: 0.10, height: 0.07, length: 0.22, chamferRadius: 0.02), offset: SCNVector3(0, -0.04, 0.05), jointID: "\(prefix)Ankle"))
            knee.addChildNode(ankle)
        }

        // MARK: - 3. Articulated Hand Rig (Wrist + 5 Fingers x 3 Phalanges)

        private func buildHandRig() -> SCNNode {
            let root = SCNNode()

            // Forearm Stub
            let forearm = SCNNode(geometry: SCNCylinder(radius: 0.14, height: 0.36))
            forearm.geometry?.materials = [bodyMaterial()]
            forearm.position = SCNVector3(0, -0.22, 0)
            root.addChildNode(forearm)

            let wrist = makeJoint(id: "wrist", position: SCNVector3(0, 0, 0), markerRadius: 0.07)
            // Palm Block
            let palm = SCNBox(width: 0.56, height: 0.58, length: 0.16, chamferRadius: 0.05)
            wrist.addChildNode(makeLimbSegment(geometry: palm, offset: SCNVector3(0, 0.30, 0), jointID: "wrist"))
            root.addChildNode(wrist)

            // 4 Fingers (Index, Middle, Ring, Pinky)
            buildFinger(parent: wrist, prefix: "index", basePos: SCNVector3(-0.20, 0.59, 0), lengths: (0.24, 0.17, 0.13), radius: 0.046)
            buildFinger(parent: wrist, prefix: "middle", basePos: SCNVector3(-0.07, 0.61, 0), lengths: (0.27, 0.19, 0.14), radius: 0.048)
            buildFinger(parent: wrist, prefix: "ring", basePos: SCNVector3(0.07, 0.59, 0), lengths: (0.24, 0.17, 0.13), radius: 0.045)
            buildFinger(parent: wrist, prefix: "pinky", basePos: SCNVector3(0.20, 0.55, 0), lengths: (0.19, 0.14, 0.11), radius: 0.040)

            // Opposable Thumb
            let thumbBase = SCNNode()
            thumbBase.position = SCNVector3(-0.29, 0.24, 0.05)
            thumbBase.eulerAngles = SCNVector3(0, 0.4, 0.65)
            wrist.addChildNode(thumbBase)
            buildFinger(parent: thumbBase, prefix: "thumb", basePos: SCNVector3(0, 0, 0), lengths: (0.20, 0.16, 0.13), radius: 0.052)

            return root
        }

        private func buildFinger(
            parent: SCNNode,
            prefix: String,
            basePos: SCNVector3,
            lengths: (Float, Float, Float),
            radius: CGFloat
        ) {
            let j1 = makeJoint(id: "\(prefix)1", position: basePos, markerRadius: radius * 0.95)
            j1.addChildNode(makeLimbSegment(geometry: SCNCapsule(capRadius: radius, height: CGFloat(lengths.0)), offset: SCNVector3(0, lengths.0 * 0.5, 0), jointID: "\(prefix)1"))
            parent.addChildNode(j1)

            let j2 = makeJoint(id: "\(prefix)2", position: SCNVector3(0, lengths.0, 0), markerRadius: radius * 0.88)
            j2.addChildNode(makeLimbSegment(geometry: SCNCapsule(capRadius: radius * 0.9, height: CGFloat(lengths.1)), offset: SCNVector3(0, lengths.1 * 0.5, 0), jointID: "\(prefix)2"))
            j1.addChildNode(j2)

            let j3 = makeJoint(id: "\(prefix)3", position: SCNVector3(0, lengths.1, 0), markerRadius: radius * 0.80)
            j3.addChildNode(makeLimbSegment(geometry: SCNCapsule(capRadius: radius * 0.82, height: CGFloat(lengths.2)), offset: SCNVector3(0, lengths.2 * 0.5, 0), jointID: "\(prefix)3"))
            j2.addChildNode(j3)
        }
    }
}
