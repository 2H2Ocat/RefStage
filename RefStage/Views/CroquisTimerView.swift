import SwiftUI
import Combine

/// 보드에 올린 사진(폴더 일괄 사진 포함)을 일정 시간마다 자동 전환하는 크로키 타이머
struct CroquisTimerView: View {
    @ObservedObject var storage: BoardStorageManager

    @State private var durationSeconds: Int = 60
    @State private var remainingSeconds: Int = 60
    @State private var isRunning: Bool = false
    @State private var currentIndex: Int = 0
    @State private var shuffledOrder: [UUID] = []
    @State private var practiceGrayscale: Bool = false
    @State private var practiceFlip: Bool = false

    private let ticker = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    private var activeItems: [CanvasImageItem] {
        guard let board = storage.activeBoard else { return [] }
        if shuffledOrder.isEmpty {
            return board.items
        }
        let map = Dictionary(uniqueKeysWithValues: board.items.map { ($0.id, $0) })
        let ordered = shuffledOrder.compactMap { map[$0] }
        return ordered.isEmpty ? board.items : ordered
    }

    private var currentItem: CanvasImageItem? {
        let list = activeItems
        guard !list.isEmpty else { return nil }
        return list[currentIndex % list.count]
    }

    var body: some View {
        VStack(spacing: 10) {
            if activeItems.isEmpty {
                Spacer()
                Text("보드에 먼저 사진을 추가해 주세요.\n폴더에서 여러 장을 불러오면 크로키 연습에 딱 좋습니다!")
                    .font(.caption)
                    .multilineTextAlignment(.center)
                    .foregroundColor(.secondary)
                    .padding()
                Spacer()
            } else {
                // Duration Presets
                HStack(spacing: 5) {
                    ForEach([30, 60, 120, 180, 300], id: \.self) { sec in
                        Button(sec < 60 ? "\(sec)초" : "\(sec / 60)분") {
                            durationSeconds = sec
                            remainingSeconds = sec
                        }
                        .font(.caption2.bold())
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 5)
                        .background(
                            durationSeconds == sec ? Color.accentColor : Color.secondary.opacity(0.2),
                            in: RoundedRectangle(cornerRadius: 7)
                        )
                        .foregroundColor(durationSeconds == sec ? .white : .primary)
                    }
                }
                .padding(.horizontal, 10)
                .padding(.top, 6)

                // Progress Bar & Time Readout
                VStack(spacing: 4) {
                    HStack {
                        Text("\(currentIndex + 1) / \(activeItems.count)")
                            .font(.caption2.monospacedDigit())
                            .foregroundColor(.secondary)
                        Spacer()
                        Text(formatTime(remainingSeconds))
                            .font(.title3.monospacedDigit().bold())
                            .foregroundColor(remainingSeconds <= 5 ? .red : .primary)
                    }
                    ProgressView(value: Double(remainingSeconds), total: Double(max(1, durationSeconds)))
                        .tint(remainingSeconds <= 5 ? .red : .accentColor)
                }
                .padding(.horizontal, 12)

                // Current Reference Preview
                if let item = currentItem,
                   let img = storage.renderedImage(for: item, globalGrayscale: practiceGrayscale) {
                    Image(uiImage: img)
                        .resizable()
                        .scaledToFit()
                        .scaleEffect(x: practiceFlip ? -1 : 1, y: 1)
                        .frame(maxHeight: 280)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .padding(.horizontal, 10)
                }

                // Controls
                HStack(spacing: 10) {
                    Button {
                        moveRelative(-1)
                    } label: {
                        Image(systemName: "backward.fill")
                            .frame(width: 40, height: 34)
                    }
                    .buttonStyle(.bordered)

                    Button {
                        isRunning.toggle()
                    } label: {
                        Label(isRunning ? "일시정지" : "시작", systemImage: isRunning ? "pause.fill" : "play.fill")
                            .font(.subheadline.bold())
                            .frame(maxWidth: .infinity, minHeight: 34)
                    }
                    .buttonStyle(.borderedProminent)

                    Button {
                        moveRelative(1)
                    } label: {
                        Image(systemName: "forward.fill")
                            .frame(width: 40, height: 34)
                    }
                    .buttonStyle(.bordered)
                }
                .padding(.horizontal, 10)

                // Practice Options
                HStack(spacing: 8) {
                    Button {
                        shuffledOrder = (storage.activeBoard?.items.map(\.id) ?? []).shuffled()
                        currentIndex = 0
                        remainingSeconds = durationSeconds
                    } label: {
                        Label("셔플", systemImage: "shuffle")
                            .font(.caption2.bold())
                    }
                    .buttonStyle(.bordered)

                    Toggle("흑백", isOn: $practiceGrayscale)
                        .toggleStyle(.button)
                        .font(.caption2.bold())

                    Toggle("좌우반전", isOn: $practiceFlip)
                        .toggleStyle(.button)
                        .font(.caption2.bold())
                }
                .padding(.bottom, 12)
            }
        }
        .onReceive(ticker) { _ in
            guard isRunning, !activeItems.isEmpty else { return }
            if remainingSeconds > 1 {
                remainingSeconds -= 1
            } else {
                moveRelative(1)
            }
        }
    }

    private func moveRelative(_ delta: Int) {
        let count = activeItems.count
        guard count > 0 else { return }
        currentIndex = (currentIndex + delta + count) % count
        remainingSeconds = durationSeconds
    }

    private func formatTime(_ sec: Int) -> String {
        String(format: "%02d:%02d", sec / 60, sec % 60)
    }
}
