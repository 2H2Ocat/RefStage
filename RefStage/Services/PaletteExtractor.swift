import Foundation
import UIKit

enum PaletteExtractor {

    // MARK: - K-Means Color Extraction from 1 or Multiple Images

    static func extractPalette(from images: [UIImage], colorCount: Int = 8) -> [SwatchColor] {
        let k = max(2, min(15, colorCount))
        var samples: [(r: Double, g: Double, b: Double)] = []
        samples.reserveCapacity(images.count * 1024)

        for img in images {
            samples.append(contentsOf: samplePixels(from: img, side: 36))
        }
        guard !samples.isEmpty else { return [] }

        // Initialize centroids using evenly spaced deterministic sampling
        var centroids: [(r: Double, g: Double, b: Double)] = []
        let step = max(1, samples.count / k)
        for i in 0..<k {
            let idx = min(samples.count - 1, i * step)
            centroids.append(samples[idx])
        }

        // Run K-Means iterations
        for _ in 0..<10 {
            var sumR = Array(repeating: 0.0, count: k)
            var sumG = Array(repeating: 0.0, count: k)
            var sumB = Array(repeating: 0.0, count: k)
            var counts = Array(repeating: 0, count: k)

            for s in samples {
                var bestIdx = 0
                var bestDist = Double.greatestFiniteMagnitude
                for cIdx in 0..<k {
                    let dr = s.r - centroids[cIdx].r
                    let dg = s.g - centroids[cIdx].g
                    let db = s.b - centroids[cIdx].b
                    let d = dr * dr + dg * dg + db * db
                    if d < bestDist {
                        bestDist = d
                        bestIdx = cIdx
                    }
                }
                sumR[bestIdx] += s.r
                sumG[bestIdx] += s.g
                sumB[bestIdx] += s.b
                counts[bestIdx] += 1
            }

            for cIdx in 0..<k where counts[cIdx] > 0 {
                let n = Double(counts[cIdx])
                centroids[cIdx] = (sumR[cIdx] / n, sumG[cIdx] / n, sumB[cIdx] / n)
            }
        }

        // Deduplicate very close centroids and sort by hue & luminance
        var result: [SwatchColor] = []
        for c in centroids {
            let candidate = SwatchColor(red: c.r, green: c.g, blue: c.b)
            let tooClose = result.contains { existing in
                let dr = existing.red - candidate.red
                let dg = existing.green - candidate.green
                let db = existing.blue - candidate.blue
                return (dr * dr + dg * dg + db * db) < 0.004
            }
            if !tooClose {
                result.append(candidate)
            }
        }

        return result.sorted { a, b in
            let ha = a.hsb
            let hb = b.hsb
            if abs(ha.brightness - hb.brightness) > 0.12 {
                return ha.brightness > hb.brightness
            }
            return ha.hue < hb.hue
        }
    }

