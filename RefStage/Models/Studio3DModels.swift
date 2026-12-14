import Foundation

// MARK: - Shared 3D Light & Atmosphere Settings

struct LightSettings: Codable, Equatable {
    var azimuthDeg: Double = 40.0       // 수평 광원 방향 (-180 ~ 180)
    var elevationDeg: Double = 45.0     // 태양 고도 (5 ~ 85)
    var intensity: Double = 1100.0      // 주광원 강도
    var colorHex: String = "#FFF6E5"    // 주광원 색온도
    var ambientIntensity: Double = 320.0
    var fogEnabled: Bool = true         // 대기 원근(판타지 랜드스케이프)
    var fogStart: Double = 18.0
    var fogEnd: Double = 65.0
    var fogColorHex: String = "#8FA6BF"
}

// MARK: - 3D Perspective & Landscape Blockout Stage

enum BlockShapeKind: String, Codable, CaseIterable, Identifiable {
    case box = "직육면체"
    case cylinder = "원기둥"
    case cone = "원뿔·봉우리"
    case ramp = "경사·지형"

    var id: String { rawValue }

    var systemImage: String {
        switch self {
        case .box: return "cube.fill"
        case .cylinder: return "cylinder.fill"
        case .cone: return "cone.fill"
        case .ramp: return "triangle.lefthalf.filled"
        }
    }
}

struct PerspectiveBlock: Identifiable, Codable, Equatable {
    var id: UUID = UUID()
    var name: String
    var shape: BlockShapeKind
    var posX: Double = 0.0
    var posY: Double = 1.5
    var posZ: Double = 0.0
    var scaleX: Double = 2.0
    var scaleY: Double = 3.0
    var scaleZ: Double = 2.0
    var rotYDeg: Double = 0.0
    var colorHex: String = "#C5CCD6"
}

struct PerspectiveSceneState: Codable, Equatable {
    static let maxBlockCount: Int = 20

    var blocks: [PerspectiveBlock]
    var focalLengthMM: Double = 24.0    // 14mm ~ 85mm (35mm 풀프레임 환산)
    var showGrid: Bool = true
    var gridSpacing: Double = 2.0
    var showHorizon: Bool = true
    var showVanishingLines: Bool = true
    var showHumanScaleBar: Bool = true  // 1.7m 사람 스케일 기준
    var cameraYawDeg: Double = 32.0
    var cameraPitchDeg: Double = 14.0
    var cameraDistance: Double = 22.0
    var cameraTargetX: Double = 0.0
    var cameraTargetY: Double = 2.5
    var cameraTargetZ: Double = 0.0
    var light: LightSettings = LightSettings()

    static func fantasyCastlePreset() -> PerspectiveSceneState {
        PerspectiveSceneState(
            blocks: [
                PerspectiveBlock(name: "메인 성채", shape: .box, posX: 0, posY: 4.5, posZ: -6, scaleX: 5.5, scaleY: 9.0, scaleZ: 4.5, rotYDeg: 10, colorHex: "#C5CCD6"),
                PerspectiveBlock(name: "감시 탑", shape: .cylinder, posX: 3.6, posY: 6.5, posZ: -5.2, scaleX: 1.8, scaleY: 13.0, scaleZ: 1.8, rotYDeg: 0, colorHex: "#D2D7DF"),
                PerspectiveBlock(name: "탑 지붕", shape: .cone, posX: 3.6, posY: 14.5, posZ: -5.2, scaleX: 2.3, scaleY: 3.2, scaleZ: 2.3, rotYDeg: 0, colorHex: "#8D99AE"),
                PerspectiveBlock(name: "좌측 절벽", shape: .box, posX: -7.5, posY: 3.0, posZ: 1.5, scaleX: 5.0, scaleY: 6.0, scaleZ: 7.5, rotYDeg: -18, colorHex: "#9DA7B5"),
                PerspectiveBlock(name: "전경 기둥", shape: .cylinder, posX: 4.8, posY: 2.2, posZ: 5.5, scaleX: 1.1, scaleY: 4.4, scaleZ: 1.1, rotYDeg: 0, colorHex: "#B5BFC9"),
                PerspectiveBlock(name: "원경 산봉우리", shape: .cone, posX: -11.0, posY: 9.0, posZ: -19.0, scaleX: 14.0, scaleY: 18.0, scaleZ: 14.0, rotYDeg: 20, colorHex: "#7A899C")
            ],
            focalLengthMM: 24.0,
            showGrid: true,
            gridSpacing: 2.0,
            showHorizon: true,
            showVanishingLines: true,
            showHumanScaleBar: true,
            cameraYawDeg: 26.0,
            cameraPitchDeg: 12.0,
            cameraDistance: 24.0,
            cameraTargetX: 0.0,
            cameraTargetY: 3.5,
            cameraTargetZ: -2.0,
            light: LightSettings(azimuthDeg: 48, elevationDeg: 32, intensity: 1250, colorHex: "#FFE8C8", ambientIntensity: 300, fogEnabled: true, fogStart: 16, fogEnd: 58, fogColorHex: "#8FA6BF")
        )
    }

