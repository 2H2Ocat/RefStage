import SwiftUI
import PhotosUI
import UIKit

struct MainWorkspaceView: View {
    @StateObject private var storage = BoardStorageManager()
    @StateObject private var sketchController = SketchLayerController()
    @StateObject private var referenceSearch = ReferenceSearchService()

    @State private var toolMode: WorkspaceToolMode = .arrange
    @State private var multiSelectMode: Bool = false
    @State private var focusedItemID: UUID?
    @State private var isDockCollapsed: Bool = false

    // Pickers & Alerts
    @State private var showFolderPicker: Bool = false
    @State private var showImageFilesPicker: Bool = false
    @State private var showPhotosPicker: Bool = false
    @State private var selectedPhotoItems: [PhotosPickerItem] = []
    @State private var showNewBoardAlert: Bool = false
    @State private var newBoardName: String = ""

    // Inspector & Auxiliary Studio Sheet
    @State private var inspectingItemID: UUID?
    @State private var showAuxiliarySheet: Bool = false
    @State private var activeAuxTab: AuxiliaryToolTab = .perspective3D

    // Persistent 3D Studio States (Also synced when re-editing a 3D card on canvas!)
    @State private var perspectiveState: PerspectiveSceneState = .fantasyCastlePreset()
    @State private var poseState: Pose3DState = .defaultState(for: .fullBody)
    @State private var editing3DCanvasItemID: UUID? = nil

