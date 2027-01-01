// AppleMusic for Spicetify: theme script
//
// 1. Settings: one schema (SCHEMA) lists every setting with its default and
//    the values it accepts. They are read from localStorage
//    ("am_theme_settings"), sanitized, and mirrored onto <html> as data-am-*
//    attributes and --am-* variables, so user.css reacts live, with no reload.
//    Opened from "AppleMusic Settings" in the profile menu.
// 2. Dynamic colors: the cover is drawn into a 16x16 canvas and sampled for one
//    vibrant accent (lightness-clamped per scheme for contrast) plus three
//    dominant tones. They become --am-accent(-rgb) and --am-orb-1..4.
// 3. The aura (#am-mesh-bg): a WebGL rendering of the artwork in the style of
//    Apple Music's full-screen player, with CSS gradient blobs as the fallback.
//
// No setInterval and no MutationObserver. Every risky step is wrapped so a
// failure only leaves the plain theme behind and never breaks Spotify.
(function AppleMusic() {
  "use strict";

  const STORAGE_KEY = "am_theme_settings";
  const MAX_TRIES = 50;
  const RETRY_MS = 200;
  const SAMPLE = 16;
  const html = document.documentElement;
  // Where this file was loaded from (a Marketplace install: jsDelivr). Only
  // readable now, while the script is first running.
  const SELF = String(document.currentScript?.src || "").split("?")[0];

  /* ---------------------------------------------------------------- settings */

  // macOS accent colors (System Settings > Appearance), plus "" = the theme's own.
  const ACCENTS = [
    ["", "Automatic"],
    ["#FA243C", "Music red"],
    ["#FF375F", "Pink"],
    ["#FF9F0A", "Orange"],
    ["#FFD60A", "Yellow"],
    ["#32D74B", "Green"],
    ["#40C8E0", "Teal"],
    ["#0A84FF", "Blue"],
    ["#5E5CE6", "Indigo"],
    ["#BF5AF2", "Purple"],
    ["#8E8E93", "Graphite"],
  ];

  // color.ini's two schemes, so the Appearance setting can switch live without
  // "spicetify apply" (tests/check.js keeps these identical to color.ini).
  const SCHEMES = {
    dark: {
      "text": "FFFFFF",
      "subtext": "98989F",
      "main": "1C1C1E",
      "main-elevated": "2C2C2E",
      "highlight": "2C2C2E",
      "highlight-elevated": "3A3A3C",
      "sidebar": "1F1F1F",
      "player": "1F1F1F",
      "card": "2C2C2E",
      "shadow": "000000",
      "selected-row": "FFFFFF",
      "button": "FA243C",
      "button-active": "FF375F",
      "button-disabled": "48484A",
      "tab-active": "3A3A3C",
      "notification": "0A84FF",
      "notification-error": "FF453A",
      "misc": "8E8E93",
      "glass": "101012",
      "aura": "0C0C0E",
    },
    light: {
      "text": "1D1D1F",
      "subtext": "6E6E73",
      "main": "FFFFFF",
      "main-elevated": "F2F2F7",
      "highlight": "F2F2F7",
      "highlight-elevated": "E5E5EA",
      "sidebar": "F5F5F7",
      "player": "F5F5F7",
      "card": "F2F2F7",
      "shadow": "000000",
      "selected-row": "1D1D1F",
      "button": "FA243C",
      "button-active": "E31937",
      "button-disabled": "C7C7CC",
      "tab-active": "E5E5EA",
      "notification": "007AFF",
      "notification-error": "FF3B30",
      "misc": "8E8E93",
      "glass": "FFFFFF",
      "aura": "F5F5F7",
    },
  };
  const prefersLight = window.matchMedia?.("(prefers-color-scheme: light)");
  let appearanceStyle = null;
  let appliedAppearance = null;

  // def: default. options: allowed strings. min/max: numeric range.
  // css: the --am-* variable on <html> the value is written to (with unit, or
  // as a 0-1 fraction when pct is set). Everything else that is not a number
  // becomes a data-am-* attribute.
  const SCHEMA = {
    design: { def: "v2", options: ["v1", "v2"] }, // v1: classic. v2: Liquid Glass
    bar: { def: "top", options: ["top", "bottom"] },
    barTint: { def: 30, min: 0, max: 95, css: "--am-bar-alpha", pct: true },
    lcdWidth: { def: 560, min: 400, max: 800, css: "--am-lcd-w", unit: "px" },
    alwaysShowTime: { def: false },
    upNext: { def: true },
    winButtons: { def: true },
    trafficLights: { def: true },
    mesh: { def: true },
    auraStyle: { def: "apple", options: ["apple", "liquid", "web", "blobs"] },
    auraSource: { def: "video", options: ["video", "cover"] },
    auraSpeed: { def: 100, min: 0, max: 300 },
    calmPaused: { def: true },
    auraScale: { def: 100, min: 50, max: 200 },
    auraSoftness: { def: 50, min: 0, max: 100 },
    auraSaturation: { def: 100, min: 0, max: 200 },
    auraBrightness: { def: 100, min: 40, max: 160 },
    vignette: { def: 20, min: 0, max: 100 },
    quality: { def: "balanced", options: ["eco", "balanced", "high", "epic"] },
    glow: { def: 35, min: 0, max: 100 },
    depth: { def: true },
    blur: { def: true },
    animations: { def: true },
    blurStrength: { def: 20, min: 0, max: 40, css: "--am-blur-radius", unit: "px" },
    glass: { def: 20, min: 0, max: 95, css: "--am-glass-alpha", pct: true },
    sidebarTint: { def: 30, min: 0, max: 95, css: "--am-side-alpha", pct: true },
    radius: { def: 12, min: 0, max: 24, css: "--am-radius", unit: "px" },
    panelGap: { def: 8, min: 4, max: 16, css: "--am-gap", unit: "px" },
    outlines: { def: true },
    appearance: { def: "default", options: ["default", "dark", "light", "auto"] },
    dynamicColors: { def: true },
    accent: { def: "", options: ACCENTS.map(([hex]) => hex) },
    font: { def: "apple", options: ["apple", "spotify"] },
    stripes: { def: true },
    hideUpsell: { def: true },
    findLyrics: { def: false }, // asks lrclib.net about the playing song: opt-in
    countInstall: { def: false }, // nothing is sent until the user says yes
  };

  let tries = 0;
  let mesh = null;
  let aura = null;
  let lastCover = null; // the cover the aura shows, kept for a rebuild
  let face = "a";
  let palette = null;
  let currentUrl = null;
  let token = 0;
  let sampler = null;

  try {
    // Diagnostics stored by development builds of this theme.
    localStorage.removeItem("am_dump");
    localStorage.removeItem("am_debug_dom");
  } catch {
    // storage blocked: nothing to clear
  }

  const settings = loadSettings();
  applySettings(); // before Spotify renders, so there is no layout flash

  function sanitize(spec, v) {
    if (spec.options) return spec.options.includes(v) ? v : spec.def;
    if (typeof spec.def === "boolean") return typeof v === "boolean" ? v : spec.def;
    return Number.isFinite(v) ? clamp(Math.round(v), spec.min, spec.max) : spec.def;
  }

  function loadSettings() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch {
      // corrupt value: fall back to defaults
    }
    const out = {};
    for (const [key, spec] of Object.entries(SCHEMA)) out[key] = sanitize(spec, saved[key]);
    return out;
  }

  function applySettings() {
    for (const [key, spec] of Object.entries(SCHEMA)) {
      const v = settings[key];
      if (spec.css) html.style.setProperty(spec.css, spec.pct ? String(v / 100) : v + spec.unit);
      else if (typeof v !== "number" && key !== "accent") html.dataset["am" + key[0].toUpperCase() + key.slice(1)] = String(v);
    }
    // Liquid Glass has one place for the player, a capsule over the bottom of
    // the page: the classic design's top-bar rules must not apply to it.
    if (settings.design === "v2") html.dataset.amBar = "bottom";
    if (settings.accent) html.style.setProperty("--am-custom-accent-rgb", hexToRgb(settings.accent));
    else html.style.removeProperty("--am-custom-accent-rgb");
    // The CSS blobs follow the speed too: longer loops, or paused at 0%.
    html.style.setProperty("--am-aura-time", String(settings.auraSpeed ? 100 / settings.auraSpeed : 1));
    html.dataset.amAuraStill = String(!settings.auraSpeed);
    applyAppearance();
    // Epic runs on its own WebGL context (WebGL 2, the fast GPU): rebuild.
    if (aura && aura.epic !== (settings.quality === "epic")) rebuildAura();
    aura?.configure();
  }

  function rebuildAura() {
    aura.destroy();
    try {
      aura = createAura(mesh);
    } catch {
      aura = null;
    }
    if (!aura) {
      delete mesh.dataset.renderer; // the CSS blobs take over
      return;
    }
    aura.setScheme(html.dataset.amScheme === "light");
    aura.setCover(lastCover);
    syncPlaying();
  }

  // Appearance: "default" leaves the scheme Spicetify applied from color.ini;
  // dark / light inject that scheme's --spice-* colors; auto follows the OS.
  function applyAppearance() {
    const pick = settings.appearance === "auto" ? (prefersLight?.matches ? "light" : "dark") : settings.appearance;
    if (pick === appliedAppearance) return;
    appliedAppearance = pick;
    if (pick === "default") {
      appearanceStyle?.remove();
      appearanceStyle = null;
    } else {
      if (!appearanceStyle) {
        appearanceStyle = document.createElement("style");
        appearanceStyle.id = "am-appearance";
        (document.head || html).appendChild(appearanceStyle);
      }
      // :root:root outranks Spicetify's own :root rule in colors.css.
      const vars = Object.entries(SCHEMES[pick]).map(([k, hex]) => `--spice-${k}: #${hex}; --spice-rgb-${k}: ${hexToRgb("#" + hex)};`);
      appearanceStyle.textContent = `:root:root { ${vars.join(" ")} }`;
    }
    // The theme's own tokens, the accent clamp and the aura follow --spice-main.
    if (syncScheme()) {
      if (palette) applyAccent(palette.accent);
      aura?.setScheme(html.dataset.amScheme === "light");
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // storage full or blocked: still applies for this session
    }
    applySettings();
  }

  /* -------------------------------------------------------------------- boot */

  function boot() {
    if (!window.Spicetify?.Player?.addEventListener || !document.body) {
      if (++tries < MAX_TRIES) setTimeout(boot, RETRY_MS);
      return;
    }
    try {
      init();
    } catch {
      // Without the dynamic parts the theme is still complete.
    }
  }

  function init() {
    // Marketplace and a manual install can both inject this file.
    if (document.getElementById("am-mesh-bg")) return;

    mesh = document.createElement("div");
    mesh.id = "am-mesh-bg";
    mesh.setAttribute("aria-hidden", "true");
    for (let i = 1; i <= 4; i++) {
      const orb = document.createElement("div");
      orb.className = `am-orb am-orb-${i}`;
      mesh.appendChild(orb);
    }
    // First child of <body>: same z-index as #main but earlier in the tree,
    // so it paints underneath the whole app.
    document.body.prepend(mesh);
    try {
      aura = createAura(mesh);
    } catch {
      aura = null; // no WebGL or a driver refused the shader: CSS blobs remain
    }
    if (mesh.isConnected) {
      console.info(`[AppleMusic] Aura initialized${settings.mesh ? "" : " (hidden: Animated background is off)"}`);
    }

    prefersLight?.addEventListener?.("change", () => {
      appliedAppearance = null;
      applyAppearance();
    });

    const syncHidden = () => {
      html.dataset.amHidden = String(document.hidden);
    };
    syncHidden();
    document.addEventListener("visibilitychange", () => {
      syncHidden();
      checkForUpdate();
    });

    if (Spicetify.Menu?.Item) {
      new Spicetify.Menu.Item("AppleMusic Settings", false, openSettings).register();
    }

    update();
    Spicetify.Player.addEventListener("songchange", () => {
      update();
      syncLyrics();
      checkForUpdate();
      watchUpNext();
      easeCover();
      watchSidebar();
      mountVolume();
      mountTrafficLights(); // Spotify may have redrawn its top bar
    });
    fadePages();
    try {
      Spicetify.Platform?.History?.listen?.(() => syncLyrics());
    } catch {
      // no router: the click check below still notices the lyrics view
    }
    // The full-width lyrics view opens from a button, without a page change:
    // after a click, see whether a lyrics view appeared or went away.
    document.addEventListener("click", () => {
      if (settings.findLyrics) setTimeout(lyricsViewChanged, 400);
    });
    syncLyrics(40); // Spotify may reopen on its lyrics page: that takes a while
    Spicetify.Player.addEventListener("onplaypause", () => {
      syncPlaying();
      watchUpNext();
    });
    watchUpNext();
    fitWindowButtons();
    watchSidebar();
    mountVolume();
    mountTrafficLights();
    setTimeout(fitWindowButtons, 4000); // once Spotify has laid its panels out
    waitForTrack();
    setTimeout(startInstallCount, 3000); // once the app is on screen
    setTimeout(showNews, 4000);
    setTimeout(checkForUpdate, 5000); // notes the version this launch loaded
  }

  // Shows a theme <dialog> in the browser's top layer: always centered, above
  // everything, untouched by Spotify's layout; focusing it never scrolls the app.
  function openDialog(card, focus) {
    document.body.appendChild(card);
    try {
      card.showModal();
    } catch {
      card.setAttribute("open", ""); // no showModal: still shown, fixed in place by user.css
    }
    focus.focus?.({ preventScroll: true });
  }

  /* -------------------------------------------------------------- what's new */

  // Shown once after an update that is worth a word: a small card in the
  // corner, not a dialog. Bump NEWS to show the card again for a later update.
  // Someone installing the theme for the first time has nothing to compare
  // with, so they get no card: the version is just remembered.
  const NEWS = "2.0";
  const NEWS_KEY = "am_news_seen";
  const NEWS_LINES = [
    "Liquid Glass (v2): floating glass panels and a capsule player at the bottom of the page.",
    "Classic (v1) is still here. Switch between the two any time in AppleMusic Settings.",
    "Updated for the latest Spotify and Spicetify, with glass tiles on Home.",
  ];

  function showNews() {
    try {
      if (localStorage.getItem(NEWS_KEY) === NEWS || document.getElementById("am-news")) return;
      const seen = () => localStorage.setItem(NEWS_KEY, NEWS);
      if (!localStorage.getItem(STORAGE_KEY) && !localStorage.getItem(ASKED_KEY)) return seen();
      const card = el("div", "am-news");
      card.id = "am-news";
      card.setAttribute("role", "status");
      const list = el("ul", "am-news-list");
      for (const line of NEWS_LINES) list.appendChild(el("li", "", line));
      const other = settings.design === "v2" ? "v1" : "v2";
      const swap = el("button", "am-consent-deny", other === "v1" ? "Use Classic" : "Use Liquid Glass");
      const ok = el("button", "am-consent-allow", "Got It");
      swap.type = ok.type = "button";
      const buttons = el("div", "am-consent-buttons");
      buttons.append(swap, ok);
      card.append(el("p", "am-news-label", "What\u2019s New"), el("h2", "am-news-title", "A new look: Liquid Glass"), list, buttons);
      const close = () => {
        card.remove();
        try {
          seen();
        } catch {
          // storage blocked: the card comes back next launch
        }
      };
      swap.addEventListener("click", () => {
        set("design", other);
        close();
      });
      ok.addEventListener("click", close);
      document.body.appendChild(card);
    } catch {
      // storage blocked: no card
    }
  }

  /* ----------------------------------------------------------------- updates */

  // Marketplace installs load theme.js and user.css from jsDelivr at every
  // launch, so a restart is all an update needs. While Spotify stays open, the
  // same two files are re-read (at most every 30 minutes, on a song change or
  // when the window comes back) and compared with what this launch loaded.
  // A change must be seen twice, a minute apart, so a CDN still switching
  // between versions can't raise a false prompt. Manual installs never check.
  const UPDATE_FILES = /^https:\/\/cdn\.jsdelivr\.[a-z]+\/gh\/RealIcy\/spicetify-apple-theme@[^/]+\/theme\.js$/.test(SELF)
    ? [SELF, SELF.slice(0, -"theme.js".length) + "user.css"]
    : null;
  const UPDATE_EVERY = 30 * 60 * 1000;
  let loadedSig = null; // the files as this launch got them
  let seenSig = null; // a different version, waiting to be confirmed
  let skippedSig = null; // the version the user answered "Later" to
  let lastCheck = 0;

  async function updateSignature() {
    let sig = "";
    for (const url of UPDATE_FILES) {
      const res = await fetch(url + "?time=" + Date.now(), { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
      if (!res.ok) throw new Error("unavailable");
      const text = await res.text();
      let hash = 0;
      for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
      sig += text.length + ":" + hash + ";";
    }
    return sig;
  }

  function checkForUpdate(confirming) {
    try {
      if (!UPDATE_FILES || document.hidden) return;
      const now = Date.now();
      if (confirming !== true && now - lastCheck < UPDATE_EVERY) return;
      lastCheck = now;
      updateSignature()
        .then((sig) => {
          if (!loadedSig) loadedSig = sig;
          else if (sig === loadedSig || sig === skippedSig) seenSig = null;
          else if (sig === seenSig) askUpdate(sig);
          else {
            seenSig = sig;
            setTimeout(() => checkForUpdate(true), 60000);
          }
        })
        .catch(() => {
          // offline or the CDN is busy: the next check tries again
        });
    } catch {
      // no fetch: no update prompts
    }
  }

  function askUpdate(sig) {
    if (document.getElementById("am-update")) return;
    const card = el("dialog", "am-consent");
    card.id = "am-update";
    card.setAttribute("aria-labelledby", "am-update-title");
    const title = el("h2", "am-consent-title", "Update Available");
    title.id = "am-update-title";
    const text = el("p", "am-consent-text", "A new version of the theme is ready. Restart Spotify's window to get it. Your music stops for a moment and your queue is kept.");
    const later = el("button", "am-consent-deny", "Later");
    const restart = el("button", "am-consent-allow", "Restart Now");
    later.type = restart.type = "button";
    const buttons = el("div", "am-consent-buttons");
    buttons.append(later, restart);
    card.append(title, text, buttons);
    const dismiss = () => {
      skippedSig = sig; // not asked again for this version until the next launch
      card.close?.();
      card.remove();
    };
    card.addEventListener("cancel", (e) => {
      e.preventDefault();
      dismiss();
    });
    later.addEventListener("click", dismiss);
    restart.addEventListener("click", () => location.reload());
    openDialog(card, restart);
  }

  /* ----------------------------------------------------------------- up next */

  // A few seconds before a song ends, Spotify's own notification (restyled in
  // user.css) shows what plays next: cover, title, artist and album. One
  // timer sleeps until that moment; it wakes at least every 30 s, so a seek
  // or a pause is picked up even on Spotify versions that send no event.
  const UP_NEXT_MS = 10000; // how long before the end
  let upNextTimer = 0;
  let upNextShown = ""; // "current > next" of the last notification

  function watchUpNext() {
    clearTimeout(upNextTimer);
    if (!settings.upNext) return;
    let wait = 30000;
    try {
      const state = playerState();
      if (state && !state.isPaused && state.duration > 3 * UP_NEXT_MS) {
        const left = state.duration - (Date.now() - state.timestamp) - state.positionAsOfTimestamp;
        if (left > UP_NEXT_MS) wait = Math.min(wait, left - UP_NEXT_MS);
        else if (left > 0) showUpNext(state);
      }
    } catch {
      // no player state: look again later
    }
    upNextTimer = setTimeout(watchUpNext, wait);
  }

  function showUpNext(state) {
    const next = state.nextItems?.[0];
    const key = state.item?.uri + " > " + next?.uri;
    if (!next?.name || next.uri === state.item?.uri || key === upNextShown) return;
    if (!Spicetify.showNotification || !Spicetify.React?.createElement) return;
    upNextShown = key;
    const h = Spicetify.React.createElement; // names only ever go in as text
    const cover = imageUrl(next.images?.[0]?.url);
    const artists = (next.artists || []).map((a) => a?.name).filter(Boolean).join(", ");
    const album = next.album?.name && next.album.name !== next.name ? next.album.name : "";
    const by = [artists, album].filter(Boolean).join(" " + String.fromCharCode(8212) + " ");
    Spicetify.showNotification(
      h("div", { className: "am-toast" },
        cover ? h("img", { className: "am-toast-art", src: cover, alt: "" }) : null,
        h("div", { className: "am-toast-text" },
          h("div", { className: "am-toast-label" }, "Up Next"),
          h("div", { className: "am-toast-title" }, next.name),
          by ? h("div", { className: "am-toast-by" }, by) : null)),
      false,
      6000,
    );
  }

  /* ---------------------------------------------------------- window buttons */

  // Windows draws minimize / maximize / close itself, above the page, on a
  // strip of 53% black (135 x 40 px, not scaled by the zoom level). The page
  // can't restyle or remove them, but it can cancel the strip: an element
  // under it brightens what is behind by the inverse (x2.12, user.css), so the
  // buttons sit directly on the player bar's glass. Dark appearance only: on
  // a light bar the strip is what keeps the white glyphs readable.
  const onWindows = () => typeof navigator !== "undefined" && String(navigator.platform || navigator.userAgent).includes("Win");

  function fitWindowButtons() {
    try {
      // Notification banners drop in under the top bars, wherever those end.
      const top = document.querySelector(".Root__main-view")?.getBoundingClientRect?.().top;
      if (top > 0) html.style.setProperty("--am-banner-top", Math.round(top) + "px");
      if (!onWindows()) return;
      let patch = document.getElementById("am-winctl");
      if (!patch) {
        patch = el("div");
        patch.id = "am-winctl";
        patch.setAttribute("aria-hidden", "true");
        document.body.appendChild(patch);
        window.addEventListener?.("resize", fitWindowButtons); // zooming resizes too
        window.addEventListener?.("resize", () => setTimeout(syncNativeButtons, 1000)); // after Spotify re-sets its title bar on zoom
      }
      const zoom = innerWidth / (outerWidth || innerWidth); // CSS px per window px
      patch.style.setProperty("--am-winctl-w", 135 * zoom + "px");
      patch.style.setProperty("--am-winctl-h", 40 * zoom + "px");
      syncNativeButtons();
    } catch {
      // the buttons keep their strip
    }
  }

  // Going to another page cross-fades: the old page fades out as the new one
  // fades up. Spotify swaps pages in one step, so there is nothing left to
  // fade out by the time CSS could see it; instead the browser's own view
  // transition takes a picture of the page area first, lets Spotify navigate,
  // and blends the two. Only the page area takes part (the bars, sidebars and
  // background stay live), and only for the length of the fade. Whatever goes
  // wrong, the navigation itself always happens, exactly once.
  // Never on a Spicy Lyrics page, never with reduced motion.
  let fadeTries = 0;
  function fadePages() {
    try {
      if (typeof document.startViewTransition !== "function") return;
      const history = Spicetify.Platform?.History;
      if (!history) {
        if (++fadeTries < 40) setTimeout(fadePages, 500); // Spotify's router comes up after the theme
        return;
      }
      const path = (to) => String(typeof to === "string" ? to : to?.pathname || "").split("?")[0];
      let busy = false;
      for (const name of ["push", "goBack", "goForward"]) {
        const original = history[name];
        if (typeof original !== "function") continue;
        history[name] = function (...args) {
          let went = false;
          let result;
          const go = () => {
            if (!went) {
              went = true;
              result = original.apply(this, args);
            }
            return result;
          };
          try {
            const here = path(history.location);
            const there = name === "push" ? path(args[0]) : "";
            const skip =
              busy ||
              !settings.animations ||
              document.hidden ||
              window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ||
              (name === "push" && (!there || there === here || (here.startsWith("/search") && there.startsWith("/search")))) ||
              /spicy/i.test(here + there) ||
              document.querySelector(".Root__main-view #SpicyLyricsPage"); // its page, not its card beside it
            if (skip) return go();
            busy = true;
            html.dataset.amPageFade = "true";
            const end = () => {
              busy = false;
              delete html.dataset.amPageFade;
            };
            const transition = document.startViewTransition(() => {
              go(); // the new page is shown live, so there is nothing to wait for
            });
            Promise.resolve(transition?.finished).then(end, end);
            setTimeout(end, 1500); // whatever happens, the page area is released
            return undefined; // the navigation happens inside the transition
          } catch {
            busy = false;
            delete html.dataset.amPageFade;
            return go();
          }
        };
      }
    } catch {
      // pages simply swap
    }
  }

  // Liquid Glass moves the profile button to the top of Your Library, which
  // CSS can't place by itself: the top bar and the library are siblings. So
  // the library's left edge and width are written to <html> whenever it is
  // resized, with whether it is wide enough to hold the buttons (they grow as
  // Spotify is zoomed out; collapsed, it never is).
  let sideSeen = null;
  let sideTries = 0;
  function watchSidebar() {
    try {
      if (typeof ResizeObserver !== "function") return;
      const bar = document.querySelector(".Root__nav-bar");
      if (!bar) {
        if (++sideTries < 40) setTimeout(watchSidebar, 500); // Spotify is still drawing its panels
        return;
      }
      if (bar === sideSeen) return;
      sideSeen = bar;
      const fit = () => {
        const box = bar.getBoundingClientRect();
        html.style.setProperty("--am-side-x", box.left + "px");
        html.style.setProperty("--am-side-w", box.width + "px");
        const zoomOut = innerWidth / (outerWidth || innerWidth); // the buttons are this much bigger in CSS px
        html.dataset.amSide = box.width >= 170 * zoomOut + 24 ? "wide" : "narrow";
      };
      new ResizeObserver(fit).observe(bar);
      fit();
    } catch {
      // no measurement: the top bar stays as Spotify lays it out
    }
  }

  // Liquid Glass's volume slider: a pill that rises above the speaker button
  // (user.css shows it while the pointer or the keyboard is on the volume
  // control). It is the theme's own element: Spotify's bar only works
  // sideways, and the hidden input it keeps for the keyboard moves in tenths
  // and is redrawn by Spotify mid-drag. Here the level follows the pointer
  // exactly and the fill glides to it; Spotify hears of it at most once a
  // frame. Spotify's own input is left alone, for keys and screen readers.
  let volumeTries = 0;
  let volumeShow = null; // shows a level on the slider that is mounted now
  let volumeHeard = false;
  function mountVolume() {
    try {
      const bar = document.querySelector(".main-nowPlayingBar-volumeBar");
      const api = Spicetify.Platform?.PlaybackAPI;
      if (!bar || typeof api?.setVolume !== "function") {
        if (++volumeTries < 40) setTimeout(mountVolume, 500); // the player bar is not drawn yet
        return;
      }
      if (bar.querySelector(".am-volume")) return;
      const pop = el("div", "am-volume");
      pop.setAttribute("aria-hidden", "true");
      const track = el("div", "am-volume-track");
      const fill = el("div", "am-volume-fill");
      track.appendChild(fill);
      pop.appendChild(track);
      let dragging = false;
      let level = 0;
      let sent = -1;
      let queued = false;
      const show = (v) => {
        level = clamp(v, 0, 1);
        fill.style.transform = `scaleY(${level})`;
      };
      const read = () => {
        Promise.resolve(api.getVolume?.())
          .then((v) => {
            if (!dragging && v >= 0) show(v);
          })
          .catch(() => {
            // the slider keeps the last level it knew
          });
      };
      const send = () => {
        queued = false;
        if (level === sent) return;
        sent = level;
        api.setVolume(level);
      };
      const follow = (e) => {
        const box = track.getBoundingClientRect();
        show(1 - (e.clientY - box.top) / (box.height || 1));
        if (queued) return;
        queued = true;
        requestAnimationFrame(send);
      };
      const stop = () => {
        if (!dragging) return;
        dragging = false;
        delete pop.dataset.drag;
        send(); // the level it was let go at, whatever the last frame sent
      };
      pop.addEventListener("pointerdown", (e) => {
        dragging = true;
        pop.dataset.drag = "true";
        try {
          pop.setPointerCapture(e.pointerId); // keeps following outside the pill
        } catch {
          // no capture: it follows while the pointer stays on the pill
        }
        e.preventDefault?.();
        follow(e);
      });
      pop.addEventListener("pointermove", (e) => {
        if (dragging) follow(e);
      });
      pop.addEventListener("pointerup", stop);
      pop.addEventListener("pointercancel", stop);
      bar.addEventListener("pointerenter", read);
      bar.addEventListener("focusin", read);
      volumeShow = (v) => {
        if (!dragging && v >= 0) show(v);
      };
      if (!volumeHeard) {
        volumeHeard = true;
        // Volume keys, the mute button, another device: Spotify says so.
        api.getEvents?.()?.addListener?.("volume", (e) => volumeShow?.(e?.data?.volume));
      }
      bar.appendChild(pop);
      read();
    } catch {
      // no slider: the speaker button still mutes
    }
  }

  // The Now Playing panel swaps its cover in place, which CSS can't see, so
  // the new one is eased in from here. Opacity and scale only.
  function easeCover() {
    try {
      if (!settings.animations || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
      document
        .querySelector(".main-nowPlayingView-coverArtContainer")
        ?.animate?.([{ opacity: 0.35, scale: "0.96" }, { opacity: 1, scale: "1" }], { duration: 450, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    } catch {
      // the cover simply swaps
    }
  }

  /* ---------------------------------------------------------- traffic lights */

  // Windows only: zoom, minimize and close as a Mac window's three circles,
  // at the top right in place of Windows' own buttons. They drive Spotify's
  // own window service (the one its mini player uses), and Windows' buttons
  // are hidden through Spotify's own "buttons visibility" call, both reached
  // over the app's internal transport. Order of safety: the circles are added
  // only once the window service has answered, and Windows' buttons are
  // hidden only once the circles are on screen. If anything is missing,
  // Windows' own buttons simply stay. Hiding lasts until Spotify restarts.
  const WINDOW_SERVICE = "spotify.desktop.window_state_esperanto.proto.DesktopWindowState";
  const UI_SERVICE = "spotify.desktop.update_ui_esperanto.proto.DesktopUpdateUi";
  const WINDOW_NORMAL = 1;
  const WINDOW_MAXIMIZED = 2;
  const WINDOW_MINIMIZED = 3;
  let windowTransport = null;
  let lightsPending = false;
  let lightsTries = 0;

  // The service speaks protobuf: a state is the two bytes [field 1, value].
  function windowCall(method, state) {
    return windowTransport.callSingle({ service: WINDOW_SERVICE, method, payload: state ? new Uint8Array([8, state]) : new Uint8Array(0) });
  }

  // Windows' own buttons show exactly when the circles don't. Called again
  // after a resize or a song change, since leaving fullscreen brings them back.
  function syncNativeButtons() {
    try {
      if (!windowTransport) return;
      const circles = settings.trafficLights && !!document.getElementById("am-lights")?.isConnected;
      html.dataset.amLights = circles ? "on" : "off";
      // Hidden or not, Windows' buttons keep catching clicks over the whole
      // title bar height (yellow landed on the invisible close button), so
      // that height is shrunk to 1 px under the circles. Spotify's own value
      // is 64 CSS px, given in window px. Dragging the bar is unaffected.
      const height = circles ? 1 : Math.round((64 * (outerWidth || innerWidth)) / innerWidth) || 64;
      windowTransport
        .callSingle({ service: UI_SERVICE, method: "UpdateTitlebarHeight", payload: new Uint8Array(height < 128 ? [8, height] : [8, (height & 127) | 128, height >> 7]) })
        .catch(() => {});
      windowTransport
        .callSingle({ service: UI_SERVICE, method: "SetButtonsVisibility", payload: circles ? new Uint8Array(0) : new Uint8Array([8, 1]) })
        .catch(() => {
          delete html.dataset.amLights; // can't be hidden: the circles step aside
        });
    } catch {
      // Windows' own buttons stay as they are
    }
  }

  async function mountTrafficLights() {
    try {
      if (lightsPending || !onWindows()) return;
      if (document.getElementById("am-lights")) return syncNativeButtons();
      const nav = document.querySelector(".Root__globalNav");
      if (!nav) {
        if (++lightsTries < 40) setTimeout(mountTrafficLights, 500); // Spotify is still drawing its top bar
        return;
      }
      lightsPending = true;
      if (!windowTransport) {
        const registry = Spicetify.Platform?.Registry;
        let transport = null;
        for (const key of registry?._map?.keys?.() || []) {
          if (key?.description === "EsperantoTransport") transport = registry.resolve(key);
        }
        if (typeof transport?.callSingle !== "function") return;
        await transport.callSingle({ service: WINDOW_SERVICE, method: "GetWindowState", payload: new Uint8Array(0) }); // it answers: safe to offer
        windowTransport = transport;
      }
      const group = el("div");
      group.id = "am-lights";
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "Window");
      const light = (name, label, action) => {
        const b = el("button", "am-light am-light-" + name);
        b.type = "button";
        b.setAttribute("aria-label", label);
        b.setAttribute("title", label);
        b.addEventListener("click", () => {
          Promise.resolve()
            .then(action)
            .catch(() => {
              // the window service refused: Windows' own buttons still work
            });
        });
        group.appendChild(b);
      };
      // Mac colors, with close kept in the corner where Windows users reach for it.
      light("zoom", "Zoom", async () => {
        const now = await windowCall("GetWindowState");
        await windowCall("SetWindowState", now?.[1] === WINDOW_MAXIMIZED ? WINDOW_NORMAL : WINDOW_MAXIMIZED);
      });
      light("minimize", "Minimize", () => windowCall("SetWindowState", WINDOW_MINIMIZED));
      light("close", "Close", () => windowCall("CloseWindow"));
      nav.appendChild(group);
      syncNativeButtons();
    } catch {
      // no window service: no traffic lights
    } finally {
      lightsPending = false;
    }
  }

  /* ---------------------------------------------------------- missing lyrics */

  // Opt-in ("Find missing lyrics"). On Spotify's own lyrics views, when Spotify
  // shows no lyrics for the song, it is looked up on LRCLIB (the free, open
  // database Lyrics Plus also uses) and shown in place, line-synced where
  // LRCLIB has timing. The request carries the song's title,
  // artist, album and length, and nothing else. Spicy Lyrics and Lyrics Plus
  // have their own pages and are never touched.
  let lyrics = null; // what is mounted: { host, root, nodes, lines, active, timer }
  let lyricsToken = 0;
  let lyricsCache = null; // { uri, found }: the last lookup
  let lyricsSeen = null; // the lyrics view the last lookup was made for

  // Spotify's lyrics views carry their colors as inline variables: the one
  // stable hook they have. The full-width view wins over the page behind it.
  const LYRICS_VARS = ' [style*="--lyrics-color-active"]';
  const NATIVE_LINE = ".lyrics-lyricsContent-text"; // a line of Spotify's own lyrics
  function lyricsView() {
    return document.querySelector(".Root__cinema-view" + LYRICS_VARS) || document.querySelector(".Root__main-view" + LYRICS_VARS);
  }

  function lyricsViewChanged() {
    try {
      if (lyricsView() !== lyricsSeen) syncLyrics();
    } catch {
      // Spotify's view stays as it is
    }
  }

  function syncLyrics(tries) {
    try {
      const t = ++lyricsToken;
      clearLyrics();
      lyricsSeen = null;
      if (settings.findLyrics) awaitLyricsView(t, tries > 0 ? tries : 8);
    } catch {
      // Spotify's view stays as it is
    }
  }

  // Nothing is looked up unless a lyrics view is open. After a page or song
  // change it may still be rendering, so look a few times (2 s by default).
  function awaitLyricsView(t, tries) {
    if (t !== lyricsToken) return;
    const host = lyricsView();
    if (!host) {
      if (tries > 1) setTimeout(() => awaitLyricsView(t, tries - 1), 250);
      return;
    }
    lyricsSeen = host;
    // Spotify's own lyrics arrive a moment after the view does: give them
    // 1.5 s, and look the song up only if there are still none.
    setTimeout(() => {
      try {
        if (t !== lyricsToken || !host.isConnected || host.querySelector(NATIVE_LINE)) return;
        const item = Spicetify.Player.data?.item;
        if (!String(item?.uri).startsWith("spotify:track:")) return;
        const lookup = lyricsCache?.uri === item.uri ? Promise.resolve(lyricsCache.found) : findLyrics(item);
        lookup
          .then((found) => {
            lyricsCache = { uri: item.uri, found };
            if (found && t === lyricsToken && host.isConnected && !host.querySelector(NATIVE_LINE)) mountLyrics(found, host);
          })
          .catch(() => {
            // offline or LRCLIB is down: Spotify's view stays as it is
          });
      } catch {
        // Spotify's view stays as it is
      }
    }, 1500);
  }

  async function findLyrics(item) {
    const meta = item.metadata || {};
    const query = new URLSearchParams({
      track_name: meta.title || "",
      artist_name: meta.artist_name || "",
      album_name: meta.album_title || "",
      duration: String(Math.round(Number(meta.duration) / 1000) || 0),
    });
    const res = await fetch("https://lrclib.net/api/get?" + query, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok) return null;
    const body = await res.json();
    const synced = parseLrc(body?.syncedLyrics);
    if (synced.length) return { synced: true, lines: synced };
    if (typeof body?.plainLyrics !== "string" || !body.plainLyrics.trim()) return null;
    return { synced: false, lines: body.plainLyrics.split("\n").map((text) => ({ t: 0, text: text.trim() })) };
  }

  // "[01:23.45] words" lines into [{ t: milliseconds, text }].
  const LRC_LINE = /^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/;
  function parseLrc(lrc) {
    const out = [];
    for (const line of typeof lrc === "string" ? lrc.split("\n") : []) {
      const m = LRC_LINE.exec(line.trim());
      if (m) out.push({ t: (Number(m[1]) * 60 + Number(m[2])) * 1000, text: m[3].trim() });
    }
    return out;
  }

  function mountLyrics(found, host) {
    const root = el("div", "am-lyrics");
    root.dataset.synced = String(found.synced);
    root.setAttribute("dir", "auto"); // right-to-left lyrics line up on the right
    const nodes = found.lines.map((line) => {
      // Text only ever goes in as textContent. An empty line is a musical break.
      const node = el(found.synced ? "button" : "p", "am-lyrics-line", line.text || String.fromCharCode(9834));
      if (found.synced) {
        node.type = "button";
        node.addEventListener("click", () => {
          (Spicetify.Player.origin || Spicetify.Platform.PlayerAPI).seekTo(line.t);
          setTimeout(lyricsTick, 150);
        });
      }
      root.appendChild(node);
      return node;
    });
    root.appendChild(el("p", "am-lyrics-credit", "Lyrics from LRCLIB"));
    for (const child of host.children) child.setAttribute("data-am-covered", ""); // user.css removes Spotify's "no lyrics" message
    host.dataset.amLyrics = "true";
    host.appendChild(root);
    host.scrollIntoView?.({ block: "start" }); // Spotify's page may have been left scrolled
    lyrics = { host, root, nodes, lines: found.lines, active: -1, timer: 0 };
    if (found.synced) lyricsTick();
  }

  function clearLyrics() {
    if (!lyrics) return;
    clearTimeout(lyrics.timer);
    lyrics.root.remove();
    for (const child of lyrics.host.children) child.removeAttribute("data-am-covered");
    delete lyrics.host.dataset.amLyrics;
    lyrics = null;
  }

  // Lights the line being sung and centers it, then sleeps until the next
  // line is due (one timer, only while lyrics are shown). It wakes at least
  // once a second, so a seek or a pause is picked up without an event.
  function lyricsTick() {
    if (!lyrics) return;
    clearTimeout(lyrics.timer);
    let wait = 1000;
    try {
      // Spotify redrew the view, or its own lyrics turned up after all.
      if (!lyrics.root.isConnected || lyrics.host.querySelector(NATIVE_LINE)) return clearLyrics();
      const state = playerState();
      const now = state ? (state.isPaused ? 0 : Date.now() - state.timestamp) + state.positionAsOfTimestamp : 0;
      let index = -1;
      while (index + 1 < lyrics.lines.length && lyrics.lines[index + 1].t <= now) index++;
      const next = lyrics.lines[index + 1];
      if (next && state && !state.isPaused) wait = clamp(next.t - now, 30, 1000);
      if (index !== lyrics.active) {
        const before = lyrics.nodes[lyrics.active];
        const node = lyrics.nodes[index];
        if (before) delete before.dataset.active;
        lyrics.active = index;
        if (node) {
          node.dataset.active = "true";
          const still = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
          lyrics.root.scrollTo?.({ top: node.offsetTop - (lyrics.root.clientHeight - node.offsetHeight) / 2, behavior: still ? "auto" : "smooth" });
        }
      }
    } catch {
      // a missed tick: the next one catches up
    }
    lyrics.timer = setTimeout(lyricsTick, wait);
  }

  /* ----------------------------------------------------------- install count */

  // So the author can show how many people use the theme. Nothing is sent
  // until the user answers a one-time question; if they allow it, Spotify
  // sends one empty "installed" request, once per computer. It carries no
  // data. The server uses only the connection's address, scrambled with a
  // secret key and deleted within a day, so one connection can't fake many
  // installs (analytics/worker.js, PRIVACY.md). While INSTALL_URL is the
  // placeholder, there is no question and nothing is sent.
  const INSTALL_URL = "https://applemusic-installs.realicy.workers.dev/install";
  const PRIVACY_URL = "https://github.com/RealIcy/spicetify-apple-theme/blob/main/PRIVACY.md";
  const COUNTED_KEY = "am_install_counted";
  const ASKED_KEY = "am_install_asked";

  const installCountReady = () => !INSTALL_URL.includes("YOUR-SUBDOMAIN");

  function startInstallCount() {
    try {
      if (!installCountReady()) return;
      if (localStorage.getItem(ASKED_KEY)) countInstall();
      else askInstallConsent();
    } catch {
      // storage blocked: ask nothing, send nothing
    }
  }

  // The one-time question, in the theme's own style. A native <dialog> opened
  // with showModal() sits in the browser's top layer: always centered in the
  // window, above everything, untouched by Spotify's layout, and focusing it
  // never scrolls the app. Escape ("cancel") means Don't Allow.
  function askInstallConsent() {
    if (document.getElementById("am-consent")) return;
    const card = el("dialog", "am-consent");
    card.id = "am-consent";
    card.setAttribute("aria-labelledby", "am-consent-title");
    const title = el("h2", "am-consent-title", "Count this install?");
    title.id = "am-consent-title";
    const intro = el("p", "am-consent-text", "The theme's creator would like to know how many people use AppleMusic. If you allow it, Spotify sends one empty \u201Cinstalled\u201D signal, once.");
    const list = el("ul", "am-consent-list");
    for (const line of [
      "Nothing about you is sent: no name, Spotify account, songs or settings.",
      "To stop fake installs, the server turns your internet address into a scrambled code that can't be reversed, and deletes it within a day. The address itself is never stored.",
      "All that's kept is how many installs there were each day.",
    ]) {
      list.appendChild(el("li", "", line));
    }
    const note = el("p", "am-consent-note", "You can change this anytime in AppleMusic Settings \u2192 Privacy. ");
    const link = el("a", "am-consent-link", "Privacy policy");
    link.href = PRIVACY_URL;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    note.appendChild(link);
    const deny = el("button", "am-consent-deny", "Don't Allow");
    const allow = el("button", "am-consent-allow", "Allow");
    deny.type = allow.type = "button";
    const buttons = el("div", "am-consent-buttons");
    buttons.append(deny, allow);
    card.append(title, intro, list, note, buttons);

    card.addEventListener("cancel", (e) => {
      e.preventDefault(); // we close it ourselves, after saving the answer
      set("countInstall", false);
    });
    deny.addEventListener("click", () => set("countInstall", false));
    allow.addEventListener("click", () => set("countInstall", true));
    openDialog(card, allow);
  }

  // Any answer (the question, or the Settings switch) counts as answered.
  function answerInstallCount() {
    const dialog = document.getElementById("am-consent");
    if (dialog) {
      dialog.close?.();
      dialog.remove();
    }
    try {
      localStorage.setItem(ASKED_KEY, "1");
    } catch {
      // storage blocked: nothing is sent anyway
    }
    countInstall();
  }

  function countInstall() {
    try {
      if (!settings.countInstall || !installCountReady() || !localStorage.getItem(ASKED_KEY) || localStorage.getItem(COUNTED_KEY)) return;
      fetch(INSTALL_URL, { method: "POST", credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" })
        .then((res) => {
          if (res.ok) localStorage.setItem(COUNTED_KEY, "1"); // counted: never again on this computer
        })
        .catch(() => {
          // offline or blocked: try again next launch
        });
    } catch {
      // no fetch or storage: skip
    }
  }

  // Calm when paused: the aura eases to a slow drift (CSS blobs stop).
  function syncPlaying() {
    let playing = true;
    try {
      playing = Spicetify.Player.isPlaying() !== false;
    } catch {
      // No player state yet (just after startup: waitForTrack() asks again),
      // or a Spotify version where Spicetify's helper is broken.
      const state = playerState();
      if (state) playing = !state.isPaused;
    }
    html.dataset.amPlaying = String(playing);
    aura?.setPlaying(playing);
  }

  // Spotify's own player state. Spicetify's helpers (getProgress, seek) read
  // Player.origin, which some Spotify versions leave unset, so go one level down.
  function playerState() {
    return Spicetify.Player.origin?._state || Spicetify.Platform?.PlayerAPI?._state || null;
  }

  /* -------------------------------------------------------------- the aura */

  // Three WebGL looks, all fed by the playing Canvas / music video or the cover:
  //
  // "apple": the fluid background of the Apple Music app. A gradient mesh, the
  //   technique Apple-Music-style lyric players use to reproduce it:
  //   - the artwork is shrunk, saturated x2 and dimmed (black stays black),
  //     then blurred;
  //   - a 5x5 grid of control points, each with its own drifting position and
  //     turned tangents, forms smooth bicubic (Hermite) patches;
  //   - the artwork is stretched through those patches while it slowly turns,
  //     so its colors flow along the bends. Darker toward the edges.
  //
  // "liquid": the look of Spicy Lyrics' background (the Kawarp technique):
  //   the artwork, blurred, is pulled around by two octaves of slowly
  //   drifting smooth noise, strongest in the middle while the corners hold
  //   still; then strongly saturated and dimmed, with a light vignette.
  //
  // "web": music.apple.com's lyrics scene, built from its published numbers:
  //   four turning copies of the artwork (125/80/50/25% of the width), one
  //   fixed twist, a heavy blur, then Apple's grade (saturation x2.75,
  //   contrast x1.9, brightness x0.7, then darkened to Apple's ~38% ceiling),
  //   which keeps it deep and dark. The scene and blur run at a fraction of
  //   the window. Apple's 5% white layer is left out so blacks stay black.
  //
  // All three end with blacks(): anything within 4% of black (JPEG blacks,
  // video black levels) becomes true black, and dithering skips pure black.
  //
  // Epic quality (high-end GPUs) builds the renderer differently: WebGL 2 on
  // the fast GPU, no frame cap, a 128 px source, a denser mesh, an optional
  // slower depth layer, and an HDR (half-float) buffer with bloom.
  const FADE_MS = 1700;
  // [canvas resolution, min ms between frames]: eco 15 fps, balanced 30,
  // high 60, epic the display's own refresh rate.
  const QUALITY = { eco: [0.25, 64], balanced: [0.5, 32], high: [1, 15], epic: [1, 0] };
  const MESH_N = 5; // control points per side
  const MESH_MARGIN = 0.08; // the mesh overhangs the window, so its edges never show
  const BLOOM_LEVELS = 5;

  const VERT = "attribute vec2 a;varying vec2 vUv;void main(){vUv=a*.5+.5;gl_Position=vec4(a,0.,1.);}";
  // The gradient mesh, evaluated on the GPU: a is the vertex's place in the
  // grid (0-1); uP / uTu / uTv are the 5x5 control points and their tangents
  // (window units, y down). Each vertex blends the four corners of its patch
  // with the cubic Hermite basis [start, end, start tangent, end tangent].
  const MESH_VERT = `
    attribute vec2 a;
    uniform vec2 uP[25], uTu[25], uTv[25];
    varying vec2 vUv, vPos;
    vec4 hermite(float t) { float t2 = t * t, t3 = t2 * t; return vec4(2. * t3 - 3. * t2 + 1., 3. * t2 - 2. * t3, t3 - 2. * t2 + t, t3 - t2); }
    void main() {
      vec2 g = a * 4.;
      vec2 cell = min(floor(g), 3.);
      vec4 hu = hermite(g.x - cell.x), hv = hermite(g.y - cell.y);
      int i = int(cell.y) * 5 + int(cell.x);
      vec2 v = hu.x * (hv.x * uP[i] + hv.y * uP[i + 5] + hv.z * uTv[i] + hv.w * uTv[i + 5])
             + hu.y * (hv.x * uP[i + 1] + hv.y * uP[i + 6] + hv.z * uTv[i + 1] + hv.w * uTv[i + 6])
             + hu.z * (hv.x * uTu[i] + hv.y * uTu[i + 5])
             + hu.w * (hv.x * uTu[i + 1] + hv.y * uTu[i + 6]);
      vPos = vec2(2. * v.x - 1., 1. - 2. * v.y); // to clip space
      vUv = a;
      gl_Position = vec4(vPos, 0., 1.);
    }`;
  const HEAD = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH",
    "precision highp float;",
    "#else",
    "precision mediump float;",
    "#endif",
    "varying vec2 vUv;",
    "vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }",
    // +-0.5/255 dither (interleaved gradient noise): no banding in smooth gradients.
    "float dither() { return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.; }",
    // True blacks: within 4% of black becomes black; pure black gets no dither.
    "vec3 blacks(vec3 c) { c = max(c - .04, 0.) / .96; return c + dither() * sign(c); }",
    "",
  ].join("\n");

  // uRot turns the artwork the other way for the depth layer. With uAlpha < 1
  // the main layer mixes in the depth layer (pre-rendered into uDeep) itself,
  // so overlapping folds of the mesh are never blended twice.
  const MESH = `
    varying vec2 vPos;
    uniform sampler2D uCur, uPrev, uDeep;
    uniform vec2 uRes;
    uniform float uMix, uTime, uScale, uSat, uBright, uLight, uVig, uRot, uAlpha;
    void main() {
      vec2 uv = rot(vUv - .5, uTime * .2 * uRot) * .85 / uScale + .5;
      vec3 c = texture2D(uCur, uv).rgb;
      if (uMix < 1.) c = mix(texture2D(uPrev, uv).rgb, c, uMix);
      c = blacks(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, uSat) * uBright);
      c *= 1. - uVig * smoothstep(.3, .8, length(vPos * .5));
      if (uLight > .5) c = c * .45 + .55;
      // Over a depth layer: opaque in most places, see-through in slowly
      // drifting pockets, so the colors stay rich where the layers don't meet.
      // Black stays black: where the main layer is dark, nothing shows through.
      if (uAlpha < 1.) {
        float a = mix(uAlpha, 1., smoothstep(-.3, .6, sin(vPos.x * 1.9 + uTime * .13) * cos(vPos.y * 1.6 - uTime * .1)));
        a = mix(1., a, smoothstep(0., .2, dot(c, vec3(.2126, .7152, .0722))));
        c = mix(texture2D(uDeep, gl_FragCoord.xy / uRes).rgb, c, a);
      }
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }`;

  const LIQUID = `
    uniform sampler2D uCur, uPrev;
    uniform float uMix, uTime, uAspect, uScale, uSat, uBright, uLight, uVig, uDepth;
    float hash(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    // Smooth value noise in [-1, 1] (quintic fade, so the warp never creases).
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
      return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y) * 2. - 1.;
    }
    vec2 warp(vec2 p, float t) {
      return .65 * vec2(noise(p * .7 + vec2(.05, .03) * t), noise(p * .7 + vec2(-.045, .06) * t + 19.1))
           + .35 * vec2(noise(p * 1.8 + vec2(-.07, -.04) * t + 7.3), noise(p * 1.8 + vec2(.055, -.08) * t + 31.7));
    }
    vec3 art(vec2 uv) {
      vec3 col = texture2D(uCur, uv).rgb;
      return uMix < 1. ? mix(texture2D(uPrev, uv).rgb, col, uMix) : col;
    }
    void main() {
      vec2 c = vUv - .5;
      vec2 p = c * vec2(uAspect, 1.) * 2.;
      float fall = 1. - smoothstep(0., .7, length(c));
      vec3 col = art((c + warp(p, uTime) * fall) / uScale + .5);
      // Depth (Epic): a larger, half-speed swirl showing through drifting pockets.
      if (uDepth > 0.) {
        float hole = 1. - smoothstep(-.3, .6, sin(p.x * .95 + uTime * .13) * cos(p.y * 1.6 - uTime * .1));
        hole *= smoothstep(0., .2, dot(col, vec3(.2126, .7152, .0722))); // black stays black
        col = mix(col, art((c / 1.4 + warp(p / 1.4 + 50., uTime * .5) * fall) / uScale + .5), .7 * hole * uDepth);
      }
      col *= 1. - uVig * 1.5 * dot(c, c);
      col = blacks(clamp(mix(vec3(dot(col, vec3(.2126, .7152, .0722))), col, 3.75 * uSat), 0., 1.) * .65 * uBright);
      if (uLight > .5) col = col * .45 + .55;
      gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
    }`;

  // Web, steps 1-2. Coordinates in window heights, origin top-left.
  const SCENE = `
    uniform sampler2D uCur, uPrev;
    uniform float uMix, uTime, uAspect, uScale;
    // One square copy of the artwork, centered at c and turned by a. Hard
    // edged; the blur softens it.
    vec4 copy(sampler2D t, vec2 p, vec2 c, float size, float a) {
      vec2 q = rot(p - c, -a) / size + .5;
      return vec4(texture2D(t, q).rgb, step(abs(q.x - .5), .5) * step(abs(q.y - .5), .5));
    }
    vec3 stack(sampler2D t, vec2 p, float k) {
      float w = uAspect;
      vec2 mid = vec2(w, 1.) * .5;
      vec3 col = copy(t, p, mid, 1.25 * w, .09 * k).rgb;
      vec4 c = copy(t, p, vec2(w, 1.) / 2.5, .8 * w, -.24 * k);
      col = mix(col, c.rgb, c.a);
      float a = -.18 * k;
      c = copy(t, p, mid + .25 * w * vec2(cos(.75 * a), sin(.75 * a)), .5 * w, a);
      col = mix(col, c.rgb, c.a);
      a = .12 * k;
      c = copy(t, p, mid + .25 * w * vec2(cos(.75 * a), sin(.75 * a)), .25 * w, a);
      return mix(col, c.rgb, c.a);
    }
    void main() {
      vec2 mid = vec2(uAspect, 1.) * .5;
      vec2 d = (vec2(vUv.x * uAspect, 1. - vUv.y) - mid) / uScale;
      // The fixed twist: about -186 degrees at the center, easing (squared)
      // to none at 0.9 window heights.
      float f = max(1. - length(d) / .9, 0.);
      vec2 p = mid + rot(d, -3.25 * f * f);
      vec3 col = stack(uCur, p, uTime);
      if (uMix < 1.) col = mix(stack(uPrev, p, uTime), col, uMix);
      gl_FragColor = vec4(col, 1.);
    }`;

  // Web, step 3, run twice (horizontal, then vertical). 32 taps reach 3 sigma;
  // wide blurs space them out (linear filtering averages between texels).
  const BLUR = `
    uniform sampler2D uTex;
    uniform vec2 uStep;
    uniform float uSigma;
    void main() {
      vec3 sum = texture2D(uTex, vUv).rgb;
      float total = 1.;
      float gap = max(1.5, uSigma * 3. / 32.);
      for (int i = 1; i <= 32; i++) {
        float x = float(i) * gap;
        if (x > 3. * uSigma) break;
        float w = exp(-.5 * x * x / (uSigma * uSigma));
        sum += w * (texture2D(uTex, vUv + uStep * x).rgb + texture2D(uTex, vUv - uStep * x).rgb);
        total += 2. * w;
      }
      gl_FragColor = vec4(sum / total, 1.);
    }`;

  // Web, step 4.
  const GRADE = `
    uniform sampler2D uTex;
    uniform float uSat, uBright, uLight;
    void main() {
      vec3 c = texture2D(uTex, vUv).rgb;
      c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 2.75 * uSat);
      c = clamp(((c - .5) * 1.9 + .5) * .7 * uBright, 0., 1.);
      // Dark: down to Apple's ~38% ceiling. Light: a pale wash instead.
      c = uLight > .5 ? c * .4 + .58 : blacks(c * .55);
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }`;

  // Epic bloom: keep the bright parts (soft knee at 0.6), then a dual-Kawase
  // pyramid: 5-tap steps down, 8-tap tent steps back up, added at each level.
  const BRIGHT = `
    uniform sampler2D uTex;
    void main() {
      vec3 c = texture2D(uTex, vUv).rgb;
      float l = max(c.r, max(c.g, c.b));
      float knee = clamp(l - .45, 0., .3);
      gl_FragColor = vec4(c * max(knee * knee / .6, l - .6) / max(l, 1e-4), 1.);
    }`;
  const DOWN = `
    uniform sampler2D uTex;
    uniform vec2 uTexel;
    void main() {
      vec3 s = texture2D(uTex, vUv).rgb * 4.;
      s += texture2D(uTex, vUv - uTexel).rgb + texture2D(uTex, vUv + uTexel).rgb;
      s += texture2D(uTex, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(uTex, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
      gl_FragColor = vec4(s / 8., 1.);
    }`;
  const UP = `
    uniform sampler2D uTex;
    uniform vec2 uTexel;
    void main() {
      vec2 h = uTexel;
      vec3 s = texture2D(uTex, vUv + vec2(-2. * h.x, 0.)).rgb + texture2D(uTex, vUv + vec2(2. * h.x, 0.)).rgb;
      s += texture2D(uTex, vUv + vec2(0., -2. * h.y)).rgb + texture2D(uTex, vUv + vec2(0., 2. * h.y)).rgb;
      s += 2. * (texture2D(uTex, vUv - h).rgb + texture2D(uTex, vUv + h).rgb);
      s += 2. * (texture2D(uTex, vUv + vec2(h.x, -h.y)).rgb + texture2D(uTex, vUv + vec2(-h.x, h.y)).rgb);
      gl_FragColor = vec4(s / 12., 1.);
    }`;
  // Glow on top, highlights rolled off above 0.8 instead of clipping. The
  // faint tail of the glow is cut so far-away blacks stay exactly black.
  const COMPOSITE = `
    uniform sampler2D uTex, uBloom;
    uniform float uGlow;
    void main() {
      vec3 c = texture2D(uTex, vUv).rgb + max(texture2D(uBloom, vUv).rgb * uGlow - 1. / 255., 0.);
      vec3 e = max(c - .8, 0.);
      c = min(c, .8) + e / (1. + e / .2);
      gl_FragColor = vec4(clamp(c + dither() * sign(c), 0., 1.), 1.);
    }`;

  // Control points: a jittered grid with turned, scaled tangents (the border
  // stays straight), each drifting on its own slow loop.
  // calm: smaller jitter and turns (the depth layer), so it never folds into a crease.
  function meshPoints(calm) {
    const k = calm ? 0.5 : 1;
    const points = [];
    for (let j = 0; j < MESH_N; j++) {
      for (let i = 0; i < MESH_N; i++) {
        const edge = i === 0 || j === 0 || i === MESH_N - 1 || j === MESH_N - 1;
        const r = () => (edge ? 0 : Math.random() - 0.5);
        points.push({ i, j, edge, jx: r() * 0.6 * k, jy: r() * 0.6 * k, a: r() * 1.2 * k, s: 0.8 + Math.random() * 0.4, w: [0.1, 0.1, 0.08].map((w) => w + Math.random() * 0.12), ph: [0, 0, 0].map(() => Math.random() * 6.283) });
      }
    }
    return points;
  }

  function createAura(container) {
    const epic = settings.quality === "epic";
    const canvas = document.createElement("canvas");
    canvas.className = "am-aura";
    const attrs = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: epic ? "high-performance" : "low-power" };
    const gl = (epic && canvas.getContext("webgl2", attrs)) || canvas.getContext("webgl", attrs);
    if (!gl) return null;
    const gl2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;

    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const program = (vert, frag, names) => {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vert));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, HEAD + frag));
      gl.bindAttribLocation(p, 0, "a");
      gl.bindAttribLocation(p, 1, "b");
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = { p };
      for (const name of names) u[name] = gl.getUniformLocation(p, "u" + name);
      return u;
    };
    const mesh = program(MESH_VERT, MESH, ["Cur", "Prev", "Deep", "Res", "Mix", "Time", "Scale", "Sat", "Bright", "Light", "Vig", "Rot", "Alpha", "P", "Tu", "Tv"]);
    const liquid = program(VERT, LIQUID, ["Cur", "Prev", "Mix", "Time", "Aspect", "Scale", "Sat", "Bright", "Light", "Vig", "Depth"]);
    const scene = program(VERT, SCENE, ["Cur", "Prev", "Mix", "Time", "Aspect", "Scale"]);
    const blur = program(VERT, BLUR, ["Tex", "Step", "Sigma"]);
    const grade = program(VERT, GRADE, ["Tex", "Sat", "Bright", "Light"]);
    const bright = epic && program(VERT, BRIGHT, ["Tex"]);
    const down = epic && program(VERT, DOWN, ["Tex", "Texel"]);
    const up = epic && program(VERT, UP, ["Tex", "Texel"]);
    const composite = epic && program(VERT, COMPOSITE, ["Tex", "Bloom", "Glow"]);
    for (const prog of [mesh, liquid, scene]) {
      gl.useProgram(prog.p);
      gl.uniform1i(prog.Cur, 0);
      gl.uniform1i(prog.Prev, 1);
    }
    for (const prog of [blur, grade, bright, down, up, composite].filter(Boolean)) {
      gl.useProgram(prog.p);
      gl.uniform1i(prog.Tex, 2);
    }
    if (composite) {
      gl.useProgram(composite.p);
      gl.uniform1i(composite.Bloom, 3);
    }
    gl.useProgram(mesh.p);
    gl.uniform1i(mesh.Deep, 4);

    const buffer = (target, data, usage) => {
      const b = gl.createBuffer();
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, usage);
      return b;
    };
    // One oversized triangle covers the viewport (full-screen passes).
    const tri = buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    // The gradient mesh: a regular grid, shaped by the vertex shader. Epic
    // subdivides each patch 24x24 (9,409 vertices) instead of 10x10.
    const sub = epic ? 24 : 10;
    const side = sub * (MESH_N - 1) + 1;
    const uvs = new Float32Array(side * side * 2);
    const index = [];
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        uvs.set([x / (side - 1), y / (side - 1)], (y * side + x) * 2);
        if (x < side - 1 && y < side - 1) {
          const i = y * side + x;
          index.push(i, i + 1, i + side, i + 1, i + side + 1, i + side);
        }
      }
    }
    const uvBuf = buffer(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    // The main layer, and (Epic) a slower depth layer with its own points.
    const layers = [meshPoints()];
    if (epic) layers.push(meshPoints(true));
    // The control points of one frame: positions, u-tangents and v-tangents.
    const pts = new Float32Array(MESH_N * MESH_N * 2);
    const tus = new Float32Array(MESH_N * MESH_N * 2);
    const tvs = new Float32Array(MESH_N * MESH_N * 2);

    // Moves the 25 control points to time k and hands them to the vertex
    // shader, which shapes every vertex from them: nothing per vertex here.
    function meshFrame(points, k) {
      const cell = (1 + 2 * MESH_MARGIN) / (MESH_N - 1);
      for (let n = 0; n < points.length; n++) {
        const c = points[n];
        // Turns stay within about +-50 degrees, so no patch folds into a crease.
        const dx = c.edge ? 0 : 0.12 * Math.sin(k * c.w[0] + c.ph[0]);
        const dy = c.edge ? 0 : 0.12 * Math.cos(k * c.w[1] + c.ph[1]);
        const a = c.a + (c.edge ? 0 : 0.3 * Math.sin(k * c.w[2] + c.ph[2]));
        const cs = Math.cos(a) * c.s * cell;
        const sn = Math.sin(a) * c.s * cell;
        pts[2 * n] = -MESH_MARGIN + (c.i + c.jx + dx) * cell;
        pts[2 * n + 1] = -MESH_MARGIN + (c.j + c.jy + dy) * cell;
        tus[2 * n] = cs;
        tus[2 * n + 1] = sn;
        tvs[2 * n] = -sn;
        tvs[2 * n + 1] = cs;
      }
      gl.uniform2fv(mesh.P, pts);
      gl.uniform2fv(mesh.Tu, tus);
      gl.uniform2fv(mesh.Tv, tvs);
    }

    const texture = (wrap) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      return t;
    };
    const target = () => {
      const t = texture(gl.CLAMP_TO_EDGE);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w: 1, h: 1 };
    };
    // Artwork textures, current and previous, for the crossfade. Always
    // power-of-two (32, 64 or 128), so mirrored wrapping works in WebGL 1.
    const art = [texture(gl.MIRRORED_REPEAT), texture(gl.MIRRORED_REPEAT)];
    // Web: two low-res render targets; the blur ping-pongs between them.
    const rt = [target(), target()];
    // Epic: the full-size HDR image and the bloom pyramid (1/2 ... 1/32).
    const hdr = epic && target();
    const deep = epic && target(); // the depth layer, mixed in by the main layer
    const mips = epic ? Array.from({ length: BLOOM_LEVELS }, target) : [];

    // Half-float render targets where the GPU allows it (Epic), else 8-bit.
    let format = { internal: gl.RGBA, type: gl.UNSIGNED_BYTE };
    if (epic && gl2 && (gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) {
      format = { internal: gl.RGBA16F, type: gl.HALF_FLOAT };
    } else if (epic && !gl2) {
      const half = gl.getExtension("OES_texture_half_float");
      if (half && gl.getExtension("OES_texture_half_float_linear") && gl.getExtension("EXT_color_buffer_half_float")) {
        format = { internal: gl.RGBA, type: half.HALF_FLOAT_OES };
      }
    }
    function allocate(rtx, w, h) {
      rtx.w = w;
      rtx.h = h;
      gl.bindTexture(gl.TEXTURE_2D, rtx.t);
      gl.texImage2D(gl.TEXTURE_2D, 0, format.internal, w, h, 0, gl.RGBA, format.type, null);
    }
    // A driver that lists the extension but can't render to it: back to 8-bit.
    function checkFormat() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, (hdr || rt[0]).f);
      if (format.type === gl.UNSIGNED_BYTE || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) return true;
      format = { internal: gl.RGBA, type: gl.UNSIGNED_BYTE };
      return false;
    }
    let cur = 0;
    let fadeStart = -Infinity;

    // Source frames are prepared here (src), via a 2x canvas (pad) that holds
    // mirrored copies around them, so the blur never pulls in black edges.
    const src = document.createElement("canvas");
    const sctx = src.getContext("2d");
    const pad = document.createElement("canvas");
    const pctx = pad.getContext("2d");

    let cover = null; // last cover image; the fallback whenever no video plays
    let video = null;
    // A video is re-sampled only when it presents a new frame (24-30 a second,
    // none while paused), not on every frame the screen draws.
    let videoFrame = false; // a new frame is waiting
    let videoAsked = null; // the video that was asked to report its next frame
    const unusable = new WeakSet(); // tainted or DRM-protected (draws black)
    let aspect = 1;
    let sceneW = 1;
    let sceneH = 1;
    let raf = 0;
    let last = 0;
    let frame = 0;
    let alive = true; // false once the GPU dropped the context
    let light = html.dataset.amScheme === "light";
    let quality = settings.quality;
    let look = settings.auraStyle;
    let softness = settings.auraSoftness;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");

    // Aura time in seconds. Re-anchored when the speed changes, so a new speed
    // continues from the current picture instead of jumping.
    let base = 8;
    let anchor = 0;
    let speed = 1;
    let playing = true;
    const targetSpeed = () => (settings.auraSpeed / 100) * (playing || !settings.calmPaused ? 1 : 0.12);
    // Ease toward the target speed (play / pause), re-anchoring the clock each step.
    function easeSpeed(now) {
      const target = targetSpeed();
      if (target === speed) return;
      base = clock(now);
      anchor = now;
      speed = Math.abs(target - speed) < 0.002 ? target : speed + (target - speed) * 0.05;
    }
    const clock = (now) => base + ((now - anchor) / 1000) * speed;

    // How each look prepares the artwork: texture size, a color pre-grade and
    // a blur (texels at 50% Softness). Web does both in its shader instead.
    // Epic uses a 128 px source with the blur scaled to match.
    const PREP = epic
      ? { apple: [128, "saturate(2) brightness(0.75)", 11.2], liquid: [128, "none", 13], web: [128] }
      : { apple: [32, "saturate(2) brightness(0.75)", 2.8], liquid: [64, "none", 6.5], web: [64] };

    function paintSource(el) {
      const web = look === "web";
      const [T, pregrade, sigma] = PREP[look] || PREP.apple;
      if (src.width !== T) src.width = src.height = T;
      if (el) {
        const w = el.videoWidth || el.naturalWidth || el.width;
        const h = el.videoHeight || el.naturalHeight || el.height;
        const s = Math.min(w, h);
        const sx = (w - s) / 2;
        const sy = (h - s) / 2;
        if (web) {
          sctx.drawImage(el, sx, sy, s, s, 0, 0, T, T); // the shader blurs and grades
          return;
        }
        if (pad.width !== 2 * T) pad.width = pad.height = 2 * T;
        const C = T / 2;
        const E = C + T;
        pctx.setTransform(1, 0, 0, 1, 0, 0);
        pctx.filter = pregrade;
        pctx.drawImage(el, sx, sy, s, s, C, C, T, T);
        pctx.filter = "none";
        for (const mx of [-1, 0, 1]) {
          for (const my of [-1, 0, 1]) {
            if (!mx && !my) continue;
            pctx.setTransform(mx ? -1 : 1, 0, 0, my ? -1 : 1, mx < 0 ? 2 * C : mx > 0 ? 2 * E : 0, my < 0 ? 2 * C : my > 0 ? 2 * E : 0);
            pctx.drawImage(pad, C, C, T, T, C, C, T, T);
          }
        }
        sctx.filter = `blur(${(sigma * softness) / 50}px)`;
        sctx.drawImage(pad, -C, -C);
        sctx.filter = "none";
        return;
      }
      // No artwork (local file, failed load): the theme's own palette.
      const cs = getComputedStyle(html);
      sctx.fillStyle = `rgb(${cs.getPropertyValue("--spice-rgb-aura") || "12, 12, 14"})`;
      sctx.fillRect(0, 0, T, T);
      [[0.2, 0.25], [0.8, 0.2], [0.25, 0.8], [0.8, 0.75]].forEach(([x, y], i) => {
        const g = sctx.createRadialGradient(x * T, y * T, 0, x * T, y * T, T * 0.6);
        g.addColorStop(0, `rgb(${cs.getPropertyValue(`--am-orb-default-${i + 1}`)})`);
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, T, T);
      });
    }

    // fade: start a crossfade from the current texture (new song or new source)
    // rather than overwrite it (the next frame of the same video).
    function upload(el, fade) {
      try {
        paintSource(el);
        if (fade) {
          cur ^= 1;
          fadeStart = performance.now();
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, art[cur]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      } catch {
        // A cross-origin frame taints the canvas: never use that element again.
        if (el && el === video) {
          unusable.add(video);
          video = null;
          upload(cover, true);
        }
      }
      if (!raf) draw(performance.now());
    }

    // Bind the artwork pair and the time/crossfade uniforms of prog.
    function bindArt(prog, now) {
      for (const unit of [gl.TEXTURE2, gl.TEXTURE3, gl.TEXTURE4]) {
        gl.activeTexture(unit);
        gl.bindTexture(gl.TEXTURE_2D, null); // never sample a target being drawn
      }
      gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, art[cur]);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, art[cur ^ 1]);
      gl.uniform1f(prog.Mix, Math.min(1, (now - fadeStart) / FADE_MS));
      gl.uniform1f(prog.Time, motion.matches ? 8 : clock(now));
    }

    function fullscreen() {
      gl.disableVertexAttribArray(1);
      gl.bindBuffer(gl.ARRAY_BUFFER, tri);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    }

    function pass(from, to, w, h) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to);
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, from);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // The chosen look into framebuffer fb (null: the canvas), w x h.
    function renderLook(now, fb, w, h) {
      if (look === "web") {
        fullscreen();
        bindArt(scene, now);
        gl.bindFramebuffer(gl.FRAMEBUFFER, rt[0].f);
        gl.viewport(0, 0, sceneW, sceneH);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.useProgram(blur.p);
        gl.uniform2f(blur.Step, 1 / sceneW, 0);
        pass(rt[0].t, rt[1].f, sceneW, sceneH);
        gl.uniform2f(blur.Step, 0, 1 / sceneH);
        pass(rt[1].t, rt[0].f, sceneW, sceneH);
        gl.useProgram(grade.p);
        pass(rt[0].t, fb, w, h);
        return;
      }
      if (look === "liquid") {
        fullscreen();
        bindArt(liquid, now);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.viewport(0, 0, w, h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        return;
      }
      const k = motion.matches ? 8 : clock(now);
      const depth = layers.length > 1 && settings.depth;
      bindArt(mesh, now);
      gl.disableVertexAttribArray(1);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const scale = settings.auraScale / 100;
      // Depth (Epic): a larger, slower layer turning the other way, drawn into
      // its own buffer; the main layer then shows it in drifting pockets.
      if (depth) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, deep.f);
        gl.viewport(0, 0, deep.w, deep.h);
        meshFrame(layers[1], k * 0.4);
        gl.uniform1f(mesh.Scale, scale * 1.35);
        gl.uniform1f(mesh.Rot, -0.5);
        gl.uniform1f(mesh.Alpha, 1);
        gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0);
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, deep.t);
        gl.uniform2f(mesh.Res, w, h);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, w, h);
      meshFrame(layers[0], k);
      gl.uniform1f(mesh.Scale, scale);
      gl.uniform1f(mesh.Rot, 1);
      gl.uniform1f(mesh.Alpha, depth ? 0.3 : 1);
      gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0);
    }

    function draw(now) {
      if (!alive) return;
      if (!epic) {
        renderLook(now, null, canvas.width, canvas.height);
        return;
      }
      // Epic: the look into the HDR buffer, the bloom pyramid, then both to the canvas.
      renderLook(now, hdr.f, hdr.w, hdr.h);
      fullscreen();
      gl.useProgram(bright.p);
      pass(hdr.t, mips[0].f, mips[0].w, mips[0].h);
      gl.useProgram(down.p);
      for (let i = 1; i < mips.length; i++) {
        gl.uniform2f(down.Texel, 1 / mips[i - 1].w, 1 / mips[i - 1].h);
        pass(mips[i - 1].t, mips[i].f, mips[i].w, mips[i].h);
      }
      gl.useProgram(up.p);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = mips.length - 1; i > 0; i--) {
        gl.uniform2f(up.Texel, 1 / mips[i].w, 1 / mips[i].h);
        pass(mips[i].t, mips[i - 1].f, mips[i - 1].w, mips[i - 1].h);
      }
      gl.disable(gl.BLEND);
      gl.useProgram(composite.p);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, mips[0].t);
      pass(hdr.t, null, canvas.width, canvas.height);
    }

    function uniforms() {
      gl.useProgram(mesh.p);
      gl.uniform1f(mesh.Scale, settings.auraScale / 100);
      gl.uniform1f(mesh.Sat, settings.auraSaturation / 100);
      gl.uniform1f(mesh.Bright, settings.auraBrightness / 100);
      gl.uniform1f(mesh.Light, light ? 1 : 0);
      gl.uniform1f(mesh.Vig, settings.vignette / 100);
      gl.uniform1f(mesh.Rot, 1);
      gl.uniform1f(mesh.Alpha, 1);
      gl.useProgram(liquid.p);
      gl.uniform1f(liquid.Aspect, aspect);
      gl.uniform1f(liquid.Scale, settings.auraScale / 100);
      gl.uniform1f(liquid.Sat, settings.auraSaturation / 100);
      gl.uniform1f(liquid.Bright, settings.auraBrightness / 100);
      gl.uniform1f(liquid.Light, light ? 1 : 0);
      gl.uniform1f(liquid.Vig, settings.vignette / 100);
      gl.uniform1f(liquid.Depth, epic && settings.depth ? 1 : 0);
      gl.useProgram(scene.p);
      gl.uniform1f(scene.Aspect, aspect);
      gl.uniform1f(scene.Scale, settings.auraScale / 100);
      gl.useProgram(blur.p);
      gl.uniform1f(blur.Sigma, Math.max(0.01, 0.11 * sceneH * (settings.auraSoftness / 50)));
      gl.useProgram(grade.p);
      gl.uniform1f(grade.Sat, settings.auraSaturation / 100);
      gl.uniform1f(grade.Bright, settings.auraBrightness / 100);
      gl.uniform1f(grade.Light, light ? 1 : 0);
      if (composite) {
        gl.useProgram(composite.p);
        // The pyramid sums five levels, so 100% Glow adds about 0.9x of the highlights.
        gl.uniform1f(composite.Glow, (settings.glow / 100) * 0.18);
      }
    }

    // The largest playing, readable <video>: Spotify's Canvas loop in Now
    // Playing, a music video, or Spicy Lyrics' own Canvas. Same-origin blob
    // streams, so their frames can be sampled. Parked players are offscreen.
    function pickVideo() {
      let best = null;
      let area = 0;
      if (settings.auraSource === "video") {
        for (const v of document.getElementsByTagName("video")) {
          if (v.readyState < 2 || !v.videoWidth || unusable.has(v) || v.closest("#video-player-parking-surface")) continue;
          const r = v.getBoundingClientRect();
          if (r.width * r.height > area) {
            area = r.width * r.height;
            best = v;
          }
        }
      }
      if (best === video) return;
      video = best;
      videoFrame = false;
      videoAsked = null;
      upload(video || cover, true);
      // DRM-protected video draws pure black: drop it once it has played.
      if (video && video.currentTime > 1) {
        const d = sctx.getImageData(0, 0, src.width, src.height).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
        if (sum / (d.length * 0.75) < 1.5) {
          unusable.add(video);
          video = null;
          upload(cover, true);
        }
      }
    }

    function loop(now) {
      raf = requestAnimationFrame(loop);
      if (now - last < QUALITY[quality][1]) return; // frame cap (none on Epic)
      last = now;
      if (document.getElementById("SpicyLyricsPage")?.classList.contains("Fullscreen")) return; // covered
      easeSpeed(now);
      if (frame++ % 30 === 0) pickVideo();
      if (video) {
        const v = video;
        if (!v.requestVideoFrameCallback) {
          upload(v, false);
        } else {
          if (videoFrame) {
            videoFrame = false;
            upload(v, false);
          }
          if (video === v && videoAsked !== v) {
            videoAsked = v;
            v.requestVideoFrameCallback(() => {
              if (videoAsked !== v) return;
              videoAsked = null;
              videoFrame = video === v;
            });
          }
        }
      } else if (!speed && now - fadeStart > FADE_MS) {
        return; // Speed 0% and no video: the picture holds still, nothing to redraw
      }
      draw(now);
    }

    function run() {
      const webgl = alive && look !== "blobs";
      if (webgl) container.dataset.renderer = "webgl";
      else delete container.dataset.renderer; // the CSS blobs show instead
      const go = webgl && settings.mesh && !motion.matches;
      if (go && !raf) raf = requestAnimationFrame(loop);
      if (!go && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    }

    function resize() {
      const dw = innerWidth * devicePixelRatio;
      const dh = innerHeight * devicePixelRatio;
      const q = QUALITY[quality][0];
      canvas.width = Math.max(64, Math.round(dw * q));
      canvas.height = Math.max(36, Math.round(dh * q));
      aspect = innerWidth / innerHeight;
      // The web scene is blurred anyway: 1/10 of the window, 1/5 on Epic.
      sceneH = Math.round(epic ? clamp(dh / 5, 96, 300) : clamp(dh / 10, 48, 144));
      sceneW = Math.max(48, Math.round(sceneH * aspect));
      for (;;) {
        for (const r of rt) allocate(r, sceneW, sceneH);
        if (epic) {
          allocate(hdr, canvas.width, canvas.height);
          allocate(deep, canvas.width, canvas.height);
          mips.forEach((m, i) => allocate(m, Math.max(1, canvas.width >> (i + 1)), Math.max(1, canvas.height >> (i + 1))));
        }
        if (checkFormat()) break;
      }
      uniforms();
      draw(performance.now()); // resizing cleared the canvas
    }

    // Re-read every aura setting; only the parts that changed do any work.
    function configure() {
      const now = performance.now();
      const s = targetSpeed();
      if (s !== speed) {
        base = clock(now);
        anchor = now;
        speed = s;
      }
      if (settings.auraSource === "cover" && video) {
        video = null;
        upload(cover, true);
      }
      // Each look prepares the artwork differently; apple and liquid blur it up front.
      if (settings.auraStyle !== look || (look !== "web" && settings.auraSoftness !== softness)) {
        look = settings.auraStyle;
        softness = settings.auraSoftness;
        upload(video || cover, false);
      }
      if (settings.quality !== quality) {
        quality = settings.quality;
        resize();
      }
      uniforms();
      run();
      draw(now);
    }

    function onLost(e) {
      e.preventDefault();
      cancelAnimationFrame(raf);
      raf = 0;
      alive = false;
      delete container.dataset.renderer; // the CSS blobs take over
    }
    canvas.addEventListener("webglcontextlost", onLost);
    addEventListener("resize", resize);
    motion.addEventListener("change", configure); // also redraws the still frame

    container.appendChild(canvas);
    resize();
    upload(null, true);
    configure();

    return {
      epic,
      configure,
      setCover(img) {
        cover = img;
        if (!video) upload(img, true);
      },
      setPlaying(isPlaying) {
        playing = isPlaying; // the loop eases into the new speed
      },
      setScheme(isLight) {
        light = isLight;
        uniforms();
        draw(performance.now());
      },
      // Free the GPU context (switching in or out of Epic builds a new renderer).
      destroy() {
        cancelAnimationFrame(raf);
        raf = 0;
        alive = false;
        canvas.removeEventListener("webglcontextlost", onLost);
        removeEventListener("resize", resize);
        motion.removeEventListener("change", configure);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        canvas.remove();
      },
    };
  }

  /* ------------------------------------------------------------------ scheme */

  function syncScheme() {
    const rgb = getComputedStyle(html).getPropertyValue("--spice-rgb-main").split(",").map(Number);
    if (rgb.length !== 3 || rgb.some(Number.isNaN)) return false;
    const scheme = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 140 ? "light" : "dark";
    if (html.dataset.amScheme === scheme) return false;
    html.dataset.amScheme = scheme;
    return true;
  }

  /* ----------------------------------------------------------- cover -> colors */

  // large: the 300px cover for the LCD; otherwise the smallest, plenty for sampling.
  function artUrl(large) {
    const data = Spicetify.Player.data;
    const meta = (data?.item || data?.track)?.metadata; // .track on older Spicetify
    const sizes = large ? ["image_url", "image_large_url", "image_small_url"] : ["image_small_url", "image_url", "image_large_url"];
    return imageUrl([...sizes, "image_xlarge_url"].map((k) => meta?.[k]).find(Boolean));
  }

  // Spotify's image ids ("spotify:image:...") as addresses; anything that is not a web address is dropped.
  function imageUrl(raw) {
    raw = typeof raw === "string" ? raw : "";
    if (raw.startsWith("spotify:image:")) return "https://i.scdn.co/image/" + raw.slice("spotify:image:".length);
    return raw.startsWith("https://") || raw.startsWith("http://") ? raw : "";
  }

  function update() {
    try {
      // A scheme switched live from the Marketplace needs the accent re-clamped.
      if (syncScheme()) {
        if (palette) applyAccent(palette.accent);
        aura?.setScheme(html.dataset.amScheme === "light");
      }
      // Spotify swaps the bar's cover for a (often empty) video slot on tracks
      // with a music video. The LCD paints this cover underneath, so it always shows.
      const lcd = artUrl(true);
      html.style.setProperty("--am-cover", /^https:\/\/[\w./:%-]+$/.test(lcd) ? `url("${lcd}")` : "none");
      if (!settings.dynamicColors && !settings.mesh) return; // nothing to color
      const url = artUrl();
      if (url === currentUrl) return; // same album: keep the current colors
      currentUrl = url;
      const t = ++token;
      if (!url) {
        applyPalette(null); // local file or no cover: theme defaults
        showCover(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = "anonymous"; // required to read the pixels back
      img.decoding = "async";
      img.onload = () => {
        if (t !== token) return;
        applyPalette(extract(img));
        showCover(img);
      };
      img.onerror = () => {
        if (t !== token) return;
        applyPalette(null);
        showCover(null);
      };
      img.src = url;
    } catch {
      applyPalette(null);
    }
  }

  // Spotify restores the last track shortly after startup without firing
  // songchange: retry until its artwork is known (gives up after 20 s, e.g.
  // a local file without art).
  let waits = 0;
  function waitForTrack() {
    if (artUrl()) {
      update();
      syncPlaying();
    } else if (++waits < 40) {
      setTimeout(waitForTrack, 500);
    }
  }

  function showCover(img) {
    lastCover = img;
    aura?.setCover(img);
  }

  // Re-run after a settings change that may need colors that weren't computed.
  function refresh() {
    currentUrl = null;
    update();
  }

  function extract(img) {
    try {
      if (!sampler) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = SAMPLE;
        sampler = canvas.getContext("2d", { willReadFrequently: true });
      }
      sampler.clearRect(0, 0, SAMPLE, SAMPLE);
      sampler.drawImage(img, 0, 0, SAMPLE, SAMPLE);
      const px = sampler.getImageData(0, 0, SAMPLE, SAMPLE).data; // throws if CORS-tainted

      // Bucket by hue sector (30 degrees) and lightness band, so each bucket is one
      // distinct tone; greys get their own lightness-only buckets.
      const buckets = new Map();
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 128) continue;
        const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);
        const key = s < 0.12 ? `g${Math.round(l * 4)}` : `${Math.round(h / 30) % 12}:${Math.round(l * 3)}`;
        const b = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
        b.r += px[i];
        b.g += px[i + 1];
        b.b += px[i + 2];
        b.n++;
        buckets.set(key, b);
      }
      const tones = [...buckets.values()].map(({ r, g, b, n }) => toTone(r / n, g / n, b / n, n));
      if (!tones.length) return null;

      // Vibrant accent: saturated, mid-lightness, and covering a real area.
      const vibrancy = (t) => t.s * (1 - Math.abs(t.l - 0.5)) * Math.sqrt(t.n);
      const accent = tones.reduce((best, t) => (vibrancy(t) > vibrancy(best) ? t : best));

      // Three dominant tones by coverage; on near-monochrome covers, fill the
      // gaps with analogous hue shifts of the accent.
      const dominant = tones.filter((t) => t !== accent).sort((a, b) => b.n - a.n).slice(0, 3);
      for (const shift of [30, -30, 60].slice(dominant.length)) {
        dominant.push(hslTone((accent.h + shift + 360) % 360, accent.s, accent.l));
      }
      return { accent, orbs: [accent, ...dominant] };
    } catch {
      return null;
    }
  }

  function applyPalette(next) {
    palette = next;
    applyAccent(next?.accent);
    if (!mesh) return;

    // Write the incoming colors into the hidden face, then flip faces: the
    // 1.2s crossfade in user.css is pure opacity.
    const incoming = face === "a" ? "b" : "a";
    for (let i = 0; i < 4; i++) {
      const rgb = next ? orbColor(next.orbs[i]) : `var(--am-orb-default-${i + 1})`;
      mesh.style.setProperty(`--am-orb-${i + 1}-${incoming}`, rgb);
      html.style.setProperty(`--am-orb-${i + 1}-rgb`, rgb);
    }
    face = incoming;
    mesh.dataset.face = face;
  }

  function applyAccent(tone) {
    // Greyscale covers have no usable accent: keep the chosen / theme accent.
    if (!tone || tone.s < 0.12) {
      html.style.removeProperty("--am-accent-rgb");
      html.style.removeProperty("--am-accent");
      return;
    }
    const light = html.dataset.amScheme === "light";
    // Readability guardrail: dark 55-70% lightness, light 35-50%.
    const l = light ? clamp(tone.l, 0.35, 0.5) : clamp(tone.l, 0.55, 0.7);
    const [r, g, b] = hslToRgb(tone.h, clamp(tone.s, 0.45, 0.9), l);
    html.style.setProperty("--am-accent-rgb", `${r}, ${g}, ${b}`);
    html.style.setProperty("--am-accent", `rgb(${r}, ${g}, ${b})`);
  }

  // Vivid "r, g, b" for the aura: saturation pushed up so blobs glow, and
  // lightness kept mid-range so none turns into a black or white blob.
  // Greys stay grey.
  function orbColor(tone) {
    const s = tone.s < 0.08 ? tone.s : Math.max(tone.s, 0.6);
    const [r, g, b] = hslToRgb(tone.h, s, clamp(tone.l, 0.42, 0.62));
    return `${r}, ${g}, ${b}`;
  }

  /* -------------------------------------------------------------- color math */

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`;
  }

  function toTone(r, g, b, n) {
    const [h, s, l] = rgbToHsl(r, g, b);
    return { h, s, l, n };
  }

  function hslTone(h, s, l) {
    return { h, s, l, n: 0 };
  }

  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    let h;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s, l];
  }

  function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    const [r, g, b] =
      h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [r, g, b].map((v) => Math.round((v + m) * 255));
  }

  /* ------------------------------------------------------------ settings UI */

  // [heading, rows]. A row is [key, label, hint, extra]: extra is the option
  // labels of a segmented control, or the unit shown next to a slider.
  // The control type follows from SCHEMA.
  const PANEL = [
    ["Design", [
      ["design", "Design", "Liquid Glass (v2): floating glass panels and a capsule player at the bottom. Classic (v1): the original Apple Music layout.", ["Classic", "Liquid Glass"]],
    ]],
    ["Player bar", [
      ["bar", "Position", "Classic only. Apple Music keeps playback at the top.", ["Top", "Bottom"]],
      ["barTint", "Bar tint", "How solid the player bar is. Lower shows more of the background.", "%"],
      ["lcdWidth", "Display width", "Classic only. Width of the now-playing display.", "px"],
      ["alwaysShowTime", "Always show times", "Classic only. Elapsed and total time without hovering.", undefined],
      ["upNext", "Up Next notification", "Shows the next song shortly before the current one ends."],
      ["trafficLights", "Traffic-light buttons", "Windows: green, yellow and red circles for zoom, minimize and close, like a Mac window, in place of Windows' own buttons."],
      ["winButtons", "Blend window buttons", "Windows, dark appearance, with traffic lights off: removes the dark strip behind Windows' own buttons."],
    ]],
    ["Background", [
      ["mesh", "Animated background", "The artwork flowing behind the window."],
      ["auraStyle", "Style", "Apple Music: the app's flowing mesh. Liquid: Spicy Lyrics' swirl. Apple Web: music.apple.com's darker look.", ["Apple Music", "Liquid", "Apple Web", "Blobs"]],
      ["auraSource", "Source", "Follow the Canvas or music video while one is showing.", ["Video + cover", "Cover only"]],
      ["auraSpeed", "Speed", "0% holds a still picture.", "%"],
      ["calmPaused", "Calm when paused", "The background slows to a drift while the music is paused."],
      ["auraScale", "Scale", "Zoom into the artwork.", "%"],
      ["auraSoftness", "Softness", "How strongly the artwork is blurred.", "%"],
      ["auraSaturation", "Saturation", "Color intensity. 100% is the style's own.", "%"],
      ["auraBrightness", "Brightness", "100% is the style's own. Lower it if text gets hard to read.", "%"],
      ["vignette", "Vignette", "Darkens the edges of the window.", "%"],
      ["quality", "Quality", "Eco: 15 fps. High: 60 fps, full resolution. Epic: your monitor's refresh rate, HDR glow, depth and frosted menus, for strong GPUs.", ["Eco", "Balanced", "High", "Epic"]],
      ["glow", "Glow", "How much bright areas bleed light (Epic).", "%"],
      ["depth", "Depth layer", "A slower second layer drifting under the first (Epic).", undefined],
    ]],
    ["Glass", [
      ["blur", "Frosted glass", "Blur behind the player bar and sidebar. Turn off on low-end PCs."],
      ["animations", "Animations", "Pages, menus and dialogs ease in, covers lift on hover. Movement and fades only, so it stays light."],
      ["blurStrength", "Blur strength", "How frosted the player bar and sidebar are.", "px"],
      ["glass", "Panel tint", "The main page. Lower lets more of the background through.", "%"],
      ["sidebarTint", "Sidebar tint", "Your Library and the Now Playing panel.", "%"],
      ["radius", "Corner radius", "Panels, cards, covers and menus.", "px"],
      ["panelGap", "Panel spacing", "The gaps between the panels.", "px"],
      ["outlines", "Panel outlines", "Thin edges around the panels and the player bar."],
    ]],
    ["Color & text", [
      ["appearance", "Appearance", "Default keeps the scheme picked in Spicetify. Auto follows Windows / macOS.", ["Default", "Dark", "Light", "Auto"]],
      ["dynamicColors", "Dynamic album colors", "Tint accents with the current cover."],
      ["accent", "Accent color", "Used when dynamic colors are off, or the cover is grey."],
      ["font", "Font", "SF Pro if installed, Inter otherwise; or Spotify's own.", ["SF Pro / Inter", "Spotify"]],
      ["stripes", "Striped track lists", "Alternate row shading in playlists and albums."],
      ["hideUpsell", "Hide upgrade buttons", "Premium and app download prompts."],
    ]],
    ["Lyrics", [
      ["findLyrics", "Find missing lyrics", "When Spotify has no lyrics for a song, show lyrics from LRCLIB on Spotify's lyrics page, synced where possible. This sends the song's title, artist, album and length to lrclib.net."],
    ]],
    ["Privacy", [
      ["countInstall", "Count my install", "One empty \"installed\" signal, once. Your address is only used scrambled, and deleted within a day. See the privacy policy on GitHub."],
    ]],
  ];

  function openSettings() {
    if (!Spicetify.PopupModal?.display) return;
    const root = el("div", "am-settings");
    root.append(...panel(root));
    Spicetify.PopupModal.display({ title: "AppleMusic Settings", content: root });
  }

  let settingsTab = 0; // the tab last open, kept until Spotify restarts

  // A sidebar of tabs (one per PANEL heading) beside the open tab's rows.
  // Every tab's rows are built once; the closed ones are just hidden.
  function panel(root) {
    const tabs = el("div", "am-settings-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-orientation", "vertical");
    const title = el("div", "am-settings-pane-title");
    const body = el("div", "am-settings-body");
    const pages = PANEL.map(([heading, rows], i) => {
      const tab = el("button", "am-settings-tab", heading);
      tab.type = "button";
      tab.dataset.tab = heading.toLowerCase().replace(/\W+/g, "-"); // picks the icon in user.css
      tab.setAttribute("role", "tab");
      tab.addEventListener("click", () => show(i));
      const group = el("div", "am-settings-group");
      group.setAttribute("role", "tabpanel");
      group.setAttribute("aria-label", heading);
      for (const [key, label, hint, extra] of rows) group.append(row(key, label, hint, control(key, label, extra)));
      tabs.append(tab);
      body.append(group);
      return [tab, group];
    });
    function show(at) {
      settingsTab = at;
      title.textContent = PANEL[at][0];
      pages.forEach(([tab, group], i) => {
        tab.setAttribute("aria-selected", String(i === at));
        tab.tabIndex = i === at ? 0 : -1;
        group.hidden = i !== at;
      });
      body.scrollTop = 0;
    }
    tabs.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      show((settingsTab + step + pages.length) % pages.length);
      pages[settingsTab][0].focus();
    });
    show(settingsTab);

    const close = el("button", "am-settings-close");
    close.type = "button";
    close.setAttribute("aria-label", "Close settings");
    close.addEventListener("click", () => Spicetify.PopupModal.hide());
    const head = el("div", "am-settings-pane-head");
    head.append(title, close);
    const pane = el("div", "am-settings-pane");
    pane.append(head, body);

    const brand = el("div", "am-settings-brand");
    brand.append(el("div", "am-settings-brand-line", "AppleMusic"), el("div", "am-settings-title", "Settings"));
    const side = el("div", "am-settings-side");
    const reset = el("button", "am-settings-reset", "Reset to defaults");
    reset.type = "button";
    reset.addEventListener("click", () => {
      // The privacy answer isn't a look setting: Reset never changes it.
      for (const [key, spec] of Object.entries(SCHEMA)) if (key !== "countInstall") settings[key] = spec.def;
      saveSettings();
      refresh();
      syncLyrics();
      syncNativeButtons();
      root.replaceChildren(...panel(root)); // redraw the controls at their defaults
    });
    side.append(brand, tabs, reset);
    return [side, pane];
  }

  function set(key, value) {
    settings[key] = value;
    saveSettings();
    if (value === true && (key === "dynamicColors" || key === "mesh")) refresh();
    if (key === "countInstall") answerInstallCount();
    if (key === "findLyrics") syncLyrics();
    if (key === "upNext") watchUpNext();
    if (key === "trafficLights") syncNativeButtons();
    if (key === "design") setTimeout(fitWindowButtons, 300); // the panels moved: banners follow the page's new top
  }

  function control(key, label, extra) {
    const spec = SCHEMA[key];
    if (key === "accent") return swatches(key, label);
    if (spec.options) return segmented(key, label, spec.options.map((v, i) => [v, extra[i]]));
    if (typeof spec.def === "number") return slider(key, label, extra);
    return toggle(key, label);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function row(key, label, hint, ctl) {
    const node = el("div", "am-settings-row");
    node.dataset.key = key;
    const text = el("div", "am-settings-text");
    text.append(el("div", "am-settings-label", label), el("div", "am-settings-hint", hint));
    node.append(text, ctl);
    return node;
  }

  function toggle(key, label) {
    const sw = el("button", "am-switch");
    sw.type = "button";
    sw.setAttribute("role", "switch");
    sw.setAttribute("aria-label", label);
    sw.setAttribute("aria-checked", String(settings[key]));
    sw.addEventListener("click", () => {
      set(key, !settings[key]);
      sw.setAttribute("aria-checked", String(settings[key]));
    });
    return sw;
  }

  // One-of-many buttons: the segmented control, and the accent swatches.
  function radios(className, key, label, options, make) {
    const group = el("div", className);
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-label", label);
    for (const [value, text] of options) {
      const btn = make(value, text);
      btn.type = "button";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(settings[key] === value));
      btn.addEventListener("click", () => {
        set(key, value);
        for (const b of group.children) b.setAttribute("aria-checked", String(b === btn));
      });
      group.appendChild(btn);
    }
    return group;
  }

  function segmented(key, label, options) {
    return radios("am-segmented", key, label, options, (value, text) => el("button", "", text));
  }

  function swatches(key, label) {
    return radios("am-swatches", key, label, ACCENTS, (hex, name) => {
      const b = el("button", "am-swatch");
      b.setAttribute("aria-label", name);
      b.setAttribute("title", name);
      if (hex) b.style.setProperty("--am-swatch", hex);
      else b.dataset.auto = "";
      return b;
    });
  }

  function slider(key, label, unit) {
    const { min, max } = SCHEMA[key];
    const wrap = el("div", "am-slider");
    const input = el("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = "1";
    input.value = String(settings[key]);
    input.setAttribute("aria-label", label);
    const out = el("span", "am-slider-value");
    const show = () => {
      out.textContent = settings[key] + unit;
      input.style.setProperty("--am-fill", `${((settings[key] - min) / (max - min)) * 100}%`);
    };
    // Applies while dragging; saved once on release.
    input.addEventListener("input", () => {
      settings[key] = sanitize(SCHEMA[key], Number(input.value));
      applySettings();
      show();
    });
    input.addEventListener("change", saveSettings);
    show();
    wrap.append(input, out);
    return wrap;
  }

  boot();
})();