    private static func samplePixels(from image: UIImage, side: Int) -> [(r: Double, g: Double, b: Double)] {
        guard let cg = image.cgImage else { return [] }
        let width = side
        let height = side
        let bytesPerPixel = 4
        let bytesPerRow = bytesPerPixel * width
        var raw = [UInt8](repeating: 0, count: width * height * bytesPerPixel)

        guard let ctx = CGContext(
            data: &raw,
            width: width,
            height: height,
            bitsPerComponent: 8,
            bytesPerRow: bytesPerRow,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
        ) else { return [] }

        ctx.interpolationQuality = .medium
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: width, height: height))

        var out: [(r: Double, g: Double, b: Double)] = []
        out.reserveCapacity(width * height)
        for i in stride(from: 0, to: raw.count, by: 4) {
            let a = raw[i + 3]
            if a < 128 { continue }
            out.append((
                Double(raw[i]) / 255.0,
                Double(raw[i + 1]) / 255.0,
                Double(raw[i + 2]) / 255.0
            ))
        }
        return out
    }

    // MARK: - Procreate `.swatches` File Exporter

    private struct ProcreateSwatchEntry: Encodable {
        let alpha: Double
        let origin: Int
        let colorSpace: Int
        let brightness: Double
        let saturation: Double
        let hue: Double
    }

    private struct ProcreatePalettePayload: Encodable {
        let name: String
        let swatches: [ProcreateSwatchEntry?]
    }

    /// Procreate 팔레트 탭에 바로 드래그 앤 드롭 가능한 `.swatches` 파일 생성
    static func createProcreateSwatchesFile(for palette: ColorPalette) -> URL? {
        var entries: [ProcreateSwatchEntry?] = palette.colors.prefix(30).map { swatch in
            let hsb = swatch.hsb
            return ProcreateSwatchEntry(
                alpha: 1.0,
                origin: 2,
                colorSpace: 0,
                brightness: hsb.brightness,
                saturation: hsb.saturation,
                hue: hsb.hue
            )
        }
        while entries.count < 30 {
            entries.append(nil)
        }

        let payload = [ProcreatePalettePayload(name: palette.name, swatches: entries)]
        let encoder = JSONEncoder()
        guard let jsonData = try? encoder.encode(payload) else { return nil }

        let zipData = MiniZipWriter.createZip(entries: [
            MiniZipWriter.Entry(fileName: "Swatches.json", data: jsonData)
        ])

        let safeName = palette.name
            .components(separatedBy: CharacterSet.alphanumerics.union(.whitespaces).inverted)
            .joined()
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let fileName = (safeName.isEmpty ? "RefStagePalette" : safeName) + ".swatches"
        let tempURL = FileManager.default.temporaryDirectory.appendingPathComponent(fileName)
        do {
            try zipData.write(to: tempURL, options: [.atomic])
            return tempURL
        } catch {
            return nil
        }
    }

    /// 팔레트를 스와치 바 이미지(PNG)로 렌더링 (Procreate 캔버스에 임시 레이어로 드래그 용)
    static func renderPaletteStripImage(for palette: ColorPalette) -> UIImage {
        let colors = palette.colors.isEmpty ? [SwatchColor(hex: "#888888")] : palette.colors
        let cellW: CGFloat = 100
        let cellH: CGFloat = 140
        let size = CGSize(width: cellW * CGFloat(colors.count), height: cellH)
        let renderer = UIGraphicsImageRenderer(size: size)
        return renderer.image { ctx in
            for (i, swatch) in colors.enumerated() {
                swatch.uiColor.setFill()
                ctx.fill(CGRect(x: CGFloat(i) * cellW, y: 0, width: cellW, height: cellH))
            }
        }
    }

    // MARK: - Color Harmony & Shadow/Highlight Calculator

    struct ColorHarmonySet {
        let complementary: [SwatchColor]
        let analogous: [SwatchColor]
        let triadic: [SwatchColor]
        let splitComplementary: [SwatchColor]
        /// 따뜻한 광원 기준: 하이라이트(노랑/주황) + 본색 + 차가운 그림자(보라/파랑 쪽으로 색상 이동)
        let warmLightShading: [SwatchColor]
        /// 차가운 광원 기준: 하이라이트(시안/블루) + 본색 + 따뜻한 그림자(적갈색/자주 쪽으로 이동)
        let coolLightShading: [SwatchColor]
    }

    static func harmonies(for base: SwatchColor) -> ColorHarmonySet {
        let (h, s, b) = base.hsb

        let comp = [
            base,
            SwatchColor.fromHSB(h: h + 0.5, s: s, b: b)
        ]

        let analog = [
            SwatchColor.fromHSB(h: h - 0.083, s: s, b: b),
            base,
            SwatchColor.fromHSB(h: h + 0.083, s: s, b: b)
        ]

        let triad = [
            base,
            SwatchColor.fromHSB(h: h + 0.333, s: s, b: b),
            SwatchColor.fromHSB(h: h + 0.666, s: s, b: b)
        ]

        let split = [
            base,
            SwatchColor.fromHSB(h: h + 0.417, s: s, b: b),
            SwatchColor.fromHSB(h: h + 0.583, s: s, b: b)
        ]

        // Hue shifting toward warm highlight (yellow ~0.13) and cool shadow (indigo ~0.68)
        let warmHighlight = SwatchColor.fromHSB(
            h: shiftHue(h, toward: 0.13, amount: 0.25),
            s: max(0.08, s * 0.72),
            b: min(1.0, b + (1.0 - b) * 0.55)
        )
        let coolShadow1 = SwatchColor.fromHSB(
            h: shiftHue(h, toward: 0.66, amount: 0.22),
            s: min(1.0, s * 1.15 + 0.08),
            b: max(0.10, b * 0.65)
        )
        let coolShadow2 = SwatchColor.fromHSB(
            h: shiftHue(h, toward: 0.69, amount: 0.40),
            s: min(1.0, s * 1.25 + 0.12),
            b: max(0.06, b * 0.36)
        )

        // Cool light (sky/moon ~0.58) and warm shadow (~0.02)
        let coolHighlight = SwatchColor.fromHSB(
            h: shiftHue(h, toward: 0.57, amount: 0.25),
            s: max(0.08, s * 0.75),
            b: min(1.0, b + (1.0 - b) * 0.50)
        )
        let warmShadow1 = SwatchColor.fromHSB(
            h: shiftHue(h, toward: 0.02, amount: 0.22),
            s: min(1.0, s * 1.12 + 0.08),
            b: max(0.10, b * 0.65)
        )
        let warmShadow2 = SwatchColor.fromHSB(
            h: shiftHue(h, toward: 0.96, amount: 0.36),
            s: min(1.0, s * 1.22 + 0.10),
            b: max(0.06, b * 0.36)
        )

        return ColorHarmonySet(
            complementary: comp,
            analogous: analog,
            triadic: triad,
            splitComplementary: split,
            warmLightShading: [warmHighlight, base, coolShadow1, coolShadow2],
            coolLightShading: [coolHighlight, base, warmShadow1, warmShadow2]
        )
    }

    private static func shiftHue(_ h: Double, toward target: Double, amount: Double) -> Double {
        var diff = target - h
        if diff > 0.5 { diff -= 1.0 }
        if diff < -0.5 { diff += 1.0 }
        return h + diff * amount
    }
}
