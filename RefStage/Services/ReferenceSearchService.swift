import Foundation
import Network
import UIKit

struct OnlineReferenceItem: Identifiable, Hashable {
    let id: String
    let title: String
    let thumbnailURL: URL
    let fullImageURL: URL
    let sourceName: String
}

struct ReferenceThemePreset: Identifiable {
    let id: String
    let label: String
    let query: String
    let systemImage: String
}

@MainActor
final class ReferenceSearchService: ObservableObject {
    @Published var isOnline: Bool = true
    @Published var isLoading: Bool = false
    @Published var results: [OnlineReferenceItem] = []
    @Published var errorMessage: String?

    private let monitor = NWPathMonitor()
    private let monitorQueue = DispatchQueue(label: "com.refstage.networkmonitor")

    static let fantasyPresets: [ReferenceThemePreset] = [
        ReferenceThemePreset(id: "cliff", label: "절벽·협곡", query: "dramatic cliff canyon landscape", systemImage: "mountain.2.fill"),
        ReferenceThemePreset(id: "castle", label: "고딕 성·유적", query: "medieval castle ruins gothic architecture", systemImage: "building.columns.fill"),
        ReferenceThemePreset(id: "forest", label: "안개 숲", query: "misty ancient forest fog rays", systemImage: "tree.fill"),
        ReferenceThemePreset(id: "clouds", label: "극적인 구름", query: "dramatic storm clouds sunset sky", systemImage: "cloud.sun.fill"),
        ReferenceThemePreset(id: "waterfall", label: "폭포·계곡", query: "giant waterfall valley river rock", systemImage: "drop.fill"),
        ReferenceThemePreset(id: "glacier", label: "설산·빙하", query: "snow mountain peak glacier dramatic", systemImage: "snowflake"),
        ReferenceThemePreset(id: "desert", label: "사막·신전", query: "desert temple ruins sandstone", systemImage: "sun.dust.fill"),
        ReferenceThemePreset(id: "classical", label: "고전 풍경화", query: "romanticism landscape oil painting mountain", systemImage: "paintpalette")
    ]

    init() {
        monitor.pathUpdateHandler = { [weak self] path in
            Task { @MainActor in
                self?.isOnline = (path.status == .satisfied)
            }
        }
        monitor.start(queue: monitorQueue)
    }

    deinit {
        monitor.cancel()
    }

    /// 캔버스 대표 색상 기반 분위기 키워드 추천
    static func suggestedQuery(for swatch: SwatchColor) -> String {
        let (h, s, b) = swatch.hsb
        if s < 0.14 {
            return b > 0.65 ? "misty snow mountain fog landscape" : "dark basalt cliff storm monochrome"
        }
        switch h {
        case 0.0..<0.08, 0.92...1.0:
            return "sunset canyon red rock dramatic sky"
        case 0.08..<0.17:
            return "golden hour desert temple ruins sunlight"
        case 0.17..<0.44:
            return "ancient forest moss waterfall fantasy"
        case 0.44..<0.60:
            return "glacier lagoon turquoise waterfall cliff"
        case 0.60..<0.75:
            return "twilight mountain castle blue mist"
        default:
            return "purple twilight dramatic clouds fantasy landscape"
        }
    }

    func search(query: String) async {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        guard isOnline else {
            errorMessage = "오프라인 상태입니다. 인터넷에 연결되면 자료 추천을 사용할 수 있습니다."
            return
        }

        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        async let wikiItems = fetchWikimediaCommons(query: trimmed)
        async let metItems = fetchMetMuseum(query: trimmed)

        let combined = await (wikiItems + metItems)
        var seen = Set<String>()
        let unique = combined.filter { item in
            if seen.contains(item.thumbnailURL.absoluteString) { return false }
            seen.insert(item.thumbnailURL.absoluteString)
            return true
        }

        results = unique
        if unique.isEmpty {
            errorMessage = "검색 결과가 없습니다. 영어 키워드(예: castle, cliff, forest)로 시도해 보세요."
        }
    }

    func downloadImage(from url: URL) async -> UIImage? {
        var req = URLRequest(url: url)
        req.setValue("RefStageApp/1.0 (iPadOS Art Reference)", forHTTPHeaderField: "User-Agent")
        req.timeoutInterval = 20
        do {
            let (data, _) = try await URLSession.shared.data(for: req)
            return UIImage(data: data)
        } catch {
            return nil
        }
    }

    // MARK: - Wikimedia Commons Free Open API (No API Key Required)

