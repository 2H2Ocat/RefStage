import SwiftUI
import UIKit
import UniformTypeIdentifiers

// MARK: - Drag Image Out to Procreate (Long Press / Drag Handle)

struct ProcreateImageDragView: UIViewRepresentable {
    let imageProvider: () -> UIImage?
    let onTap: (() -> Void)?
    let onDoubleTap: (() -> Void)?
    let onDragMoved: ((CGSize) -> Void)?
    let onDragEnded: ((CGSize) -> Void)?

    init(
        imageProvider: @escaping () -> UIImage?,
        onTap: (() -> Void)? = nil,
        onDoubleTap: (() -> Void)? = nil,
        onDragMoved: ((CGSize) -> Void)? = nil,
        onDragEnded: ((CGSize) -> Void)? = nil
    ) {
        self.imageProvider = imageProvider
        self.onTap = onTap
        self.onDoubleTap = onDoubleTap
        self.onDragMoved = onDragMoved
        self.onDragEnded = onDragEnded
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.backgroundColor = .clear
        view.isUserInteractionEnabled = true

        // 1. Native iPadOS Drag Interaction (Long-press ~0.4s lifts image for Procreate Split View)
        let dragInteraction = UIDragInteraction(delegate: context.coordinator)
        dragInteraction.isEnabled = true
        view.addInteraction(dragInteraction)

        // 2. Tap & Double-Tap (Select / Focus Mode)
        let doubleTap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleDoubleTap))
        doubleTap.numberOfTapsRequired = 2
        view.addGestureRecognizer(doubleTap)

        let singleTap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleTap))
        singleTap.numberOfTapsRequired = 1
        singleTap.require(toFail: doubleTap)
        view.addGestureRecognizer(singleTap)

        // 3. Immediate Pan for moving image on infinite canvas (doesn't fight long-press lift)
        if onDragMoved != nil {
            let pan = UIPanGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handlePan(_:)))
            pan.maximumNumberOfTouches = 1
            pan.delegate = context.coordinator
            view.addGestureRecognizer(pan)
        }

        return view
    }

    func updateUIView(_ uiView: UIView, context: Context) {
        context.coordinator.parent = self
    }

    final class Coordinator: NSObject, UIDragInteractionDelegate, UIGestureRecognizerDelegate {
        var parent: ProcreateImageDragView

        init(_ parent: ProcreateImageDragView) {
            self.parent = parent
        }

        @objc func handleTap() {
            parent.onTap?()
        }

        @objc func handleDoubleTap() {
            parent.onDoubleTap?()
        }

        @objc func handlePan(_ gesture: UIPanGestureRecognizer) {
            let translation = gesture.translation(in: gesture.view?.superview)
            let delta = CGSize(width: translation.x, height: translation.y)
            switch gesture.state {
            case .began, .changed:
                parent.onDragMoved?(delta)
            case .ended, .cancelled, .failed:
                parent.onDragEnded?(delta)
            default:
                break
            }
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
            // Allow UIDragInteraction's internal long press to trigger when finger holds still
            return false
        }

        // MARK: UIDragInteractionDelegate

        func dragInteraction(_ interaction: UIDragInteraction, itemsForBeginning session: UIDragSession) -> [UIDragItem] {
            guard let image = parent.imageProvider() else { return [] }
            let provider = NSItemProvider()
            if let pngData = image.pngData() {
                provider.registerDataRepresentation(forTypeIdentifier: UTType.png.identifier, visibility: .all) { completion in
                    completion(pngData, nil)
                    return nil
                }
            }
            provider.registerObject(image, visibility: .all)
            let dragItem = UIDragItem(itemProvider: provider)
            dragItem.localObject = image
            return [dragItem]
        }

        func dragInteraction(_ interaction: UIDragInteraction, previewForLifting item: UIDragItem, session: UIDragSession) -> UITargetedDragPreview? {
            guard let view = interaction.view else { return nil }
            let params = UIDragPreviewParameters()
            params.backgroundColor = .clear
            return UITargetedDragPreview(view: view, parameters: params)
        }
    }
}

// MARK: - Drag `.swatches` File Out to Procreate Palettes Panel

struct ProcreateSwatchesDragHandle: UIViewRepresentable {
    let palette: ColorPalette

