import Foundation
import SwiftUI
import UIKit

// MARK: - Grid & Crop Models

enum ImageGridMode: String, Codable, CaseIterable, Identifiable {
    case none = "없음"
    case square = "모사 그리드"
    case thirds = "삼분법"
    case perspective = "대각선·투시"

    var id: String { rawValue }
}

struct NormalizedCropRect: Codable, Equatable {
    var x: Double = 0.0
    var y: Double = 0.0
    var width: Double = 1.0
    var height: Double = 1.0

    static let full = NormalizedCropRect(x: 0, y: 0, width: 1, height: 1)

    var isFull: Bool {
        abs(x) < 0.001 && abs(y) < 0.001 && abs(width - 1.0) < 0.001 && abs(height - 1.0) < 0.001
    }
}

// MARK: - Canvas Image Item

struct CanvasImageItem: Identifiable, Codable, Equatable {
    var id: UUID = UUID()
    var fileName: String
    var title: String = ""
    var x: Double
    var y: Double
    var width: Double
    var height: Double
    var rotationDegrees: Double = 0.0
    var isFlippedHorizontal: Bool = false
    var isFlippedVertical: Bool = false
    var isGrayscale: Bool = false
    var posterizeLevels: Int = 0 // 0 = off, 3~6 = value steps
    var gridMode: ImageGridMode = .none
    var gridDivisions: Int = 4
    var isLocked: Bool = false
    var cropRect: NormalizedCropRect = .full
    var zIndex: Double = 0
    /// 3D 투시 스테이지나 3D 포즈 스튜디오에서 생성해 캔버스에 올린 경우 원본 3D 상태 저장
    var linked3DScene: Embedded3DScene? = nil

    var aspectRatio: Double {
        guard height > 0 else { return 1.0 }
        return width / height
    }
}

// MARK: - Sticky Note

struct StickyNoteItem: Identifiable, Codable, Equatable {
    var id: UUID = UUID()
    var text: String = "메모를 입력하세요"
    var x: Double
    var y: Double
    var width: Double = 150
    var colorHex: String = "#FFE58F"
}

// MARK: - Color & Palette

struct SwatchColor: Identifiable, Codable, Equatable, Hashable {
    var id: UUID = UUID()
    var red: Double
    var green: Double
    var blue: Double

    init(id: UUID = UUID(), red: Double, green: Double, blue: Double) {
        self.id = id
        self.red = min(max(red, 0), 1)
        self.green = min(max(green, 0), 1)
        self.blue = min(max(blue, 0), 1)
    }

    init(uiColor: UIColor) {
        var r: CGFloat = 0
        var g: CGFloat = 0
        var b: CGFloat = 0
        var a: CGFloat = 1
        uiColor.getRed(&r, green: &g, blue: &b, alpha: &a)
        self.init(red: Double(r), green: Double(g), blue: Double(b))
    }

    init(hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var intVal: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&intVal)
        let r, g, b: Double
        if cleaned.count == 6 {
            r = Double((intVal >> 16) & 0xFF) / 255.0
            g = Double((intVal >> 8) & 0xFF) / 255.0
            b = Double(intVal & 0xFF) / 255.0
        } else {
            r = 0.5; g = 0.5; b = 0.5
        }
        self.init(red: r, green: g, blue: b)
    }

    var uiColor: UIColor {
        UIColor(red: CGFloat(red), green: CGFloat(green), blue: CGFloat(blue), alpha: 1.0)
    }

    var color: Color {
        Color(red: red, green: green, blue: blue)
    }

    var hexString: String {
        let r = Int(round(red * 255.0))
        let g = Int(round(green * 255.0))
        let b = Int(round(blue * 255.0))
        return String(format: "#%02X%02X%02X", r, g, b)
    }

    var hsb: (hue: Double, saturation: Double, brightness: Double) {
        var h: CGFloat = 0
        var s: CGFloat = 0
        var b: CGFloat = 0
        var a: CGFloat = 1
        uiColor.getHue(&h, saturation: &s, brightness: &b, alpha: &a)
        return (Double(h), Double(s), Double(b))
    }

    /// 인지 명도 (0...100%)
    var luminancePercent: Int {
        let lum = 0.2126 * red + 0.7152 * green + 0.0722 * blue
        return Int(round(lum * 100.0))
    }

    static func fromHSB(h: Double, s: Double, b: Double) -> SwatchColor {
        let wrappedH = ((h.truncatingRemainder(dividingBy: 1.0)) + 1.0).truncatingRemainder(dividingBy: 1.0)
        let ui = UIColor(
            hue: CGFloat(wrappedH),
            saturation: CGFloat(min(max(s, 0), 1)),
            brightness: CGFloat(min(max(b, 0), 1)),
            alpha: 1.0
        )
        return SwatchColor(uiColor: ui)
    }
}

struct ColorPalette: Identifiable, Codable, Equatable {
    var id: UUID = UUID()
    var name: String
    var colors: [SwatchColor]
    var createdAt: Date = Date()
}

// MARK: - Board Model

struct Board: Identifiable, Codable, Equatable {
    var id: UUID = UUID()
    var name: String
    var createdAt: Date = Date()
    var updatedAt: Date = Date()
    var items: [CanvasImageItem] = []
    var stickyNotes: [StickyNoteItem] = []
    var palettes: [ColorPalette] = []
    var sketchFileName: String? = nil
    var isGlobalGrayscale: Bool = false
    var isGlobalFlippedHorizontal: Bool = false
    var showAnnotations: Bool = true
    var viewportOffsetX: Double = 0
    var viewportOffsetY: Double = 0
    var viewportScale: Double = 1.0
}

// MARK: - Canvas Interaction Mode

enum WorkspaceToolMode: String, CaseIterable, Identifiable {
    case arrange = "배치"
    case brush = "브러시"
    case smudge = "흐림"
    case eraser = "지우개"
    case eyedropper = "스포이드"
    case ruler = "비율·각도"

    var id: String { rawValue }

    var systemImage: String {
        switch self {
        case .arrange: return "hand.draw"
        case .brush: return "paintbrush.pointed.fill"
        case .smudge: return "drop.halffull"
        case .eraser: return "eraser.fill"
        case .eyedropper: return "eyedropper"
        case .ruler: return "ruler"
        }
    }

    var isDrawingTool: Bool {
        switch self {
        case .brush, .smudge, .eraser:
            return true
        default:
            return false
        }
    }
}

enum AutoArrangeStyle: String, CaseIterable, Identifiable {
    case grid = "바둑판 정렬"
    case row = "가로 한 줄"
    case column = "세로 한 줄"

    var id: String { rawValue }
}

enum AuxiliaryToolTab: String, CaseIterable, Identifiable {
    case perspective3D = "3D 투시"
    case pose3D = "3D 포즈"
    case palette = "팔레트·조화"
    case onlineRef = "자료 추천"
    case croquis = "크로키"

    var id: String { rawValue }

    var systemImage: String {
        switch self {
        case .perspective3D: return "cube.transparent"
        case .pose3D: return "figure.stand"
        case .palette: return "paintpalette.fill"
        case .onlineRef: return "sparkles.rectangle.stack"
        case .croquis: return "timer"
        }
    }
}
