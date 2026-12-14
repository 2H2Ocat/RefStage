import SwiftUI

/// 선택된 캔버스 이미지의 관찰·편집 시트 (명도 체크/흑백/단계화, 좌우·상하 반전, 그리드, 비파괴 크롭, 잠금, 3D 재편집)
struct ImageInspectorSheet: View {
    @Binding var item: CanvasImageItem
    let onExtractPalette: () -> Void
    let onEditLinked3D: ((Embedded3DScene) -> Void)?
    let onDelete: () -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                if let linked = item.linked3DScene {
                    Section("연결된 3D 장면") {
                        Button {
                            dismiss()
                            onEditLinked3D?(linked)
                        } label: {
                            Label("3D 스튜디오에서 다시 편집 (\(linked.badgeTitle))", systemImage: "cube.transparent.fill")
                                .font(.headline)
                        }
                    }
                }

                Section("관찰 도구 (명도 & 반전)") {
                    Toggle("흑백 전환 (명도 체크)", isOn: $item.isGrayscale)
                    Picker("명도 단계화 (포스터라이즈)", selection: $item.posterizeLevels) {
                        Text("끄기").tag(0)
                        Text("3단계").tag(3)
                        Text("4단계").tag(4)
                        Text("5단계").tag(5)
                        Text("6단계").tag(6)
                    }
                    HStack {
                        Button {
                            item.isFlippedHorizontal.toggle()
                        } label: {
                            Label("좌우 반전", systemImage: "arrow.left.and.right.righttriangle.left.righttriangle.right")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(item.isFlippedHorizontal ? .accentColor : .secondary)

                        Button {
                            item.isFlippedVertical.toggle()
                        } label: {
                            Label("상하 반전", systemImage: "arrow.up.and.down.righttriangle.up.righttriangle.down")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(item.isFlippedVertical ? .accentColor : .secondary)
                    }
                }

                Section("그리드 오버레이") {
                    Picker("그리드 종류", selection: $item.gridMode) {
                        ForEach(ImageGridMode.allCases) { mode in
                            Text(mode.rawValue).tag(mode)
                        }
                    }
                    if item.gridMode == .square {
                        Stepper("분할 수: \(item.gridDivisions) × \(item.gridDivisions)", value: $item.gridDivisions, in: 2...12)
                    }
                }

                Section("비파괴 크롭 (부분 확대 참고)") {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text("좌측 시작: \(Int(item.cropRect.x * 100))%")
                            Spacer()
                            Slider(value: Binding(
                                get: { item.cropRect.x },
                                set: { newVal in
                                    let clamped = min(newVal, 0.85)
                                    item.cropRect.x = clamped
                                    if item.cropRect.x + item.cropRect.width > 1.0 {
                                        item.cropRect.width = max(0.15, 1.0 - clamped)
                                    }
                                }
                            ), in: 0...0.85)
                            .frame(width: 150)
                        }
                        HStack {
                            Text("상단 시작: \(Int(item.cropRect.y * 100))%")
                            Spacer()
                            Slider(value: Binding(
                                get: { item.cropRect.y },
                                set: { newVal in
                                    let clamped = min(newVal, 0.85)
                                    item.cropRect.y = clamped
                                    if item.cropRect.y + item.cropRect.height > 1.0 {
                                        item.cropRect.height = max(0.15, 1.0 - clamped)
                                    }
                                }
                            ), in: 0...0.85)
                            .frame(width: 150)
                        }
                        HStack {
                            Text("너비 범위: \(Int(item.cropRect.width * 100))%")
                            Spacer()
                            Slider(value: $item.cropRect.width, in: 0.15...max(0.15, 1.0 - item.cropRect.x))
                                .frame(width: 150)
                        }
                        HStack {
                            Text("높이 범위: \(Int(item.cropRect.height * 100))%")
                            Spacer()
                            Slider(value: $item.cropRect.height, in: 0.15...max(0.15, 1.0 - item.cropRect.y))
                                .frame(width: 150)
                        }
                        if !item.cropRect.isFull {
                            Button("크롭 초기화 (원본 복원)") {
                                item.cropRect = .full
                            }
                            .font(.caption)
                        }
                    }
                }

                Section("변형 & 잠금") {
                    HStack {
                        Text("크기: \(Int(item.width))pt")
                        Slider(value: Binding(
                            get: { item.width },
                            set: { newW in
                                let ratio = item.aspectRatio
                                item.width = newW
                                item.height = newW / max(ratio, 0.25)
                            }
                        ), in: 80...700)
                    }
                    HStack {
                        Text("회전: \(Int(item.rotationDegrees))°")
                        Slider(value: $item.rotationDegrees, in: -180...180, step: 1)
                    }
                    if abs(item.rotationDegrees) > 0.1 {
                        Button("회전 0°로 맞추기") { item.rotationDegrees = 0 }
                            .font(.caption)
                    }
                    Toggle("위치 잠금 (실수 이동 방지)", isOn: $item.isLocked)
                }

                Section {
                    Button {
                        dismiss()
                        onExtractPalette()
                    } label: {
                        Label("이 사진에서 색상 팔레트 추출", systemImage: "paintpalette.fill")
                    }

                    Button(role: .destructive) {
                        dismiss()
                        onDelete()
                    } label: {
                        Label("캔버스에서 삭제", systemImage: "trash")
                    }
                }
            }
            .navigationTitle("이미지 편집")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("완료") { dismiss() }
                }
            }
        }
    }
}