    static func emptyPreset() -> PerspectiveSceneState {
        PerspectiveSceneState(
            blocks: [
                PerspectiveBlock(name: "기준 블록 1", shape: .box, posX: 0, posY: 1.5, posZ: 0, scaleX: 2.5, scaleY: 3.0, scaleZ: 2.5, rotYDeg: 0)
            ],
            focalLengthMM: 35.0
        )
    }
}

// MARK: - 3D Articulated Pose Studio (Head, Full Body, Hand)

enum PoseModelKind: String, Codable, CaseIterable, Identifiable {
    case head = "두상"
    case fullBody = "몸 전체"
    case hand = "손"

    var id: String { rawValue }

    var systemImage: String {
        switch self {
        case .head: return "face.smiling"
        case .fullBody: return "figure.stand"
        case .hand: return "hand.raised.fill"
        }
    }
}

struct JointAngle: Codable, Equatable {
    var x: Double = 0.0 // Pitch (앞뒤 굽힘)
    var y: Double = 0.0 // Yaw (좌우 회전)
    var z: Double = 0.0 // Roll (좌우 기울임/벌림)
}

struct JointDescriptor: Identifiable {
    let id: String
    let displayName: String
    let xRange: ClosedRange<Double>
    let yRange: ClosedRange<Double>
    let zRange: ClosedRange<Double>
}

struct Pose3DState: Codable, Equatable {
    var modelKind: PoseModelKind = .fullBody
    var joints: [String: JointAngle] = [:]
    var cameraYawDeg: Double = 25.0
    var cameraPitchDeg: Double = 10.0
    var cameraDistance: Double = 5.2
    var light: LightSettings = LightSettings(
        azimuthDeg: 45,
        elevationDeg: 40,
        intensity: 1150,
        colorHex: "#FFF7EB",
        ambientIntensity: 260,
        fogEnabled: false,
        fogStart: 30,
        fogEnd: 80,
        fogColorHex: "#20242B"
    )

    func angle(for jointID: String) -> JointAngle {
        joints[jointID] ?? JointAngle()
    }

    mutating func setAngle(_ angle: JointAngle, for jointID: String) {
        joints[jointID] = angle
    }

    static func defaultState(for kind: PoseModelKind) -> Pose3DState {
        var state = Pose3DState(modelKind: kind)
        switch kind {
        case .head:
            state.cameraDistance = 2.6
            state.cameraYawDeg = 22
            state.cameraPitchDeg = 6
        case .fullBody:
            state.cameraDistance = 5.4
            state.cameraYawDeg = 24
            state.cameraPitchDeg = 8
            state.joints["lShoulder"] = JointAngle(x: 0, y: 0, z: -12)
            state.joints["rShoulder"] = JointAngle(x: 0, y: 0, z: 12)
        case .hand:
            state.cameraDistance = 2.8
            state.cameraYawDeg = 18
            state.cameraPitchDeg = 14
        }
        return state
    }

