import AppKit

@main
final class AppDelegate: NSObject, NSApplicationDelegate {
    let state = PlayerState()
    private var playerWindow: PlayerWindowController!
    private var overlayWindow: OverlayWindowController!

    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.run()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // .accessory = no Dock icon, no top menu bar. The overlay is the only UI.
        // Side effect: ⌘⇧H / ⌘⇧P shortcuts no longer work (no menu bar to host
        // them); the overlay's buttons cover everything.
        NSApp.setActivationPolicy(.accessory)

        playerWindow = PlayerWindowController(state: state)
        overlayWindow = OverlayWindowController(
            state: state,
            onTogglePlayer: { [weak self] in self?.playerWindow.toggleVisibility() },
            onReloadPlayer: { [weak self] in self?.playerWindow.reload() },
            onPrev: { [weak self] in self?.playerWindow.previous() },
            onPlayPause: { [weak self] in self?.playerWindow.togglePlayPause() },
            onNext: { [weak self] in self?.playerWindow.next() }
        )

        // Always start with the player visible so the user can browse / queue music.
        // Closing the window (red X) or ⌘⇧H hides it; audio keeps playing.
        playerWindow.showVisible()
        overlayWindow.showWindow(nil)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }
}