    var body: some View {
        ZStack {
            // 1. Infinite Reference & Sketch Canvas
            InfiniteCanvasView(
                storage: storage,
                sketchController: sketchController,
                toolMode: $toolMode,
                multiSelectMode: $multiSelectMode,
                focusedItemID: $focusedItemID,
                onInspectItem: { item in
                    inspectingItemID = item.id
                },
                onEditLinked3D: { item, scene in
                    editing3DCanvasItemID = item.id
                    switch scene {
                    case .perspective(let pState):
                        perspectiveState = pState
                        activeAuxTab = .perspective3D
                    case .pose(let pose):
                        poseState = pose
                        activeAuxTab = .pose3D
                    }
                    showAuxiliarySheet = true
                }
            )
            .ignoresSafeArea(.keyboard)

            // 2. Slim Split-View HUD (Top Bar + Toast + Bottom Floating Dock)
            VStack(spacing: 0) {
                topMinimalBar

                if let msg = storage.lastStatusMessage {
                    Text(msg)
                        .font(.caption2.bold())
                        .padding(.horizontal, 12)
                        .padding(.vertical, 5)
                        .background(.ultraThinMaterial, in: Capsule())
                        .padding(.top, 6)
                        .transition(.opacity)
                }

                Spacer()

                // Context Bar for Drawing / Eyedropper / Multi-Select
                if toolMode.isDrawingTool {
                    drawingContextBar
                        .padding(.horizontal, 8)
                        .padding(.bottom, 6)
                } else if toolMode == .eyedropper {
                    eyedropperContextBar
                        .padding(.horizontal, 8)
                        .padding(.bottom, 6)
                } else if multiSelectMode && !storage.selectedItemIDs.isEmpty {
                    multiSelectContextBar
                        .padding(.horizontal, 8)
                        .padding(.bottom, 6)
                }

                bottomFloatingDock
            }
        }
        .preferredColorScheme(.dark)
        // Photos Library Picker
        .photosPicker(isPresented: $showPhotosPicker, selection: $selectedPhotoItems, maxSelectionCount: 30, matching: .images)
        .onChange(of: selectedPhotoItems) { newItems in
            guard !newItems.isEmpty else { return }
            Task {
                var loaded: [(UIImage, String)] = []
                for (i, item) in newItems.enumerated() {
                    if let data = try? await item.loadTransferable(type: Data.self),
                       let img = UIImage(data: data) {
                        loaded.append((img, "사진 \(i + 1)"))
                    }
                }
                if !loaded.isEmpty {
                    storage.addBatchImages(loaded)
                    storage.showStatus("사진 보관함에서 \(loaded.count)장을 불러왔습니다.")
                }
                selectedPhotoItems.removeAll()
            }
        }
        // Folder Picker (Batch Import)
        .sheet(isPresented: $showFolderPicker) {
            FolderPickerView { url in
                storage.importFolder(at: url)
            }
        }
        // Individual Image Files Picker
        .sheet(isPresented: $showImageFilesPicker) {
            ImageFilesPickerView { urls in
                storage.importImageFiles(urls: urls)
            }
        }
        // Selected Image Inspector Sheet
        .sheet(isPresented: Binding(
            get: { inspectingItemID != nil },
            set: { if !$0 { inspectingItemID = nil } }
        )) {
            if let id = inspectingItemID,
               let itemBinding = bindingForCanvasItem(id: id) {
                ImageInspectorSheet(
                    item: itemBinding,
                    onExtractPalette: {
                        if let item = storage.activeBoard?.items.first(where: { $0.id == id }),
                           let img = storage.loadThumbnail(for: item, maxPixelSize: 512) {
                            let colors = PaletteExtractor.extractPalette(from: [img], colorCount: 8)
                            storage.addPalette(ColorPalette(name: item.title.isEmpty ? "사진 팔레트" : item.title, colors: colors))
                            activeAuxTab = .palette
                            showAuxiliarySheet = true
                        }
                    },
                    onEditLinked3D: { linked in
                        editing3DCanvasItemID = id
                        switch linked {
                        case .perspective(let p):
                            perspectiveState = p
                            activeAuxTab = .perspective3D
                        case .pose(let pose):
                            poseState = pose
                            activeAuxTab = .pose3D
                        }
                        showAuxiliarySheet = true
                    },
                    onDelete: {
                        storage.selectedItemIDs = [id]
                        storage.deleteSelectedItems()
                    }
                )
                .presentationDetents([.medium, .large])
            }
        }
        // Auxiliary Tools Window / Drawer (3D Perspective, 3D Pose, Palette, Online Refs, Croquis)
        .sheet(isPresented: $showAuxiliarySheet, onDismiss: {
            editing3DCanvasItemID = nil
        }) {
            auxiliaryStudioDrawer
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
        // New Board Name Dialog
        .alert("새 레퍼런스 보드", isPresented: $showNewBoardAlert) {
            TextField("보드 이름 (예: 판타지 성채 배경)", text: $newBoardName)
            Button("생성") {
                let title = newBoardName.trimmingCharacters(in: .whitespacesAndNewlines)
                storage.createBoard(name: title.isEmpty ? "보드 \(storage.boards.count + 1)" : title)
                newBoardName = ""
            }
            Button("취소", role: .cancel) { newBoardName = "" }
        }
    }

    // MARK: - Top Minimal Bar (Optimized for 1/3 Split View)

    private var topMinimalBar: some View {
        HStack(spacing: 6) {
            // Board Switcher Menu
            Menu {
                ForEach(storage.boards) { board in
                    Button {
                        storage.activeBoardID = board.id
                        storage.selectedItemIDs.removeAll()
                    } label: {
                        if board.id == storage.activeBoardID {
                            Label(board.name, systemImage: "checkmark")
                        } else {
                            Text(board.name)
                        }
                    }
                }
                Divider()
                Button {
                    showNewBoardAlert = true
                } label: {
                    Label("새 보드 만들기", systemImage: "plus")
                }
                if let active = storage.activeBoard, storage.boards.count > 1 {
                    Button(role: .destructive) {
                        storage.deleteBoard(id: active.id)
                    } label: {
                        Label("현재 보드 삭제", systemImage: "trash")
                    }
                }
            } label: {
                HStack(spacing: 4) {
                    Image(systemName: "rectangle.stack.fill")
                        .font(.caption)
                    Text(storage.activeBoard?.name ?? "RefStage")
                        .font(.caption.bold())
                        .lineLimit(1)
                    Image(systemName: "chevron.down")
                        .font(.system(size: 9))
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(.ultraThinMaterial, in: Capsule())
            }

            Spacer()

            // Quick Global Value Check (Grayscale Toggle)
            if let board = storage.activeBoard {
                Button {
                    var updated = board
                    updated.isGlobalGrayscale.toggle()
                    storage.activeBoard = updated
                } label: {
                    Image(systemName: "circle.lefthalf.filled")
                        .font(.caption.bold())
                        .foregroundColor(board.isGlobalGrayscale ? .yellow : .primary)
                        .padding(7)
                        .background(.ultraThinMaterial, in: Circle())
                }
                .accessibilityLabel("전체 명도 흑백 체크")
            }

            // Add Content Menu (Folder Batch / Photos / Files / Note)
            Menu {
                Button {
                    showFolderPicker = true
                } label: {
                    Label("폴더 통째로 불러오기", systemImage: "folder.badge.plus")
                }
                Button {
                    showPhotosPicker = true
                } label: {
                    Label("사진 보관함에서 추가", systemImage: "photo.on.rectangle")
                }
                Button {
                    showImageFilesPicker = true
                } label: {
                    Label("파일 앱에서 사진 선택", systemImage: "doc.badge.plus")
                }
                Divider()
                Button {
                    storage.addStickyNote()
                } label: {
                    Label("스티키 메모 추가", systemImage: "note.text.badge.plus")
                }
            } label: {
                Image(systemName: "plus")
                    .font(.caption.bold())
                    .foregroundColor(.white)
                    .padding(7)
                    .background(Color.accentColor, in: Circle())
            }

            // Board Arrange & View Options Menu
            Menu {
                Section("자동 정렬") {
                    ForEach(AutoArrangeStyle.allCases) { style in
                        Button(style.rawValue) {
                            storage.autoArrange(style: style)
                        }
                    }
                }
                Section("선택 & 보기") {
                    Button {
                        multiSelectMode.toggle()
                    } label: {
                        Label(multiSelectMode ? "다중 선택 끄기" : "다중 선택 (여러 사진 팔레트)", systemImage: multiSelectMode ? "checkmark.circle.fill" : "checkmark.circle")
                    }
                    if let board = storage.activeBoard {
                        Button {
                            var updated = board
                            updated.isGlobalFlippedHorizontal.toggle()
                            storage.activeBoard = updated
                        } label: {
                            Label("전체 보드 좌우 반전", systemImage: "arrow.left.and.right.righttriangle.left.righttriangle.right")
                        }
                        Button {
                            var updated = board
                            updated.showAnnotations.toggle()
                            storage.activeBoard = updated
                        } label: {
                            Label(board.showAnnotations ? "스케치·메모 숨기기" : "스케치·메모 보이기", systemImage: board.showAnnotations ? "eye.slash" : "eye")
                        }
                    }
                }
            } label: {
                Image(systemName: "ellipsis.circle")
                    .font(.caption.bold())
                    .padding(7)
                    .background(.ultraThinMaterial, in: Circle())
            }
        }
        .padding(.horizontal, 10)
        .padding(.top, 6)
    }

    // MARK: - Context Bars (Drawing / Eyedropper / Multi-select)

    private var drawingContextBar: some View {
        VStack(spacing: 6) {
            HStack(spacing: 8) {
                ColorPicker("", selection: Binding(
                    get: { sketchController.brushColor.color },
                    set: { newCol in
                        sketchController.brushColor = SwatchColor(uiColor: UIColor(newCol))
                    }
                ))
                .labelsHidden()
                .frame(width: 28, height: 28)

                Text(toolMode == .smudge ? "흐림 강도" : "크기")
                    .font(.caption2)
                    .foregroundColor(.secondary)

                Slider(value: $sketchController.brushSize, in: 4...64)
                    .frame(maxWidth: 110)

                if toolMode == .smudge {
                    Slider(value: $sketchController.smudgeStrength, in: 0.2...1.0)
                        .frame(maxWidth: 75)
                } else if toolMode == .brush {
                    Slider(value: $sketchController.brushOpacity, in: 0.15...1.0)
                        .frame(maxWidth: 75)
                }

                Spacer()

                Button {
                    sketchController.undo()
                    saveActiveSketch()
                } label: {
                    Image(systemName: "arrow.uturn.backward")
                        .font(.caption)
                }
                .disabled(!sketchController.canUndo)

                Button {
                    sketchController.redo()
                    saveActiveSketch()
                } label: {
                    Image(systemName: "arrow.uturn.forward")
                        .font(.caption)
                }
                .disabled(!sketchController.canRedo)

                Button(role: .destructive) {
                    sketchController.clearAll()
                    saveActiveSketch()
                } label: {
                    Image(systemName: "trash")
                        .font(.caption)
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
    }

    private var eyedropperContextBar: some View {
        let c = sketchController.brushColor
        return HStack(spacing: 8) {
            Circle()
                .fill(c.color)
                .frame(width: 24, height: 24)
                .overlay(Circle().stroke(Color.white, lineWidth: 1.5))

            VStack(alignment: .leading, spacing: 1) {
                Text(c.hexString)
                    .font(.caption2.monospaced().bold())
                Text("명도 \(c.luminancePercent)%")
                    .font(.system(size: 9))
                    .foregroundColor(.secondary)
            }

            Spacer()

            Button("HEX 복사") {
                UIPasteboard.general.string = c.hexString
                storage.showStatus("\(c.hexString) 복사됨")
            }
            .font(.caption2.bold())
            .buttonStyle(.bordered)

            Button("팔레트 저장") {
                storage.appendColorToFirstPalette(c)
            }
            .font(.caption2.bold())
            .buttonStyle(.bordered)

            Button("바로 칠하기") {
                toolMode = .brush
            }
            .font(.caption2.bold())
            .buttonStyle(.borderedProminent)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
    }

    private var multiSelectContextBar: some View {
        HStack(spacing: 8) {
            Text("\(storage.selectedItemIDs.count)장 선택됨")
                .font(.caption.bold())
            Spacer()
            Button {
                extractPaletteFromSelection()
            } label: {
                Label("선택 팔레트 추출", systemImage: "paintpalette.fill")
                    .font(.caption2.bold())
            }
            .buttonStyle(.borderedProminent)

            Button("완료") {
                multiSelectMode = false
            }
            .font(.caption2)
            .buttonStyle(.bordered)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
    }

    // MARK: - Bottom Floating Dock (Collapsible for Maximum Reference Area)

    private var bottomFloatingDock: some View {
        VStack(spacing: 6) {
            if isDockCollapsed {
                HStack {
                    Spacer()
                    Button {
                        withAnimation(.spring(response: 0.25)) {
                            isDockCollapsed = false
                        }
                    } label: {
                        Label("도구 열기", systemImage: "chevron.up.circle.fill")
                            .font(.caption2.bold())
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(.ultraThinMaterial, in: Capsule())
                    }
                    .padding(.trailing, 10)
                }
            } else {
                VStack(spacing: 6) {
                    // Row 1: Canvas Tools (Arrange, Brush, Smudge, Eraser, Eyedropper, Ruler)
                    HStack(spacing: 4) {
                        ForEach(WorkspaceToolMode.allCases) { mode in
                            Button {
                                toolMode = mode
                            } label: {
                                VStack(spacing: 2) {
                                    Image(systemName: mode.systemImage)
                                        .font(.system(size: 13))
                                    Text(mode.rawValue)
                                        .font(.system(size: 9, weight: .semibold))
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 5)
                                .background(
                                    toolMode == mode ? Color.accentColor : Color.clear,
                                    in: RoundedRectangle(cornerRadius: 8)
                                )
                                .foregroundColor(toolMode == mode ? .white : .primary)
                            }
                        }

                        Button {
                            withAnimation(.spring(response: 0.25)) {
                                isDockCollapsed = true
                            }
                        } label: {
                            Image(systemName: "chevron.down")
                                .font(.caption2)
                                .padding(6)
                                .foregroundColor(.secondary)
                        }
                    }

                    Divider().opacity(0.4)

                    // Row 2: Auxiliary Studio Windows (3D Perspective, 3D Pose, Palette, Online Ref, Croquis)
                    HStack(spacing: 4) {
                        ForEach(AuxiliaryToolTab.allCases) { tab in
                            Button {
                                editing3DCanvasItemID = nil
                                activeAuxTab = tab
                                showAuxiliarySheet = true
                            } label: {
                                VStack(spacing: 2) {
                                    Image(systemName: tab.systemImage)
                                        .font(.system(size: 12))
                                    Text(tab.rawValue)
                                        .font(.system(size: 9, weight: .medium))
                                        .lineLimit(1)
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 4)
                                .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 8))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(8)
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16))
                .overlay(
                    RoundedRectangle(cornerRadius: 16)
                        .stroke(Color.white.opacity(0.12), lineWidth: 1)
                )
                .padding(.horizontal, 8)
            }
        }
        .padding(.bottom, 8)
    }

    // MARK: - Auxiliary Studio Sheet (Other Window / Drawer)

    private var auxiliaryStudioDrawer: some View {
        VStack(spacing: 0) {
            // Drawer Header + Tab Bar
            HStack(spacing: 6) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(AuxiliaryToolTab.allCases) { tab in
                            Button {
                                activeAuxTab = tab
                            } label: {
                                Label(tab.rawValue, systemImage: tab.systemImage)
                                    .font(.caption2.bold())
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 6)
                                    .background(
                                        activeAuxTab == tab ? Color.accentColor : Color.secondary.opacity(0.18),
                                        in: Capsule()
                                    )
                                    .foregroundColor(activeAuxTab == tab ? .white : .primary)
                            }
                        }
                    }
                }

                Button {
                    showAuxiliarySheet = false
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.title3)
                        .foregroundColor(.secondary)
                }
            }
            .padding(.horizontal, 10)
            .padding(.top, 12)
            .padding(.bottom, 6)

            Divider()

            // Active Auxiliary View
            Group {
                switch activeAuxTab {
                case .perspective3D:
                    PerspectiveStageView(
                        sceneState: $perspectiveState,
                        editingCanvasItemID: editing3DCanvasItemID,
                        onSendToCanvas: { snapshot, state in
                            if let editID = editing3DCanvasItemID {
                                storage.update3DSnapshot(itemID: editID, newImage: snapshot, scene: .perspective(state))
                            } else {
                                storage.addImage(snapshot, title: "3D 투시 구도 (\(Int(state.focalLengthMM))mm)", linked3D: .perspective(state))
                                storage.showStatus("3D 투시 장면을 캔버스에 올렸습니다. 위에서 스케치도 가능합니다!")
                            }
                            showAuxiliarySheet = false
                        }
                    )

                case .pose3D:
                    Pose3DStudioView(
                        poseState: $poseState,
                        editingCanvasItemID: editing3DCanvasItemID,
                        onSendToCanvas: { snapshot, state in
                            if let editID = editing3DCanvasItemID {
                                storage.update3DSnapshot(itemID: editID, newImage: snapshot, scene: .pose(state))
                            } else {
                                storage.addImage(snapshot, title: "3D \(state.modelKind.rawValue) 포즈", linked3D: .pose(state))
                                storage.showStatus("3D \(state.modelKind.rawValue) 장면을 캔버스에 올렸습니다.")
                            }
                            showAuxiliarySheet = false
                        }
                    )

                case .palette:
                    PalettePanelView(storage: storage, sketchController: sketchController)

                case .onlineRef:
                    OnlineReferenceView(
                        searchService: referenceSearch,
                        storage: storage,
                        sketchController: sketchController
                    )

                case .croquis:
                    CroquisTimerView(storage: storage)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .preferredColorScheme(.dark)
    }

    // MARK: - Helpers

    private func bindingForCanvasItem(id: UUID) -> Binding<CanvasImageItem>? {
        guard let initial = storage.activeBoard?.items.first(where: { $0.id == id }) else {
            return nil
        }
        return Binding(
            get: {
                storage.activeBoard?.items.first(where: { $0.id == id }) ?? initial
            },
            set: { updated in
                storage.updateItem(updated)
            }
        )
    }

    private func extractPaletteFromSelection() {
        guard let board = storage.activeBoard else { return }
        let selected = board.items.filter { storage.selectedItemIDs.contains($0.id) }
        let images = selected.compactMap { storage.loadThumbnail(for: $0, maxPixelSize: 512) }
        guard !images.isEmpty else { return }
        let colors = PaletteExtractor.extractPalette(from: images, colorCount: 8)
        storage.addPalette(ColorPalette(name: "선택 \(selected.count)장 팔레트", colors: colors))
        multiSelectMode = false
        activeAuxTab = .palette
        showAuxiliarySheet = true
    }

    private func saveActiveSketch() {
        if let boardID = storage.activeBoardID {
            sketchController.saveSketch(to: storage.sketchFileURL(for: boardID))
        }
    }
}
