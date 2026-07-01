// SpotifyPlayer overlay bridge. Approach (per research + spike/):
//   - title / artist / artworkUrl come from navigator.mediaSession.metadata
//     (selector-free, locale-independent, survives redesigns).
//   - isPlaying: prefer navigator.mediaSession.playbackState ("playing"/"paused"),
//     which Spotify's first-party player keeps accurate (unlike Amazon's). Fall
//     back to the play/pause button's aria-label. NOTE the inversion: aria-label
//     is the ACTION the button performs, so aria-label="Pause" => audio is PLAYING,
//     aria-label="Play" => paused. aria-label is localized, which is why
//     mediaSession.playbackState is preferred.
//   - Spotify's player bar is in the regular light DOM (no shadow root) with stable
//     data-testid attributes, so plain querySelector is enough. deepQueryAll is kept
//     as a harmless fallback in case controls ever move behind a shadow root.
(function () {
  'use strict';

  // The only place selectors live. When Spotify redesigns, add new fallback
  // strings to the front of each array; old entries stay for graceful degradation.
  const SELECTORS = {
    playPause: [
      '[data-testid="control-button-playpause"]',
      'button[aria-label="Play"], button[aria-label="Pause"]'
    ],
    next: [
      '[data-testid="control-button-skip-forward"]'
    ],
    previous: [
      '[data-testid="control-button-skip-back"]'
    ],
    progress: [
      '[data-testid="progress-bar"]',
      '[data-testid="playback-progressbar"]'
    ],
    positionText: [
      '[data-testid="playback-position"]'
    ],
    durationText: [
      '[data-testid="playback-duration"]'
    ]
  };

  function deepQueryAll(selector, root) {
    const out = [];
    const visit = (node) => {
      if (!node || !node.querySelectorAll) return;
      for (const el of node.querySelectorAll(selector)) out.push(el);
      for (const el of node.querySelectorAll('*')) {
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(root || document);
    return out;
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = el.ownerDocument.defaultView.getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  // Generic selector-chain resolver: first chain entry that resolves to a visible
  // element wins; later entries are graceful-degradation fallbacks.
  function findFirst(chainName) {
    const chain = SELECTORS[chainName];
    for (let i = 0; i < chain.length; i++) {
      // Light-DOM fast path, then shadow-DOM fallback.
      let el = document.querySelector(chain[i]);
      if (!el || !isVisible(el)) {
        el = deepQueryAll(chain[i]).filter(isVisible)[0] || null;
      }
      if (el) {
        if (i > 0) console.log('[overlay] ' + chainName + ' selector fallback #' + i + ' won (' + chain[i] + ')');
        return el;
      }
    }
    return null;
  }

  function findPlayPauseButton() {
    return findFirst('playPause');
  }

  // ---- Read path ----

  // Parse "m:ss" / "mm:ss" / "h:mm:ss" into seconds. Returns null on failure.
  function parseTime(text) {
    if (!text) return null;
    const parts = text.trim().split(':').map(p => parseInt(p, 10));
    if (parts.length === 0 || parts.some(isNaN)) return null;
    return parts.reduce((acc, p) => acc * 60 + p, 0);
  }

  // Position/duration: prefer the numeric slider (aria-valuenow/valuemax on the
  // progress bar); fall back to parsing the visible mm:ss text timers.
  function readProgress() {
    const bar = findFirst('progress');
    let position = bar ? parseFloat(bar.getAttribute('aria-valuenow')) : NaN;
    let duration = bar ? parseFloat(bar.getAttribute('aria-valuemax')) : NaN;
    if (!isFinite(position)) {
      const el = findFirst('positionText');
      position = el ? parseTime(el.textContent) : null;
    }
    if (!isFinite(duration)) {
      const el = findFirst('durationText');
      duration = el ? parseTime(el.textContent) : null;
    }
    return {
      position: (position != null && isFinite(position)) ? position : null,
      duration: (duration != null && isFinite(duration)) ? duration : null
    };
  }

  function readIsPlaying() {
    const ps = navigator.mediaSession && navigator.mediaSession.playbackState;
    if (ps === 'playing') return true;
    if (ps === 'paused') return false;
    // playbackState === "none" (or unsupported) → fall back to the button label.
    const btn = findPlayPauseButton();
    const label = btn ? btn.getAttribute('aria-label') : null;
    if (label === 'Pause') return true;   // button pauses => currently playing
    if (label === 'Play') return false;   // button plays  => currently paused
    return false;
  }

  function readState() {
    const ms = navigator.mediaSession;
    const m = ms && ms.metadata;
    const prog = readProgress();
    return {
      title: (m && m.title) || null,
      artist: (m && m.artist) || null,
      artworkUrl: (m && m.artwork && m.artwork.length)
        ? m.artwork[m.artwork.length - 1].src
        : null,
      isPlaying: readIsPlaying(),
      position: prog.position,
      duration: prog.duration
    };
  }

  let lastSentKey = null;
  let pendingTimer = null;

  function pushNow() {
    pendingTimer = null;
    const state = readState();
    // Dedup on whole-second position so we push at most ~1Hz while a track is
    // playing (instead of every 500ms poll). Sub-second precision isn't useful
    // for the overlay's progress bar.
    const dedupKey = JSON.stringify({
      title: state.title,
      artist: state.artist,
      artworkUrl: state.artworkUrl,
      isPlaying: state.isPlaying,
      position: state.position != null ? Math.floor(state.position) : null,
      duration: state.duration != null ? Math.floor(state.duration) : null
    });
    if (dedupKey === lastSentKey) return;
    lastSentKey = dedupKey;
    if (window.webkit
        && window.webkit.messageHandlers
        && window.webkit.messageHandlers.playerState) {
      window.webkit.messageHandlers.playerState.postMessage(state);
    }
  }

  // Debounce ~150ms to coalesce mutation bursts (esp. during track changes).
  function pushState() {
    if (pendingTimer) return;
    pendingTimer = setTimeout(pushNow, 150);
  }

  function snapshot() {
    // Force an immediate, undeduplicated push. Used on app launch / show-player.
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    lastSentKey = null;
    pushNow();
  }

  // 500ms safety-net poll — cheap and catches anything the observer misses
  // (the progress timer advancing, attribute changes on freshly-attached nodes).
  setInterval(pushState, 500);

  // Attach the MutationObserver once the play/pause button appears. Re-tries
  // every second until the player bar is rendered. Spotify keeps the same button
  // element and flips its aria-label, so watching that single attribute suffices.
  function attachObserver() {
    const btn = findPlayPauseButton();
    if (!btn) {
      setTimeout(attachObserver, 1000);
      return;
    }
    const obs = new MutationObserver(pushState);
    obs.observe(btn, { attributes: true, attributeFilter: ['aria-label'] });
    pushState();
  }
  attachObserver();

  // ---- Control path ----
  // DOM-click the real player-bar buttons — mediaSession action handlers can't be
  // invoked from outside the page.
  function clickButton(chainName) {
    const btn = findFirst(chainName);
    if (!btn) {
      console.log('[overlay] ' + chainName + ': button not found');
      return false;
    }
    btn.click();
    return true;
  }

  // ---- Debug helper. Call from Swift via evaluateJavaScript("window.__overlay.dumpButtons()")
  //     if controls don't behave; lists visible elements carrying a data-testid. ----
  function dumpButtons() {
    const all = deepQueryAll('[data-testid]').filter(isVisible);
    const summary = all.map(el => ({
      testid: el.getAttribute('data-testid'),
      tag: el.tagName.toLowerCase(),
      label: el.getAttribute('aria-label'),
      text: (el.textContent || '').trim().slice(0, 24)
    }));
    console.log('[overlay] visible [data-testid] elements (' + summary.length + '):', summary);
    return summary;
  }

  window.__overlay = {
    togglePlayPause: function () { return clickButton('playPause'); },
    next:            function () { return clickButton('next'); },
    previous:        function () { return clickButton('previous'); },
    snapshot:        snapshot,
    dumpButtons:     dumpButtons
  };

  console.log('[overlay] injected');
})();
