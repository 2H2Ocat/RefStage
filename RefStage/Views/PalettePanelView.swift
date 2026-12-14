import SwiftUI
import UIKit

/// 색상 팔레트 추출, Procreate `.swatches` 드래그 내보내기, 색채 조화 & 명도/채도 분석기
struct PalettePanelView: View {
    @ObservedObject var storage: BoardStorageManager
    @ObservedObject var sketchController: SketchLayerController

    @State private var extractCount: Int = 8
    @State private var activeSection: PaletteSection = .palettes

    enum PaletteSection: String, CaseIterable, Identifiable {
        case palettes = "팔레트 · Procreate 내보내기"
        case harmony = "색채 조화 · 그림자 추천"
        var id: String { rawValue }
    }

    var body: some View {
        VStack(spacing: 10) {
            Picker("섹션", selection: $activeSection) {
                ForEach(PaletteSection.allCases) { sec in
                    Text(sec.rawValue).tag(sec)
                }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 10)
            .padding(.top, 6)

            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if activeSection == .palettes {
                        extractorCard
                        savedPalettesList
                    } else {
                        colorHarmonyAnalyzer
                    }
                }
                .padding(.horizontal, 10)
                .padding(.bottom, 20)
            }
        }
    }

    // MARK: - Extract Palette From Selected or All Canvas Images

    private var extractorCard: some View {
        let selectedCount = storage.selectedItemIDs.count
        let totalCount = storage.activeBoard?.items.count ?? 0

        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label("사진에서 팔레트 추출", systemImage: "eyedropper.halffull")
                    .font(.caption.bold())
                Spacer()
                Text(selectedCount > 0 ? "선택 \(selectedCount)장" : "전체 \(totalCount)장")
                    .font(.caption2)
                    .foregroundColor(.secondary)
            }

            HStack {
                Text("추출 색상 수: \(extractCount)색")
                    .font(.caption2)
                Spacer()
                Stepper("", value: $extractCount, in: 3...15)
                    .labelsHidden()
                    .scaleEffect(0.85)
            }

            HStack(spacing: 8) {
                Button {
                    extractFromBoard()
                } label: {
                    Label(selectedCount > 0 ? "선택 사진 추출" : "전체 보드 추출", systemImage: "wand.and.stars")
                        .font(.caption.bold())
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(totalCount == 0)

                Button {
                    storage.appendColorToFirstPalette(sketchController.brushColor)
                } label: {
                    Label("현재 색 추가", systemImage: "plus.circle")
                        .font(.caption.bold())
                }
                .buttonStyle(.bordered)
            }
        }
        .padding(10)
        .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
    }

    // MARK: - Saved Palettes with Procreate `.swatches` Drag Handle

    private var savedPalettesList: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let palettes = storage.activeBoard?.palettes, !palettes.isEmpty {
                Text("팔레트 카드를 꾹 길게 눌러 Procreate 팔레트 탭으로 드래그하세요")
                    .font(.caption2)
                    .foregroundColor(.secondary)

                ForEach(palettes) { palette in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(palette.name)
                                .font(.caption.bold())
                            Spacer()

                            // Native Drag Handle for Procreate `.swatches`
                            HStack(spacing: 4) {
                                Image(systemName: "arrow.up.forward.app.fill")
                                Text("Procreate 드래그")
                            }
                            .font(.caption2.bold())
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(Color.accentColor.opacity(0.22), in: Capsule())
                            .foregroundColor(.accentColor)
                            .overlay(ProcreateSwatchesDragHandle(palette: palette))

                            Button(role: .destructive) {
                                storage.deletePalette(id: palette.id)
                            } label: {
                                Image(systemName: "trash")
                                    .font(.caption)
                            }
                        }

                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 34), spacing: 6)], spacing: 6) {
                            ForEach(palette.colors) { swatch in
                                Button {
                                    sketchController.brushColor = swatch
                                    UIPasteboard.general.string = swatch.hexString
                                    storage.showStatus("\(swatch.hexString) 선택 & HEX 복사됨")
                                } label: {
                                    RoundedRectangle(cornerRadius: 6)
                                        .fill(swatch.color)
                                        .frame(height: 34)
                                        .overlay(
                                            RoundedRectangle(cornerRadius: 6)
                                                .stroke(
                                                    sketchController.brushColor.hexString == swatch.hexString ? Color.white : Color.black.opacity(0.2),
                                                    lineWidth: sketchController.brushColor.hexString == swatch.hexString ? 2 : 1
                                                )
                                        )
                                }
                            }
                        }
                    }
                    .padding(10)
                    .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
                }
            } else {
                Text("아직 저장된 팔레트가 없습니다. 위 버튼으로 사진에서 팔레트를 추출해 보세요.")
                    .font(.caption)
                    .foregroundColor(.secondary)
                    .padding(12)
            }
        }
    }

    // MARK: - Color Harmony & Light/Shadow Recommendation Analyzer

    private var colorHarmonyAnalyzer: some View {
        let base = sketchController.brushColor
        let hsb = base.hsb
        let harmony = PaletteExtractor.harmonies(for: base)

        return VStack(alignment: .leading, spacing: 12) {
            // Active Color Readout
            HStack(spacing: 12) {
                RoundedRectangle(cornerRadius: 10)
                    .fill(base.color)
                    .frame(width: 56, height: 56)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.white.opacity(0.4), lineWidth: 1.5))

                VStack(alignment: .leading, spacing: 3) {
                    HStack {
                        Text(base.hexString)
                            .font(.subheadline.monospaced().bold())
                        Button {
                            UIPasteboard.general.string = base.hexString
                            storage.showStatus("HEX \(base.hexString) 복사됨")
                        } label: {
                            Image(systemName: "doc.on.doc")
                                .font(.caption)
                        }
                    }
                    Text("명도(Value): \(base.luminancePercent)% · 채도: \(Int(hsb.saturation * 100))% · 색상: \(Int(hsb.hue * 360))°")
                        .font(.caption2)
                        .foregroundColor(.secondary)

                    // Grayscale Value Strip comparison
                    RoundedRectangle(cornerRadius: 4)
                        .fill(Color(white: Double(base.luminancePercent) / 100.0))
                        .frame(height: 12)
                        .overlay(Text("명도 체크").font(.system(size: 8)).foregroundColor(base.luminancePercent > 55 ? .black : .white))
                }
            }
            .padding(10)
            .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))

            harmonyRow(title: "따뜻한 빛 → 차가운 그림자 (야외·햇빛)", colors: harmony.warmLightShading)
            harmonyRow(title: "차가운 빛 → 따뜻한 그림자 (실내·달빛)", colors: harmony.coolLightShading)
            harmonyRow(title: "보색 (Complementary)", colors: harmony.complementary)
            harmonyRow(title: "유사색 (Analogous)", colors: harmony.analogous)
            harmonyRow(title: "삼원색 (Triadic)", colors: harmony.triadic)
            harmonyRow(title: "분할 보색 (Split Complementary)", colors: harmony.splitComplementary)
        }
    }

    private func harmonyRow(title: String, colors: [SwatchColor]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(title)
                    .font(.caption.bold())
                Spacer()
                Button("팔레트로 저장") {
                    storage.addPalette(ColorPalette(name: title, colors: colors))
                    storage.showStatus("조화 팔레트를 저장했습니다.")
                }
                .font(.caption2)
            }

            HStack(spacing: 6) {
                ForEach(colors) { swatch in
                    Button {
                        sketchController.brushColor = swatch
                        UIPasteboard.general.string = swatch.hexString
                        storage.showStatus("\(swatch.hexString) 선택됨")
                    } label: {
                        VStack(spacing: 2) {
                            RoundedRectangle(cornerRadius: 7)
                                .fill(swatch.color)
                                .frame(height: 36)
                            Text("\(swatch.luminancePercent)%")
                                .font(.system(size: 9).monospacedDigit())
                                .foregroundColor(.secondary)
                        }
                    }
                }
            }
        }
        .padding(10)
        .background(Color.secondary.opacity(0.09), in: RoundedRectangle(cornerRadius: 10))
    }

    private func extractFromBoard() {
        guard let board = storage.activeBoard else { return }
        let targets: [CanvasImageItem]
        if !storage.selectedItemIDs.isEmpty {
            targets = board.items.filter { storage.selectedItemIDs.contains($0.id) }
        } else {
            targets = board.items
        }
        let images = targets.compactMap { storage.loadThumbnail(for: $0, maxPixelSize: 512) }
        guard !images.isEmpty else { return }

        let colors = PaletteExtractor.extractPalette(from: images, colorCount: extractCount)
        let title = targets.count == 1 ? (targets[0].title.isEmpty ? "사진 팔레트" : targets[0].title) : "선택 \(targets.count)장 팔레트"
        storage.addPalette(ColorPalette(name: title, colors: colors))
        storage.showStatus("\(colors.count)색 팔레트를 추출했습니다.")
    }
}