    private func fetchWikimediaCommons(query: String) async -> [OnlineReferenceItem] {
        var comps = URLComponents(string: "https://commons.wikimedia.org/w/api.php")
        comps?.queryItems = [
            URLQueryItem(name: "action", value: "query"),
            URLQueryItem(name: "generator", value: "search"),
            URLQueryItem(name: "gsrsearch", value: "filetype:bitmap \(query)"),
            URLQueryItem(name: "gsrnamespace", value: "6"),
            URLQueryItem(name: "gsrlimit", value: "16"),
            URLQueryItem(name: "prop", value: "imageinfo"),
            URLQueryItem(name: "iiprop", value: "url"),
            URLQueryItem(name: "iiurlwidth", value: "720"),
            URLQueryItem(name: "format", value: "json")
        ]
        guard let url = comps?.url else { return [] }

        var req = URLRequest(url: url)
        req.setValue("RefStageApp/1.0 (iPadOS Art Reference)", forHTTPHeaderField: "User-Agent")
        req.timeoutInterval = 12

        do {
            let (data, _) = try await URLSession.shared.data(for: req)
            let decoded = try JSONDecoder().decode(WikiResponse.self, from: data)
            guard let pages = decoded.query?.pages else { return [] }

            var out: [OnlineReferenceItem] = []
            for (_, page) in pages {
                guard let info = page.imageinfo?.first,
                      let thumbStr = info.thumburl ?? info.url,
                      let fullStr = info.url,
                      let thumbURL = URL(string: thumbStr),
                      let fullURL = URL(string: fullStr) else { continue }
                let lower = fullStr.lowercased()
                if lower.hasSuffix(".svg") || lower.hasSuffix(".pdf") || lower.hasSuffix(".tif") {
                    continue
                }
                let cleanTitle = page.title
                    .replacingOccurrences(of: "File:", with: "")
                    .replacingOccurrences(of: "_", with: " ")
                out.append(OnlineReferenceItem(
                    id: "wiki_\(page.pageid)",
                    title: cleanTitle,
                    thumbnailURL: thumbURL,
                    fullImageURL: fullURL,
                    sourceName: "Wikimedia"
                ))
            }
            return out
        } catch {
            return []
        }
    }

    // MARK: - The Met Museum Open Access API (No API Key Required)

    private func fetchMetMuseum(query: String) async -> [OnlineReferenceItem] {
        var comps = URLComponents(string: "https://collectionapi.metmuseum.org/public/collection/v1/search")
        comps?.queryItems = [
            URLQueryItem(name: "hasImages", value: "true"),
            URLQueryItem(name: "q", value: query)
        ]
        guard let searchURL = comps?.url else { return [] }

        do {
            let (data, _) = try await URLSession.shared.data(from: searchURL)
            let searchRes = try JSONDecoder().decode(MetSearchResponse.self, from: data)
            let ids = Array((searchRes.objectIDs ?? []).prefix(6))
            guard !ids.isEmpty else { return [] }

            var items: [OnlineReferenceItem] = []
            for objID in ids {
                guard let objURL = URL(string: "https://collectionapi.metmuseum.org/public/collection/v1/objects/\(objID)") else { continue }
                if let (objData, _) = try? await URLSession.shared.data(from: objURL),
                   let obj = try? JSONDecoder().decode(MetObjectResponse.self, from: objData),
                   let small = obj.primaryImageSmall, !small.isEmpty,
                   let thumbURL = URL(string: small) {
                    let fullURL = URL(string: (obj.primaryImage?.isEmpty == false ? obj.primaryImage! : small)) ?? thumbURL
                    items.append(OnlineReferenceItem(
                        id: "met_\(objID)",
                        title: obj.title.isEmpty ? "Met Artwork #\(objID)" : obj.title,
                        thumbnailURL: thumbURL,
                        fullImageURL: fullURL,
                        sourceName: "The Met"
                    ))
                }
            }
            return items
        } catch {
            return []
        }
    }
}

// MARK: - Private JSON Response Decoders

private struct WikiResponse: Decodable {
    let query: WikiQuery?
}

private struct WikiQuery: Decodable {
    let pages: [String: WikiPage]?
}

private struct WikiPage: Decodable {
    let pageid: Int
    let title: String
    let imageinfo: [WikiImageInfo]?
}

private struct WikiImageInfo: Decodable {
    let url: String?
    let thumburl: String?
}

private struct MetSearchResponse: Decodable {
    let objectIDs: [Int]?
}

private struct MetObjectResponse: Decodable {
    let title: String
    let primaryImage: String?
    let primaryImageSmall: String?
}
