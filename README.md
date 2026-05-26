# AmazonPlayer

A minimalist always-on-top macOS overlay for Amazon Music. Shows the currently playing track and exposes play/pause, previous, next controls — without the full web player getting in the way.

## How it works

The real Amazon Music web player runs in an embedded `WKWebView`, kept offscreen and invisible while audio plays. A small floating overlay reads the player's state and translates clicks back into DOM events on the player's controls. No private APIs, no `MediaRemote`, no SIP issues.

- **Title / artist / artwork** come from `navigator.mediaSession.metadata` (selector-free, stable across Amazon redesigns).
- **Play / pause / prev / next** are scraped from `<music-button>` custom elements by `icon-name` attribute.

## Features

- 380×60 floating pill with album art, title, artist, progress bar, prev / play-pause / next
- Always on top, floats over fullscreen apps, draggable to any screen position
- Position persists across launches
- Hover reveals show-player + quit buttons (placed left of the media controls so the right-edge targets stay anchored)
- Right-click context menu: Show / Hide Player, Reload Player, Launch at Login, Quit
- Media keys (F7 / F8 / F9) and the lock-screen Now Playing widget work transparently through Amazon's own `mediaSession` integration
- No Dock icon — runs as an `.accessory` app; the overlay is the only UI

## Requirements

- macOS 14 (Sonoma) or later
- Xcode 15+
- [XcodeGen](https://github.com/yonaskolb/XcodeGen): `brew install xcodegen`

## Building

```bash
xcodegen generate
xcodebuild -project AmazonPlayer.xcodeproj -scheme AmazonPlayer -configuration Debug build
```

Or open `AmazonPlayer.xcodeproj` in Xcode and ⌘R.

`project.yml` is the source of truth — re-run `xcodegen generate` after editing it or adding source files.

## Usage

First launch shows the embedded Amazon Music web player so you can sign in. After that:

- Pick music with the player visible, then hide it (red ✕ on the player window, or the hover button on the overlay) to switch to overlay-only mode
- Closing the player window with the red ✕ hides it; audio keeps playing
- Quit via the overlay's hover-revealed ✕ button or right-click → Quit

## Known limitations

- **Login does not fully persist across app quits.** Amazon's auth session is tied to the browser process and their server invalidates it on relaunch. The "saved account" page handles it in one click — full re-auth isn't required.
- **DOM selectors will break when Amazon redesigns the player bar.** All selectors live in a single `SELECTORS` block at the top of `AmazonPlayer/Bridge/overlay.js`. The play/pause state is the only thing in the read path that depends on them — title / artist / artwork still come from `mediaSession.metadata` and survive redesigns. The `window.__overlay.dumpButtons()` helper (callable from Safari Web Inspector against the embedded webview in DEBUG builds) lists all visible `<music-button>` elements so you can remap.

## Project structure

```
AmazonPlayer/
  AppDelegate.swift              # programmatic app entry, accessory activation policy
  PlayerWindowController.swift   # WKWebView host, show/hide modes
  OverlayWindowController.swift  # borderless floating NSWindow + visual effect
  OverlayView.swift              # SwiftUI overlay (cover, title, controls, progress)
  PlayerState.swift              # @Published observable state
  LaunchAtLogin.swift            # SMAppService wrapper
  Bridge/overlay.js              # injected user script — single source of selectors
project.yml                       # XcodeGen config
```
