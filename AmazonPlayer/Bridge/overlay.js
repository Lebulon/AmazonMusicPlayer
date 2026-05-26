// AmazonPlayer overlay bridge. Validated approach (per spike/):
//   - title / artist / artworkUrl come from navigator.mediaSession.metadata
//   - isPlaying comes from a visible music-button[icon-name="play"|"pause"] with
//     aria-live="assertive" as the tiebreaker (mediaSession.playbackState is
//     stuck at "paused" on this site and unusable)
//   - MutationObserver on the button (attribute changes) AND its parent
//     (childList/subtree) — Amazon may either mutate the icon-name in place or
//     swap the whole element. Both patterns appear.
(function () {
  'use strict';

  // The only place selectors live. When Amazon redesigns, add new fallback
  // strings to the front of each array; old entries stay for graceful degradation.
  const SELECTORS = {
    playPause: [
      'music-button[icon-name="play"], music-button[icon-name="pause"]'
    ],
    next: [
      'music-button[icon-name="next"]',
      'music-button[icon-name="forward"]',
      'music-button[icon-name="skip-forward"]'
    ],
    previous: [
      'music-button[icon-name="previous"]',
      'music-button[icon-name="backward"]',
      'music-button[icon-name="skip-backward"]'
    ],
    progress: [
      '#progress-container',
      '[aria-label="Playback Progress"]'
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

  // Generic selector-chain resolver. `preferAssertive` tiebreaker is only useful
  // for the play/pause button (which is the unique element with aria-live);
  // next/previous don't carry that attribute.
  function findButton(chainName, opts) {
    opts = opts || {};
    const chain = SELECTORS[chainName];
    for (let i = 0; i < chain.length; i++) {
      const candidates = deepQueryAll(chain[i]).filter(isVisible);
      if (candidates.length === 0) continue;
      let found = candidates[0];
      if (opts.preferAssertive) {
        found = candidates.find(el => el.getAttribute('aria-live') === 'assertive') || found;
      }
      if (i > 0) console.log('[overlay] ' + chainName + ' selector fallback #' + i + ' won (' + chain[i] + ')');
      return found;
    }
    return null;
  }

  function findPlayPauseButton() {
    return findButton('playPause', { preferAssertive: true });
  }

  // ---- Read path ----

  function findProgressSlider() {
    const byId = document.getElementById('progress-container');
    if (byId && isVisible(byId)) return byId;
    for (const sel of SELECTORS.progress) {
      const candidates = deepQueryAll(sel).filter(isVisible);
      if (candidates.length > 0) return candidates[0];
    }
    return null;
  }

  function readState() {
    const ms = navigator.mediaSession;
    const m = ms && ms.metadata;
    const btn = findPlayPauseButton();
    const icon = btn ? btn.getAttribute('icon-name') : null;
    const slider = findProgressSlider();
    const posRaw = slider ? parseFloat(slider.getAttribute('aria-valuenow')) : NaN;
    const durRaw = slider ? parseFloat(slider.getAttribute('aria-valuemax')) : NaN;
    return {
      title: (m && m.title) || null,
      artist: (m && m.artist) || null,
      artworkUrl: (m && m.artwork && m.artwork.length)
        ? m.artwork[m.artwork.length - 1].src
        : null,
      isPlaying: icon === 'pause' ? true : (icon === 'play' ? false : false),
      position: isFinite(posRaw) ? posRaw : null,
      duration: isFinite(durRaw) ? durRaw : null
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
  // (shadow-DOM mutations, attribute changes on freshly-attached elements, etc).
  setInterval(pushState, 500);

  // Attach the MutationObserver once the play/pause button appears. Re-tries
  // every second until the player bar is rendered.
  function attachObserver() {
    const btn = findPlayPauseButton();
    if (!btn) {
      setTimeout(attachObserver, 1000);
      return;
    }
    const obs = new MutationObserver(pushState);
    // (a) icon-name flips in place on the same element
    obs.observe(btn, { attributes: true, attributeFilter: ['icon-name'] });
    // (b) whole element is swapped — catch it via the parent's children
    if (btn.parentElement) {
      obs.observe(btn.parentElement, { childList: true, subtree: true });
    }
    pushState();
  }
  attachObserver();

  // ---- Control path ----
  function clickButton(chainName) {
    const opts = chainName === 'playPause' ? { preferAssertive: true } : {};
    const btn = findButton(chainName, opts);
    if (!btn) {
      console.log('[overlay] ' + chainName + ': button not found');
      return false;
    }
    btn.click();
    return true;
  }

  // ---- Debug helper. Call from Swift via evaluateJavaScript("window.__overlay.dumpButtons()")
  //     if next/previous don't behave; lists visible <music-button>s with their icon-name. ----
  function dumpButtons() {
    const all = deepQueryAll('music-button').filter(isVisible);
    const summary = all.map(el => ({
      icon: el.getAttribute('icon-name'),
      label: el.getAttribute('aria-label'),
      variant: el.getAttribute('variant'),
      ariaLive: el.getAttribute('aria-live')
    }));
    console.log('[overlay] visible music-buttons (' + summary.length + '):', summary);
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
