import AppKit
import WebKit

final class PlayerWindowController: NSWindowController, NSWindowDelegate, WKScriptMessageHandler {
    private let state: PlayerState
    private var webView: WKWebView!
    private var lastVisibleFrame = NSRect(x: 200, y: 200, width: 1100, height: 720)
    private(set) var isHiddenMode = false

    // Real Safari UA. Spotify serves the FairPlay/Safari EME path to a Safari UA
    // (Widevine is used for Chrome/Firefox and is unavailable in WebKit), and an
    // unrecognised UA gets a degraded page. Verified in Phase 0.
    private static let safariUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15"

    init(state: PlayerState) {
        self.state = state
        let window = NSWindow(
            contentRect: lastVisibleFrame,
            styleMask: [.titled, .closable, .resizable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        window.title = "SpotifyPlayer"
        window.isReleasedWhenClosed = false
        super.init(window: window)
        window.delegate = self
        setupWebView()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    // MARK: setup

    private func setupWebView() {
        let config = WKWebViewConfiguration()
        // Persistent default data store so the Spotify login cookie survives
        // restarts. (WebKit ITP can interfere with the accounts.spotify.com ↔
        // open.spotify.com cookie handoff; if login loops appear, revisit this.)
        config.websiteDataStore = .default()
        config.mediaTypesRequiringUserActionForPlayback = []

        let userContent = WKUserContentController()
        userContent.add(self, name: "playerState")
        if let url = Bundle.main.url(forResource: "overlay", withExtension: "js"),
           let source = try? String(contentsOf: url, encoding: .utf8) {
            userContent.addUserScript(WKUserScript(
                source: source,
                injectionTime: .atDocumentEnd,
                forMainFrameOnly: true
            ))
        } else {
            assertionFailure("overlay.js not found in bundle resources")
        }
        config.userContentController = userContent

        #if DEBUG
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        #endif

        let content = window!.contentView!
        webView = WKWebView(frame: content.bounds, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.customUserAgent = Self.safariUA
        content.addSubview(webView)
        webView.load(URLRequest(url: URL(string: "https://open.spotify.com")!))
    }

    // MARK: show/hide

    func showVisible() {
        guard let window else { return }
        if isHiddenMode {
            window.setFrame(lastVisibleFrame, display: true)
            window.alphaValue = 1
            isHiddenMode = false
        }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    /// Hides the window using the Phase 0-verified approach: offscreen + alphaValue = 0.
    /// Do not use `orderOut` / `miniaturize` / zero size — those throttle media playback.
    func hideOffscreen() {
        guard let window else { return }
        if !isHiddenMode {
            lastVisibleFrame = window.frame
        }
        window.setFrameOrigin(NSPoint(x: -30_000, y: -30_000))
        window.alphaValue = 0
        // orderFront so the window is in the window list and WKWebView keeps loading,
        // but it's offscreen + invisible to the user.
        window.orderFront(nil)
        isHiddenMode = true
        // Refresh overlay immediately after the user finished interacting.
        snapshot()
    }

    func toggleVisibility() {
        isHiddenMode ? showVisible() : hideOffscreen()
    }

    // MARK: NSWindowDelegate

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        // Closing the window hides rather than truly closing — keeps audio playing.
        // ⌘Q is the only way to actually quit.
        hideOffscreen()
        return false
    }

    // MARK: control bridge (Phase 6 fills out next/previous; Phase 2 only needs play/pause)

    func togglePlayPause() {
        webView.evaluateJavaScript(
            "window.__overlay && window.__overlay.togglePlayPause && window.__overlay.togglePlayPause()"
        )
    }

    // Phase 6 fills these in on the JS side. Until then, the bridge calls no-op.
    func next() {
        webView.evaluateJavaScript("window.__overlay && window.__overlay.next && window.__overlay.next()")
    }

    func previous() {
        webView.evaluateJavaScript("window.__overlay && window.__overlay.previous && window.__overlay.previous()")
    }

    func reload() {
        webView.reload()
    }

    /// Forces an immediate state push from the JS side. Called after show→hide
    /// transitions so the overlay reflects whatever the user just selected.
    private func snapshot() {
        webView.evaluateJavaScript("window.__overlay && window.__overlay.snapshot && window.__overlay.snapshot()")
    }

    // MARK: WKScriptMessageHandler

    // WKScriptMessage delivery is on the main thread (WKWebView is main-only),
    // so it's safe to mutate @Published properties directly here.
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.name == "playerState",
              let dict = message.body as? [String: Any] else { return }
        state.title = dict["title"] as? String
        state.artist = dict["artist"] as? String
        state.artworkURL = (dict["artworkUrl"] as? String).flatMap(URL.init(string:))
        state.isPlaying = (dict["isPlaying"] as? Bool) ?? false
        state.position = dict["position"] as? Double
        state.duration = dict["duration"] as? Double
    }
}