    static func descriptors(for kind: PoseModelKind) -> [JointDescriptor] {
        switch kind {
        case .head:
            return [
                JointDescriptor(id: "neck", displayName: "목", xRange: -40...45, yRange: -70...70, zRange: -35...35),
                JointDescriptor(id: "head", displayName: "두상", xRange: -30...35, yRange: -45...45, zRange: -25...25),
                JointDescriptor(id: "jaw", displayName: "턱", xRange: 0...35, yRange: -8...8, zRange: -5...5)
            ]
        case .fullBody:
            return [
                JointDescriptor(id: "pelvis", displayName: "골반(전체)", xRange: -60...60, yRange: -180...180, zRange: -45...45),
                JointDescriptor(id: "spine", displayName: "허리·척추", xRange: -45...55, yRange: -50...50, zRange: -35...35),
                JointDescriptor(id: "chest", displayName: "흉곽", xRange: -35...40, yRange: -45...45, zRange: -30...30),
                JointDescriptor(id: "neck", displayName: "목·머리", xRange: -45...45, yRange: -75...75, zRange: -35...35),
                JointDescriptor(id: "lShoulder", displayName: "왼 어깨", xRange: -160...70, yRange: -80...80, zRange: -160...35),
                JointDescriptor(id: "lElbow", displayName: "왼 팔꿈치", xRange: -145...5, yRange: -45...45, zRange: -10...10),
                JointDescriptor(id: "lWrist", displayName: "왼 손목", xRange: -70...70, yRange: -60...60, zRange: -40...40),
                JointDescriptor(id: "rShoulder", displayName: "오른 어깨", xRange: -160...70, yRange: -80...80, zRange: -35...160),
                JointDescriptor(id: "rElbow", displayName: "오른 팔꿈치", xRange: -145...5, yRange: -45...45, zRange: -10...10),
                JointDescriptor(id: "rWrist", displayName: "오른 손목", xRange: -70...70, yRange: -60...60, zRange: -40...40),
                JointDescriptor(id: "lHip", displayName: "왼 고관절", xRange: -125...45, yRange: -50...50, zRange: -70...25),
                JointDescriptor(id: "lKnee", displayName: "왼 무릎", xRange: 0...145, yRange: -10...10, zRange: -5...5),
                JointDescriptor(id: "lAnkle", displayName: "왼 발목", xRange: -45...50, yRange: -25...25, zRange: -25...25),
                JointDescriptor(id: "rHip", displayName: "오른 고관절", xRange: -125...45, yRange: -50...50, zRange: -25...70),
                JointDescriptor(id: "rKnee", displayName: "오른 무릎", xRange: 0...145, yRange: -10...10, zRange: -5...5),
                JointDescriptor(id: "rAnkle", displayName: "오른 발목", xRange: -45...50, yRange: -25...25, zRange: -25...25)
            ]
        case .hand:
            return [
                JointDescriptor(id: "wrist", displayName: "손목", xRange: -75...75, yRange: -90...90, zRange: -45...45),
                JointDescriptor(id: "thumb1", displayName: "엄지 뿌리", xRange: -45...65, yRange: -50...60, zRange: -45...45),
                JointDescriptor(id: "thumb2", displayName: "엄지 중간", xRange: -10...85, yRange: -10...10, zRange: -10...10),
                JointDescriptor(id: "thumb3", displayName: "엄지 끝", xRange: -10...85, yRange: 0...0, zRange: 0...0),
                JointDescriptor(id: "index1", displayName: "검지 첫마디", xRange: -20...90, yRange: -10...10, zRange: -25...25),
                JointDescriptor(id: "index2", displayName: "검지 중간", xRange: 0...105, yRange: 0...0, zRange: 0...0),
                JointDescriptor(id: "index3", displayName: "검지 끝", xRange: 0...85, yRange: 0...0, zRange: 0...0),
                JointDescriptor(id: "middle1", displayName: "중지 첫마디", xRange: -20...90, yRange: -10...10, zRange: -20...20),
                JointDescriptor(id: "middle2", displayName: "중지 중간", xRange: 0...105, yRange: 0...0, zRange: 0...0),
                JointDescriptor(id: "middle3", displayName: "중지 끝", xRange: 0...85, yRange: 0...0, zRange: 0...0),
                JointDescriptor(id: "ring1", displayName: "약지 첫마디", xRange: -20...90, yRange: -10...10, zRange: -20...20),
                JointDescriptor(id: "ring2", displayName: "약지 중간", xRange: 0...105, yRange: 0...0, zRange: 0...0),
                JointDescriptor(id: "ring3", displayName: "약지 끝", xRange: 0...85, yRange: 0...0, zRange: 0...0),
                JointDescriptor(id: "pinky1", displayName: "소지 첫마디", xRange: -20...90, yRange: -10...10, zRange: -25...25),
                JointDescriptor(id: "pinky2", displayName: "소지 중간", xRange: 0...105, yRange: 0...0, zRange: 0...0),
                JointDescriptor(id: "pinky3", displayName: "소지 끝", xRange: 0...85, yRange: 0...0, zRange: 0...0)
            ]
        }
    }
}

// MARK: - Embedded 3D Scene for Canvas Live Cards

enum Embedded3DScene: Codable, Equatable {
    case perspective(PerspectiveSceneState)
    case pose(Pose3DState)

    var badgeTitle: String {
        switch self {
        case .perspective: return "3D 투시"
        case .pose(let state): return "3D \(state.modelKind.rawValue)"
        }
    }
}