    func makeCoordinator() -> Coordinator {
        Coordinator(palette: palette)
    }

    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.backgroundColor = .clear
        view.isUserInteractionEnabled = true
        let drag = UIDragInteraction(delegate: context.coordinator)
        drag.isEnabled = true
        view.addInteraction(drag)
        return view
    }

    func updateUIView(_ uiView: UIView, context: Context) {
        context.coordinator.palette = palette
    }

    final class Coordinator: NSObject, UIDragInteractionDelegate {
        var palette: ColorPalette

        init(palette: ColorPalette) {
            self.palette = palette
        }

        func dragInteraction(_ interaction: UIDragInteraction, itemsForBeginning session: UIDragSession) -> [UIDragItem] {
            guard let fileURL = PaletteExtractor.createProcreateSwatchesFile(for: palette) else { return [] }
            let provider = NSItemProvider(contentsOf: fileURL) ?? NSItemProvider()
            provider.suggestedName = fileURL.lastPathComponent
            // Also register palette strip image as fallback if dropped directly onto Procreate canvas
            let stripImage = PaletteExtractor.renderPaletteStripImage(for: palette)
            if let png = stripImage.pngData() {
                provider.registerDataRepresentation(forTypeIdentifier: UTType.png.identifier, visibility: .all) { completion in
                    completion(png, nil)
                    return nil
                }
            }
            let item = UIDragItem(itemProvider: provider)
            item.localObject = fileURL
            return [item]
        }
    }
}

// MARK: - Accept Images Dragged From Safari / Pinterest / Photos

struct ExternalImageDropReceiver: UIViewRepresentable {
    let onImagesDropped: ([UIImage], CGPoint) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onImagesDropped: onImagesDropped)
    }

    func makeUIView(context: Context) -> PassthroughDropView {
        let view = PassthroughDropView()
        view.backgroundColor = .clear
        let drop = UIDropInteraction(delegate: context.coordinator)
        view.addInteraction(drop)
        return view
    }

    func updateUIView(_ uiView: PassthroughDropView, context: Context) {
        context.coordinator.onImagesDropped = onImagesDropped
    }

    final class PassthroughDropView: UIView {
        override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
            // Do not block normal touches; UIDropInteraction still receives external drag sessions
            return nil
        }
    }

    final class Coordinator: NSObject, UIDropInteractionDelegate {
        var onImagesDropped: ([UIImage], CGPoint) -> Void

        init(onImagesDropped: @escaping ([UIImage], CGPoint) -> Void) {
            self.onImagesDropped = onImagesDropped
        }

        func dropInteraction(_ interaction: UIDropInteraction, canHandle session: UIDropSession) -> Bool {
            // Ignore drags originating from inside our own app
            if session.localDragSession != nil { return false }
            return session.canLoadObjects(ofClass: UIImage.self)
        }

        func dropInteraction(_ interaction: UIDropInteraction, sessionDidUpdate session: UIDropSession) -> UIDropProposal {
            UIDropProposal(operation: .copy)
        }

        func dropInteraction(_ interaction: UIDropInteraction, performDrop session: UIDropSession) {
            guard let view = interaction.view else { return }
            let location = session.location(in: view)
            session.loadObjects(ofClass: UIImage.self) { items in
                let images = items.compactMap { $0 as? UIImage }
                guard !images.isEmpty else { return }
                DispatchQueue.main.async {
                    self.onImagesDropped(images, location)
                }
            }
        }
    }
}

// MARK: - iPadOS Folder & File Document Pickers

struct FolderPickerView: UIViewControllerRepresentable {
    let onFolderPicked: (URL) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onFolderPicked: onFolderPicked)
    }

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
        picker.allowsMultipleSelection = false
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ uiViewController: UIDocumentPickerViewController, context: Context) {}

    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        let onFolderPicked: (URL) -> Void

        init(onFolderPicked: @escaping (URL) -> Void) {
            self.onFolderPicked = onFolderPicked
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            if let first = urls.first {
                onFolderPicked(first)
            }
        }
    }
}

struct ImageFilesPickerView: UIViewControllerRepresentable {
    let onFilesPicked: ([URL]) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onFilesPicked: onFilesPicked)
    }

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.image])
        picker.allowsMultipleSelection = true
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ uiViewController: UIDocumentPickerViewController, context: Context) {}

    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        let onFilesPicked: ([URL]) -> Void

        init(onFilesPicked: @escaping ([URL]) -> Void) {
            self.onFilesPicked = onFilesPicked
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            if !urls.isEmpty {
                onFilesPicked(urls)
            }
        }
    }
}
