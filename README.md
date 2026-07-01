# SpotifyPlayer

A minimalist always-on-top macOS overlay for the Spotify Web Player. Shows the currently playing track and exposes play/pause, previous, next controls — without the full web player getting in the way.

## How it works

The real Spotify Web Player (`open.spotify.com`) runs in an embedded `WKWebView`, kept offscreen and invisible while audio plays. A small floating overlay reads the player's state and translates clicks back into DOM events on the player's controls. No private APIs, no `MediaRemote`, no SIP issues.

- **Title / artist / artwork** come from `navigator.mediaSession.metadata` (selector-free, stable across Spotify redesigns).
- **Play / pause state** comes from `navigator.mediaSession.playbackState`, falling back to the play/pause button's `aria-label` (`"Pause"` ⇒ playing, `"Play"` ⇒ paused).
- **Play / pause / prev / next controls** are DOM-clicked on the player-bar buttons via their stable `data-testid` attributes (`control-button-playpause` / `control-button-skip-forward` / `control-button-skip-back`).
- **Progress** comes from the `progress-bar` slider, falling back to the `playback-position` / `playback-duration` text timers.

## Features

- 380×60 floating pill with album art, title, artist, progress bar, prev / play-pause / next
- Always on top, floats over fullscreen apps, draggable to any screen position
- Position persists across launches
- Hover reveals show-player + quit buttons (placed left of the media controls so the right-edge targets stay anchored)
- Right-click context menu: Show / Hide Player, Reload Player, Launch at Login, Quit
- Media keys (F7 / F8 / F9) and the lock-screen Now Playing widget work transparently through Spotify's own `mediaSession` integration
- No Dock icon — runs as an `.accessory` app; the overlay is the only UI

## Requirements

- macOS 14 (Sonoma) or later
- Xcode 15+
- [XcodeGen](https://github.com/yonaskolb/XcodeGen): `brew install xcodegen`
- A Spotify account (free works, with ads / limited skips; Premium removes those limits)

## Building

```bash
xcodegen generate
xcodebuild -project SpotifyPlayer.xcodeproj -scheme SpotifyPlayer -configuration Debug build
```

Or open `SpotifyPlayer.xcodeproj` in Xcode and ⌘R.

`project.yml` is the source of truth — re-run `xcodegen generate` after editing it or adding source files.

## Usage

First launch shows the embedded Spotify Web Player so you can sign in. After that:

- Pick music with the player visible, then hide it (red ✕ on the player window, or the hover button on the overlay) to switch to overlay-only mode
- Closing the player window with the red ✕ hides it; audio keeps playing
- Quit via the overlay's hover-revealed ✕ button or right-click → Quit

## Known limitations / risks

- **DRM in an embedded WKWebView is the load-bearing assumption.** Spotify uses EME, which in a WebKit context means Apple FairPlay. WKWebView is WebKit, so FairPlay is the correct path, but FairPlay EME has historically been gated in non-Safari WebViews. Verify audio actually plays before relying on the app (see `spike/`, the Phase 0 harness — `cd spike && swift run`).
- **Login uses a real browser flow** (CAPTCHA, MFA) and must be done manually in the visible player window. The persistent `WKWebsiteDataStore` keeps the session across restarts; WebKit Intelligent Tracking Prevention can occasionally interfere with the `accounts.spotify.com` ↔ `open.spotify.com` cookie handoff.
- **DOM selectors will break when Spotify redesigns the player bar.** All selectors live in a single `SELECTORS` block at the top of `SpotifyPlayer/Bridge/overlay.js`. Controls and the play-state fallback depend on them — title / artist / artwork still come from `mediaSession.metadata` and survive redesigns. The `window.__overlay.dumpButtons()` helper (callable from Safari Web Inspector against the embedded webview in DEBUG builds) lists all visible `[data-testid]` elements so you can remap.

## Project structure

```
SpotifyPlayer/
  AppDelegate.swift              # programmatic app entry, accessory activation policy
  PlayerWindowController.swift   # WKWebView host, show/hide modes
  OverlayWindowController.swift  # borderless floating NSWindow + visual effect
  OverlayView.swift              # SwiftUI overlay (cover, title, controls, progress)
  PlayerState.swift              # @Published observable state
  LaunchAtLogin.swift            # SMAppService wrapper
  Bridge/overlay.js              # injected user script — single source of selectors
project.yml                       # XcodeGen config
spike/                            # Phase 0 DRM/audio verification harness (gitignored)
```
