import SwiftUI

/// 인터넷 연결 시 배경 컨셉 아트·판타지 랜드스케이프 레퍼런스 추천 및 원탭 캔버스 추가
struct OnlineReferenceView: View {
    @ObservedObject var searchService: ReferenceSearchService
    @ObservedObject var storage: BoardStorageManager
    @ObservedObject var sketchController: SketchLayerController

    @State private var searchText: String = ""
    @State private var downloadingID: String?

    var body: some View {
        VStack(spacing: 10) {
            if !searchService.isOnline {
                VStack(spacing: 8) {
                    Image(systemName: "wifi.slash")
                        .font(.title2)
                        .foregroundColor(.orange)
                    Text("현재 오프라인 상태입니다")
                        .font(.subheadline.bold())
                    Text("인터넷에 연결되면 배경·판타지 레퍼런스 추천 기능을 사용할 수 있습니다.")
                        .font(.caption)
                        .multilineTextAlignment(.center)
                        .foregroundColor(.secondary)
                }
                .padding(24)
            } else {
                // Search Bar + Palette Mood Recommendation
                HStack(spacing: 6) {
                    TextField("영어 키워드 추천 (예: misty cliff, castle)", text: $searchText)
                        .textFieldStyle(.roundedBorder)
                        .font(.caption)
                        .submitLabel(.search)
                        .onSubmit {
                            Task { await searchService.search(query: searchText) }
                        }

                    Button {
                        Task { await searchService.search(query: searchText) }
                    } label: {
                        Image(systemName: "magnifyingglass")
                            .font(.caption.bold())
                    }
                    .buttonStyle(.borderedProminent)
                }
                .padding(.horizontal, 10)
                .padding(.top, 6)

                // Mood Recommendation Based on Current Brush/Eyedropper Color
                HStack(spacing: 6) {
                    Button {
                        let moodQuery = ReferenceSearchService.suggestedQuery(for: sketchController.brushColor)
                        searchText = moodQuery
                        Task { await searchService.search(query: moodQuery) }
                    } label: {
                        HStack(spacing: 6) {
                            Circle()
                                .fill(sketchController.brushColor.color)
                                .frame(width: 14, height: 14)
                                .overlay(Circle().stroke(Color.white, lineWidth: 1))
                            Text("현재 색감 분위기 자료 추천")
                                .font(.caption2.bold())
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }
                .padding(.horizontal, 10)

                // Fantasy & Landscape Theme Presets
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(ReferenceSearchService.fantasyPresets) { preset in
                            Button {
                                searchText = preset.query
                                Task { await searchService.search(query: preset.query) }
                            } label: {
                                Label(preset.label, systemImage: preset.systemImage)
                                    .font(.caption2.bold())
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 6)
                                    .background(Color.secondary.opacity(0.18), in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal, 10)
                }

                // Results Grid
                if searchService.isLoading {
                    Spacer()
                    ProgressView("레퍼런스 찾는 중...")
                        .font(.caption)
                    Spacer()
                } else if let err = searchService.errorMessage, searchService.results.isEmpty {
                    Spacer()
                    Text(err)
                        .font(.caption)
                        .foregroundColor(.secondary)
                        .multilineTextAlignment(.center)
                        .padding()
                    Spacer()
                } else if searchService.results.isEmpty {
                    Spacer()
                    VStack(spacing: 6) {
                        Image(systemName: "sparkles.rectangle.stack")
                            .font(.title2)
                            .foregroundColor(.secondary)
                        Text("위 테마 칩을 누르거나 키워드를 검색하면\nWikimedia · The Met 공개 레퍼런스를 불러옵니다")
                            .font(.caption)
                            .multilineTextAlignment(.center)
                            .foregroundColor(.secondary)
                    }
                    .padding()
                    Spacer()
                } else {
                    ScrollView {
                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                            ForEach(searchService.results) { item in
                                referenceResultTile(item)
                            }
                        }
                        .padding(.horizontal, 10)
                        .padding(.bottom, 18)
                    }
                }
            }
        }
    }

    private func referenceResultTile(_ item: OnlineReferenceItem) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack(alignment: .topTrailing) {
                AsyncImage(url: item.thumbnailURL) { phase in
                    switch phase {
                    case .success(let image):
                        image
                            .resizable()
                            .scaledToFill()
                    case .failure:
                        Color.gray.opacity(0.2)
                            .overlay(Image(systemName: "photo").foregroundColor(.secondary))
                    default:
                        Color.gray.opacity(0.15)
                            .overlay(ProgressView().scaleEffect(0.7))
                    }
                }
                .frame(height: 115)
                .frame(maxWidth: .infinity)
                .clipped()
                .cornerRadius(8)

                if downloadingID == item.id {
                    ProgressView()
                        .padding(6)
                        .background(.ultraThinMaterial, in: Circle())
                        .padding(6)
                } else {
                    Image(systemName: "plus.circle.fill")
                        .font(.title3)
                        .foregroundColor(.white)
                        .shadow(radius: 3)
                        .padding(6)
                }
            }

            Text(item.title)
                .font(.system(size: 10))
                .lineLimit(1)
            Text(item.sourceName)
                .font(.system(size: 9))
                .foregroundColor(.secondary)
        }
        .padding(6)
        .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
        .onTapGesture {
            guard downloadingID == nil else { return }
            downloadingID = item.id
            Task {
                defer { downloadingID = nil }
                if let img = await searchService.downloadImage(from: item.thumbnailURL) {
                    storage.addImage(img, title: item.title)
                    storage.showStatus("추천 자료를 캔버스에 추가했습니다.")
                } else {
                    storage.showStatus("이미지 다운로드에 실패했습니다.")
                }
            }
        }
    }
}
