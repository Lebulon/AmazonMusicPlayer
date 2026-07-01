import AppKit
import SwiftUI

final class OverlayWindowController: NSWindowController, NSWindowDelegate {
    private let state: PlayerState

    private static let frameKey = "SpotifyPlayerOverlayFrame"
    private static let defaultFrame = NSRect(x: 200, y: 100, width: 380, height: 60)

    init(state: PlayerState,
         onTogglePlayer: @escaping () -> Void,
         onReloadPlayer: @escaping () -> Void,
         onPrev: @escaping () -> Void,
         onPlayPause: @escaping () -> Void,
         onNext: @escaping () -> Void) {
        self.state = state

        // Restore last position if one was saved; otherwise use the default.
        // setFrameAutosaveName is flaky for borderless windows, so we do this manually.
        // Preserve saved origin but always force the current default size — keeps
        // users from being trapped at obsolete dimensions when we change the layout.
        let savedRect = (UserDefaults.standard.string(forKey: Self.frameKey)).map(NSRectFromString)
        let initialFrame = savedRect.map {
            NSRect(origin: $0.origin, size: Self.defaultFrame.size)
        } ?? Self.defaultFrame

        let window = NSWindow(
            contentRect: initialFrame,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        window.level = .floating
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.isMovableByWindowBackground = true
        window.backgroundColor = .clear
        window.isOpaque = false
        window.hasShadow = true
        window.isReleasedWhenClosed = false

        let visualEffect = NSVisualEffectView()
        visualEffect.material = .hudWindow
        visualEffect.blendingMode = .behindWindow
        visualEffect.state = .active
        visualEffect.wantsLayer = true
        visualEffect.layer?.cornerRadius = 10
        visualEffect.layer?.masksToBounds = true

        let hosting = NSHostingView(rootView: OverlayView(
            state: state,
            onTogglePlayer: onTogglePlayer,
            onReloadPlayer: onReloadPlayer,
            onPrev: onPrev,
            onPlayPause: onPlayPause,
            onNext: onNext
        ))
        hosting.translatesAutoresizingMaskIntoConstraints = false
        visualEffect.addSubview(hosting)
        NSLayoutConstraint.activate([
            hosting.topAnchor.constraint(equalTo: visualEffect.topAnchor),
            hosting.bottomAnchor.constraint(equalTo: visualEffect.bottomAnchor),
            hosting.leadingAnchor.constraint(equalTo: visualEffect.leadingAnchor),
            hosting.trailingAnchor.constraint(equalTo: visualEffect.trailingAnchor),
        ])

        window.contentView = visualEffect

        super.init(window: window)
        window.delegate = self
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    // MARK: NSWindowDelegate

    func windowDidMove(_ notification: Notification) {
        guard let window else { return }
        UserDefaults.standard.set(NSStringFromRect(window.frame), forKey: Self.frameKey)
    }
}
