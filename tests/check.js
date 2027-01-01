// Self-check for the AppleMusic theme. Run: node tests/check.js
// 1. Static audit of manifest.json, color.ini and user.css (the release rules).
// 2. Behavior of theme.js against a stubbed Spotify/DOM: settings, color
//    extraction with the per-scheme readability clamp, mesh crossfade, menu.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let passed = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  passed++;
};

/* ------------------------------------------------------------ static audit */

const manifestText = read("manifest.json");
const manifest = JSON.parse(manifestText);
ok(typeof manifest.name === "string" && manifest.name.trim() && manifest.usercss === "user.css" && manifest.schemes === "color.ini", "manifest fields");
ok(manifest.include.every((u) => !u.includes("USERNAME")), "manifest include URL filled in");
ok(!/,\s*[}\]]/.test(manifestText), "manifest has no trailing commas");

const ini = read("color.ini");
ok(!ini.includes("#"), "color.ini has no #");
const sections = {};
let section = null;
for (const line of ini.split(/\r?\n/)) {
  const head = line.match(/^\[(.+)\]$/);
  if (head) section = sections[head[1]] = {};
  const kv = line.match(/^\s*([\w-]+)\s*=\s*(\S+)\s*$/);
  if (kv && section) section[kv[1]] = kv[2];
}
ok(sections.Dark && sections.Light, "color.ini has [Dark] and [Light]");
ok(Object.values(sections).every((s) => Object.values(s).every((v) => /^[0-9A-Fa-f]{6}$/.test(v))), "color.ini values are 6-digit hex");

// theme.js may be served without a charset: plain ASCII displays right everywhere.
ok(!/[^\x00-\x7f]/.test(read("theme.js")), "theme.js is ASCII-only (non-ASCII text uses \\u escapes)");

// The shipped counter address: https on workers.dev, and the README badge reads the same Worker.
const installUrl = read("theme.js").match(/const INSTALL_URL = "([^"]*)";/)[1];
ok(/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\/install$/.test(installUrl), "INSTALL_URL is an https workers.dev address");
ok(read("README.md").includes(encodeURIComponent(installUrl.replace(/\/install$/, "/badge"))), "README badge reads the same counter");

const css = read("user.css");
const flat = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"[^"]*"/g, '""');
let depth = 0;
for (const ch of flat) {
  if (ch === "{") depth++;
  if (ch === "}") depth--;
  assert.ok(depth >= 0, "user.css closes a brace it never opened");
}
ok(depth === 0, "user.css braces balanced");
// The only remote CSS: Inter, pinned to an exact npm version (immutable once published).
ok(/^@import url\("https:\/\/cdn\.jsdelivr\.net\/npm\/@fontsource-variable\/inter@\d+\.\d+\.\d+\/index\.css"\);/.test(css.trimStart()), "Inter @import first, pinned to an exact version");
ok((css.match(/@import/g) || []).length === 1, "no other remote CSS");

const rules = [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), decl: m[2] }));
const rootRules = rules.filter((r) => r.sel.split(",").some((s) => /\.Root__(top-container|main-view)\s*$/.test(s.trim())));
ok(rootRules.every((r) => !/(^|[;\s])(transform|filter|backdrop-filter|-webkit-backdrop-filter|perspective)\s*:/.test(r.decl)), "no transform/filter/perspective on root containers");
ok(!/rgba?\(\s*\d/.test(flat), "no hardcoded rgba()/rgb() literals");
const blurred = rules.filter((r) => /(^|[;\s])backdrop-filter\s*:\s*var/.test(r.decl)).map((r) => r.sel);
// (Quoted strings are blanked in flat, so data-am-quality="epic" reads as "".)
const epicOnly = (s) => s.startsWith(':root[data-am-quality=""]');
const banner = (s) => s === ':root:not([data-am-blur=""]) .notistack-Snackbar [data-encore-id=""]' || s === ':root:not([data-am-blur=""]) .am-news' || s === ':root:not([data-am-blur=""]) .spicetify-popup:has(.am-settings)';
ok(blurred.every((s) => s === ".Root__now-playing-bar" || s === ".Root__nav-bar" || epicOnly(s) || banner(s)), "backdrop-filter only on bar + sidebar, notification banners, the What's New card and the settings sheet, plus Epic-only surfaces");
ok(blurred.filter(epicOnly).length >= 3 && !blurred.some((s) => /Root__(main-view|top-container)/.test(s)), "Epic frosted glass never touches the root containers");
const transitions = flat.match(/transition\s*:[^;}]+/g) || [];
ok(transitions.every((t) => t.replace(/transition\s*:/, "").split(",").every((p) => /^\s*(transform|opacity|translate|scale)\b/.test(p))), "transitions only transform, opacity, translate and scale");
const keyframes = [...flat.matchAll(/@keyframes[^{]+\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map((m) => m[1]);
ok(keyframes.length === 9 && keyframes.every((k) => [...k.matchAll(/\{([^{}]*)\}/g)].every((f) => f[1].split(";").every((d) => !d.trim() || /^\s*(transform|opacity|scale|translate)\s*:/.test(d)))), "keyframes animate only transform, opacity, scale and translate");
const meshRule = rules.find((r) => r.sel === "#am-mesh-bg");
ok(/z-index:\s*0/.test(meshRule.decl) && /pointer-events:\s*none/.test(meshRule.decl), "mesh is z-index 0 and click-through");
ok(!rules.some((r) => /am-orb/.test(r.sel) && /(^|[;\s])filter\s*:/.test(r.decl)), "orbs use no filter");
const slRefs = flat.match(/[^,{}]*SpicyLyrics[^,{]*/g) || [];
ok(slRefs.every((s) => /:not\(#SpicyLyricsPage \*\)|body:has\(#SpicyLyricsPage\.Fullscreen\)/.test(s)), "Spicy Lyrics only in guards");

/* ---------------------------------------------------- theme.js behavior */

// Minimal DOM: just enough surface for theme.js.
function makeEl(tag) {
  const props = new Map();
  const attrs = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    dataset: {},
    className: "",
    textContent: "",
    listeners: {},
    style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k), props },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k),
    removeAttribute: (k) => attrs.delete(k),
    appendChild: (c) => (el.children.push(c), (c.isConnected = true), c),
    append: (...cs) => cs.forEach((c) => el.children.push(c)),
    replaceChildren: (...cs) => el.children.splice(0, el.children.length, ...cs),
    remove: () => (el.removed = true),
    prepend: (c) => ((c.isConnected = true), el.children.unshift(c)),
    addEventListener: (type, fn) => (el.listeners[type] = fn),
    scrollTo: (o) => (el.scrolled = o),
    close: () => (el.closed = true),
    click: () => el.listeners.click(),
    fire: (type) => el.listeners[type](),
  };
  // No WebGL in Node: theme.js must fall back to the CSS blobs cleanly.
  if (tag === "canvas") el.getContext = (type) => (type === "2d" ? canvasCtx : null);
  return el;
}

// A 16x16 "cover": 60% dark navy, 30% vivid orange, 10% white.
let coverPixels = null;
function setCover(fn) {
  coverPixels = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < 256; i++) coverPixels.set([...fn(i), 255], i * 4);
}
const canvasCtx = {
  clearRect() {},
  drawImage() {},
  getImageData: () => ({ data: coverPixels }),
};

// The first element with this class, anywhere under n.
const byClass = (n, name) => (n.className === name ? n : n.children.map((c) => byClass(c, name)).find(Boolean));

function loadTheme({ stored, mainRgb, noPlayerState, installUrl, counted, asked, scriptSrc, fetch: fetchStub, path, nativeLyrics, windows, volume }) {
  const volumes = []; // levels asked of Spotify
  const volumeBar = makeEl("div"); // Spotify's volume control, when the test has one
  volumeBar.querySelector = (sel) => volumeBar.children.find((c) => "." + c.className === sel) || null;
  const store = new Map(stored === undefined ? [] : [["am_theme_settings", stored]]);
  if (counted) store.set("am_install_counted", "1");
  if (asked) store.set("am_install_asked", "1");
  const keyListeners = new Set();
  // The install-count delay (3 s) is held so tests can run it on demand.
  const later = [];
  const pings = [];
  const html = makeEl("html");
  const body = makeEl("body");
  const events = {};
  const lyricsHost = makeEl("div"); // Spotify's lyrics view
  lyricsHost.isConnected = true;
  lyricsHost.querySelector = () => (nativeLyrics ? makeEl("div") : null); // a line of Spotify's own lyrics
  let reloads = 0;
  const playerState = { isPaused: true, timestamp: 0, positionAsOfTimestamp: 0 };
  const notes = []; // what was sent to Spotify's notifications
  const nav = makeEl("div"); // Spotify's top bar
  const calls = []; // what was asked of Spotify's window services
  const pushed = []; // page changes asked of Spotify
  const fades = []; // view transitions started
  const transportKey = Symbol("EsperantoTransport");
  const transport = { callSingle: (c) => (calls.push({ service: c.service.split(".").pop(), method: c.method, payload: [...c.payload] }), Promise.resolve(c.method === "GetWindowState" ? new Uint8Array([8, 1]) : new Uint8Array(0))) };
  let lyricsTimer = null;
  let playing = true;
  let menuItem = null;
  let modal = null;
  const logs = [];
  const ctx = {
    console: { info: (m) => logs.push(m), log: (m) => logs.push(m), error: (m) => logs.push("ERROR " + m), warn: (m) => logs.push("WARN " + m) },
    // The lyrics timer is held too: tests run it with seekTo().
    requestAnimationFrame: (fn) => void fn(), // the next frame is now
    setTimeout: (fn, ms) => (fn.name === "lyricsTick" ? ((lyricsTimer = fn), 1) : ms >= 3000 ? later.push(fn) : setTimeout(fn, ms >= 1000 ? 0 : ms)), // the 1.5 s wait for Spotify's lyrics is skipped
    clearTimeout: () => (lyricsTimer = null),
    fetch: (url, opts) => (pings.push({ url, opts }), fetchStub ? fetchStub(url) : Promise.resolve({ ok: true })),
    URLSearchParams,
    ...(windows ? { navigator: { platform: "Win32" }, innerWidth: 1600, outerWidth: 1600 } : {}),
    Date, // the host clock, so tests can move it
    location: { reload: () => reloads++ },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) },
    getComputedStyle: () => ({ getPropertyValue: () => mainRgb }),
    Image: class {
      set src(v) {
        this.loaded = v;
        setImmediate(() => this.onload());
      }
    },
    document: {
      documentElement: html,
      body,
      hidden: false,
      currentScript: scriptSrc ? { src: scriptSrc } : null,
      querySelector: (sel) => (sel === ".Root__globalNav" ? nav : volume && sel === ".main-nowPlayingBar-volumeBar" ? volumeBar : path === "/lyrics" ? lyricsHost : null),
      startViewTransition: (cb) => (fades.push(pushed.length), { finished: Promise.resolve(cb()) }), // records what had navigated before the picture
      getElementById: (id) => [...body.children, ...nav.children].find((c) => c.id === id && !c.removed) || null,
      createElement: makeEl,
      addEventListener: (type, fn) => type === "keydown" && keyListeners.add(fn),
      removeEventListener: (type, fn) => keyListeners.delete(fn),
    },
    Spicetify: {
      Player: {
        addEventListener: (type, fn) => (events[type] = fn),
        // Spicetify's isPlaying() throws until the player state exists.
        isPlaying: () => {
          if (noPlayerState) throw new TypeError("Cannot read properties of null (reading 'isPaused')");
          return playing;
        },
        data: { item: { uri: "spotify:track:abc123", metadata: { image_small_url: "spotify:image:abc", title: "Song", artist_name: "Artist", album_title: "Album", duration: "200000" } } },
      },
      // Spicetify.Player.origin is left unset, as on Spotify versions where its helpers break.
      Platform: { Registry: { _map: new Map([[transportKey, transport]]), resolve: (k) => (k === transportKey ? transport : null) }, PlaybackAPI: { getVolume: async () => 0.5, setVolume: (v) => void volumes.push(v) }, History: { location: { pathname: path || "/" }, listen() {}, push: (to) => void pushed.push(to) }, PlayerAPI: { _state: playerState, seekTo: (ms) => (playerState.positionAsOfTimestamp = ms) } },
      Menu: {
        Item: class {
          constructor(name, enabled, onClick) {
            menuItem = { name, onClick };
          }
          register() {
            menuItem.registered = true;
          }
        },
      },
      PopupModal: { display: (m) => (modal = m) },
      React: { createElement: (tag, props, ...kids) => ({ tag, props, kids: kids.filter(Boolean) }) },
      showNotification: (node, isError, ms) => notes.push({ node, isError, ms }),
    },
  };
  ctx.window = ctx;
  // Tests run against the placeholder counter address unless they pass their own.
  const src = read("theme.js").replace(/const INSTALL_URL = "[^"]*";/, `const INSTALL_URL = "${installUrl || "https://applemusic-installs.YOUR-SUBDOMAIN.workers.dev/install"}";`);
  vm.runInNewContext(src, ctx);
  return { volumes, volumeBar, pushed, fades, nav, calls, notes, playerState, lyricsHost, events, reloads: () => reloads, seekTo: (ms) => ((playerState.positionAsOfTimestamp = ms), lyricsTimer?.()), position: () => playerState.positionAsOfTimestamp, ticking: () => !!lyricsTimer, html, body, store, ctx, logs, pings, keyListeners, runLater: () => later.splice(0).forEach((fn) => fn()), songchange: () => events.songchange(), pause: () => ((playing = false), events.onplaypause()), menu: () => menuItem, modal: () => modal };
}

const tick = () => new Promise((r) => setImmediate(r));
const rgbToL = (rgb) => {
  const [r, g, b] = rgb.split(",").map((v) => Number(v) / 255);
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
};

(async () => {
  const orangeCover = (i) => (i < 154 ? [20, 30, 80] : i < 230 ? [240, 120, 20] : [250, 250, 250]);

  // Defaults, dark scheme, vibrant cover.
  setCover(orangeCover);
  let t = loadTheme({ mainRgb: "28,28,30" });
  ok(t.html.dataset.amDesign === "v2" && t.html.dataset.amBar === "bottom" && t.html.dataset.amMesh === "true" && t.html.dataset.amBlur === "true", "default settings applied to <html>: Liquid Glass, whose player sits at the bottom");
  ok(loadTheme({ stored: JSON.stringify({ design: "v1" }), mainRgb: "28,28,30" }).html.dataset.amBar === "top", "the classic design keeps its own bar position");

  // What's New: once, for people who already had the theme.
  {
    const news = (tt) => tt.body.children.find((c) => c.id === "am-news" && !c.removed);
    let n = loadTheme({ mainRgb: "28,28,30" });
    n.runLater();
    ok(!news(n) && n.store.get("am_news_seen") === "2.0", "a first install gets no What's New card, and the version is remembered");
    n = loadTheme({ stored: JSON.stringify({}), mainRgb: "28,28,30", asked: true });
    n.runLater();
    const card = news(n);
    ok(card && !n.store.has("am_news_seen"), "someone who had the theme sees the card until they answer it");
    const [swap] = card.children[card.children.length - 1].children;
    ok(swap.textContent === "Use Classic", "the card offers the other design");
    swap.click();
    ok(n.html.dataset.amDesign === "v1" && n.html.dataset.amBar === "top" && !news(n) && n.store.get("am_news_seen") === "2.0", "Use Classic switches to v1, closes the card and is remembered");
    n = loadTheme({ stored: JSON.stringify({ design: "v1" }), mainRgb: "28,28,30", asked: true });
    n.store.set("am_news_seen", "2.0");
    n.runLater();
    ok(!news(n), "the card is not shown twice");
  }
  await tick();
  await tick();
  const mesh = t.body.children[0];
  ok(mesh.id === "am-mesh-bg" && mesh.children.length === 4, "mesh with 4 orbs is the first child of <body>");
  ok(t.html.dataset.amScheme === "dark", "dark scheme detected");
  const darkAccent = t.html.style.props.get("--am-accent-rgb");
  ok(darkAccent, "accent extracted");
  const [ar, ag, ab] = darkAccent.split(",").map(Number);
  ok(ar > ag && ag > ab, "accent is the orange, not the dominant navy");
  const lDark = rgbToL(darkAccent);
  ok(lDark >= 0.55 - 0.01 && lDark <= 0.7 + 0.01, `dark accent lightness clamped to 55-70% (got ${lDark.toFixed(3)})`);
  const triplet = /^\d{1,3}, \d{1,3}, \d{1,3}$/;
  ok([1, 2, 3, 4].every((n) => triplet.test(t.html.style.props.get(`--am-orb-${n}-rgb`))), "all four --am-orb-N-rgb set as r, g, b triplets");
  ok(mesh.dataset.face === "b" && triplet.test(mesh.style.props.get("--am-orb-1-b")), "new colors written to the hidden face, faces flipped");
  ok(t.logs.includes("[AppleMusic] Aura initialized") && !t.logs.some((l) => /^(ERROR|WARN)/.test(l)), "logs the init message and nothing else noisy");
  ok(t.menu().registered && t.menu().name === "AppleMusic Settings", "profile menu item registered");
  ok(t.html.style.props.get("--am-cover") === 'url("https://i.scdn.co/image/abc")', "LCD cover exposed as --am-cover");
  const v = t.html.style.props;
  ok(v.get("--am-bar-alpha") === "0.3" && v.get("--am-side-alpha") === "0.3" && v.get("--am-blur-radius") === "20px" && v.get("--am-gap") === "8px", "bar tint, sidebar tint, blur strength, panel spacing as CSS variables");
  ok(t.html.dataset.amOutlines === "true" && t.html.dataset.amStripes === "true" && t.html.dataset.amCalmPaused === "true", "outline, stripe and calm toggles mirrored");
  ok(t.html.dataset.amPlaying === "true", "play state mirrored");
  t.pause();
  ok(t.html.dataset.amPlaying === "false", "pause updates the play state");

  // Same cover again: no reload, no face flip.
  t.songchange();
  await tick();
  ok(mesh.dataset.face === "b", "same album does not re-crossfade");

  // Startup before Spotify has a player state: setup still completes.
  t = loadTheme({ mainRgb: "28,28,30", noPlayerState: true });
  await tick();
  await tick();
  ok(t.html.style.props.has("--am-accent-rgb") && t.menu()?.registered, "setup survives isPlaying() throwing at startup");

  // Install count: nothing is sent before the one-time question is answered;
  // Allow sends one empty POST, once per computer; Don't Allow / Escape send nothing.
  const URL_ = "https://installs.example.workers.dev/install";
  const consent = (tt) => tt.body.children.find((c) => c.id === "am-consent" && !c.removed);
  const button = (tt, cls) => consent(tt).children.find((c) => c.className === "am-consent-buttons").children.find((b) => b.className === cls);
  t.runLater();
  ok(t.pings.length === 0 && !consent(t), "placeholder URL: no question, nothing sent");

  t = loadTheme({ mainRgb: "28,28,30", installUrl: URL_ });
  await tick();
  t.runLater();
  ok(consent(t) && t.pings.length === 0, "first run: the question is shown, nothing sent yet");
  const card = consent(t);
  ok(card.tagName === "DIALOG" && card.getAttribute("aria-labelledby") === "am-consent-title" && card.getAttribute("open") === "", "the question is a native dialog (shown with open where showModal is missing)");
  const policy = card.children.find((c) => c.className === "am-consent-note").children[0];
  ok(policy.href === "https://github.com/RealIcy/spicetify-apple-theme/blob/main/PRIVACY.md" && policy.rel === "noopener noreferrer", "links the privacy policy safely");
  button(t, "am-consent-allow").click();
  await tick();
  const ping = t.pings[0];
  ok(t.pings.length === 1 && ping.url === URL_ && ping.opts.method === "POST" && ping.opts.body === undefined && ping.opts.credentials === "omit", "Allow: one empty POST, no body, no cookies");
  ok(!consent(t) && t.store.get("am_install_asked") === "1" && t.store.get("am_install_counted") === "1" && t.html.dataset.amCountInstall === "true", "answer and count remembered, question closed");

  t = loadTheme({ mainRgb: "28,28,30", installUrl: URL_ });
  await tick();
  t.runLater();
  button(t, "am-consent-deny").click();
  await tick();
  ok(t.pings.length === 0 && !consent(t) && t.store.get("am_install_asked") === "1" && t.html.dataset.amCountInstall === "false", "Don't Allow: nothing sent, remembered");

  t = loadTheme({ mainRgb: "28,28,30", installUrl: URL_ });
  await tick();
  t.runLater();
  let prevented = false;
  consent(t).listeners.cancel({ preventDefault: () => (prevented = true) });
  await tick();
  ok(prevented && t.pings.length === 0 && !consent(t) && t.html.dataset.amCountInstall === "false", "Escape (the dialog's cancel) means Don't Allow");

  t = loadTheme({ stored: JSON.stringify({ countInstall: false }), mainRgb: "28,28,30", installUrl: URL_, asked: true });
  await tick();
  t.runLater();
  ok(t.pings.length === 0 && !consent(t), "answered no: never asked again, nothing sent");
  t.menu().onClick();
  const rowsP = {};
  (function walk(n) { if (n.dataset?.key) rowsP[n.dataset.key] = n; else n.children.forEach(walk); })(t.modal().content);
  rowsP.countInstall.children[1].click();
  await tick();
  ok(t.pings.length === 1, "turning Count my install on later in Settings sends it then");

  // Reset to defaults never changes the privacy answer.
  t = loadTheme({ stored: JSON.stringify({ countInstall: false, glass: 60 }), mainRgb: "28,28,30", installUrl: URL_, asked: true });
  await tick();
  t.menu().onClick();
  const resetBtn = byClass(t.modal().content, "am-settings-reset");
  resetBtn.click();
  await tick();
  const after = JSON.parse(t.store.get("am_theme_settings"));
  ok(after.countInstall === false && after.glass === 20 && t.pings.length === 0, "Reset keeps Don't Allow (and sends nothing)");

  t = loadTheme({ mainRgb: "28,28,30", installUrl: URL_, asked: true, counted: true });
  await tick();
  t.runLater();
  ok(t.pings.length === 0 && !consent(t), "never pings twice on the same computer");

  // Update prompt: only for Marketplace installs (loaded from jsDelivr), only
  // once a changed version has been seen twice; Later is remembered.
  {
    const CDN = "https://cdn.jsdelivr.net/gh/RealIcy/spicetify-apple-theme@main/theme.js";
    let version = "v1";
    const cdn = (url) => Promise.resolve({ ok: true, text: () => Promise.resolve(version + url.split("?")[0]) });
    const prompt = (tt) => tt.body.children.find((c) => c.id === "am-update" && !c.removed);
    const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
    const realNow = Date.now;
    let clock = realNow();
    Date.now = () => clock;
    const next = async (tt) => { clock += 31 * 60 * 1000; tt.songchange(); await settle(); };

    t = loadTheme({ mainRgb: "28,28,30", fetch: cdn });
    t.runLater();
    await settle();
    ok(t.pings.length === 0, "manual install: never checks for updates");

    t = loadTheme({ mainRgb: "28,28,30", fetch: cdn, scriptSrc: CDN + "?time=1" });
    t.runLater();
    await settle();
    ok(t.pings.length === 2 && t.pings[0].url.startsWith(CDN + "?time=") && t.pings[1].url.includes("/user.css?time=") && t.pings[0].opts.credentials === "omit", "Marketplace install: reads theme.js and user.css from the CDN it was loaded from");
    t.songchange();
    await settle();
    ok(t.pings.length === 2, "update checks are at most one per 30 minutes");
    await next(t);
    ok(t.pings.length === 4 && !prompt(t), "same files: no prompt");
    version = "v2";
    await next(t);
    ok(!prompt(t), "a changed version is not announced on first sight");
    t.runLater(); // the confirming check, a minute later
    await settle();
    const up = prompt(t);
    ok(up && up.tagName === "DIALOG" && up.className === "am-consent", "seen twice: the Update Available dialog opens in the theme's style");
    const upBtn = (cls) => up.children.find((c) => c.className === "am-consent-buttons").children.find((b) => b.className === cls);
    upBtn("am-consent-deny").click();
    await next(t);
    t.runLater();
    await settle();
    ok(!prompt(t) && t.reloads() === 0, "Later: not asked again for the same version");
    version = "v3";
    await next(t);
    t.runLater();
    await settle();
    const up3 = prompt(t);
    ok(up3, "a newer version asks again");
    up3.children.find((c) => c.className === "am-consent-buttons").children.find((b) => b.className === "am-consent-allow").click();
    ok(t.reloads() === 1, "Restart Now reloads Spotify's window");
    Date.now = realNow;
  }

  // Find missing lyrics: off by default; on, it asks LRCLIB only on Spotify's
  // lyrics page and only when Spotify has no synced lyrics of its own.
  {
    const lrc = (body) => () => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
    const SYNCED = { syncedLyrics: "[00:01.00] one\n[00:05.50] two\n[00:09.00]\nnot a line", plainLyrics: "one\ntwo" };
    const settle = async () => { await new Promise((r) => setTimeout(r, 20)); for (let i = 0; i < 8; i++) await tick(); };
    const shown = (tt) => tt.lyricsHost.children.find((c) => c.className === "am-lyrics" && !c.removed);
    const on = JSON.stringify({ findLyrics: true });

    t = loadTheme({ mainRgb: "28,28,30", path: "/lyrics", fetch: lrc(SYNCED) });
    await settle();
    ok(t.pings.length === 0 && !shown(t), "Find missing lyrics is off by default: nothing is sent");

    t = loadTheme({ stored: on, mainRgb: "28,28,30", path: "/album/x", fetch: lrc(SYNCED) });
    await settle();
    ok(t.pings.length === 0, "no lyrics view open: nothing is sent");

    t = loadTheme({ stored: on, mainRgb: "28,28,30", path: "/lyrics", fetch: lrc(SYNCED), nativeLyrics: true });
    await settle();
    ok(t.pings.length === 0 && !shown(t), "Spotify shows lyrics of its own: nothing is sent, the page is untouched");

    t = loadTheme({ stored: on, mainRgb: "28,28,30", path: "/lyrics", fetch: lrc(SYNCED) });
    await settle();
    const box = shown(t);
    const u = new URL(t.pings[0].url);
    ok(t.pings.length === 1 && u.origin === "https://lrclib.net" && u.searchParams.get("track_name") === "Song" && u.searchParams.get("artist_name") === "Artist" && u.searchParams.get("duration") === "200" && [...u.searchParams.keys()].length === 4 && t.pings[0].opts.credentials === "omit", "asks LRCLIB with title, artist, album and length only");
    ok(box && box.children.length === 4 && box.children[1].textContent === "two" && box.children[1].tagName === "BUTTON" && t.lyricsHost.dataset.amLyrics === "true", "synced lines are shown on Spotify's lyrics page");
    t.seekTo(6000);
    ok(box.children[1].dataset.active === "true" && !box.children[0].dataset.active && box.scrolled, "the line being sung is lit and scrolled to");
    box.children[0].click();
    ok(t.position() === 1000, "clicking a line seeks to it");
    t.seekTo(1000);
    ok(box.children[0].dataset.active === "true" && !box.children[1].dataset.active, "the lit line follows a seek");
    t.songchange();
    ok(box.removed && !t.lyricsHost.dataset.amLyrics && !t.ticking(), "a song change clears the lyrics and stops their timer");

    t = loadTheme({ stored: on, mainRgb: "28,28,30", path: "/lyrics", fetch: lrc({ plainLyrics: "a\nb" }) });
    await settle();
    ok(shown(t)?.dataset.synced === "false" && shown(t).children[0].tagName === "P" && !t.ticking(), "LRCLIB only has plain text: shown unsynced, with no timer");
    t = loadTheme({ stored: on, mainRgb: "28,28,30", path: "/lyrics", fetch: () => Promise.resolve({ ok: false }) });
    await settle();
    ok(!shown(t), "LRCLIB has nothing: the page is untouched");
  }

  // Up Next: one notification, shortly before the song ends, through Spotify's own pop-ups.
  {
    const near = (tt, left) => Object.assign(tt.playerState, { isPaused: false, duration: 200000, timestamp: Date.now(), positionAsOfTimestamp: 200000 - left, item: { uri: "spotify:track:a" }, nextItems: [{ uri: "spotify:track:b", name: "Moonlight <b>", artists: [{ name: "Kali Uchis" }], album: { name: "Red Moon In Venus" }, images: [{ url: "spotify:image:xyz" }] }] });
    const texts = (n) => (typeof n === "string" ? [n] : (n?.kids || []).flatMap(texts));
    t = loadTheme({ mainRgb: "28,28,30" });
    near(t, 60000);
    t.songchange();
    ok(t.notes.length === 0, "Up Next waits until the song is about to end");
    near(t, 8000);
    t.songchange();
    const note = t.notes[0];
    const img = note?.node.kids.find((k) => k.tag === "img");
    ok(t.notes.length === 1 && note.ms === 6000 && note.isError === false && texts(note.node).join("|") === "Up Next|Moonlight <b>|Kali Uchis " + String.fromCharCode(8212) + " Red Moon In Venus", "Up Next shows the next song's title, artist and album, as plain text");
    ok(img?.props.src === "https://i.scdn.co/image/xyz", "Up Next shows the next song's cover");
    t.songchange();
    ok(t.notes.length === 1, "Up Next is shown once per song");
    t = loadTheme({ stored: JSON.stringify({ upNext: false }), mainRgb: "28,28,30" });
    near(t, 8000);
    t.songchange();
    ok(t.notes.length === 0 && t.html.dataset.amUpNext === "false", "Up Next can be turned off");
    t = loadTheme({ mainRgb: "28,28,30" });
    near(t, 8000);
    t.playerState.nextItems[0].images = [{ url: "javascript:alert(1)" }];
    t.songchange();
    ok(t.notes.length === 1 && !t.notes[0].node.kids.some((k) => k.tag === "img"), "a cover that is not a web address is dropped");
    ok(t.html.dataset.amWinButtons === "true" && !t.body.children.some((c) => c.id === "am-winctl"), "the window-button patch is only added on Windows");
  }

  // Traffic lights (Windows): the circles work Spotify's window service, and
  // Windows' own buttons are hidden only once the circles are on screen.
  {
    const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
    const lights = (tt) => tt.nav.children.find((c) => c.id === "am-lights");
    const last = (tt) => tt.calls[tt.calls.length - 1];
    t = loadTheme({ mainRgb: "28,28,30", windows: true });
    await settle();
    const group = lights(t);
    ok(group && group.children.map((b) => b.getAttribute("aria-label")).join() === "Zoom,Minimize,Close" && t.html.dataset.amLights === "on", "on Windows three labelled circles are added: zoom, minimize, close");
    ok(t.calls[0].method === "GetWindowState" && last(t).service === "DesktopUpdateUi" && last(t).method === "SetButtonsVisibility" && last(t).payload.length === 0, "Windows' own buttons are hidden only after the window service answered");
    const heights = (tt) => tt.calls.filter((c) => c.method === "UpdateTitlebarHeight").map((c) => c.payload.join());
    ok(heights(t).pop() === "8,1", "the invisible native buttons' click zone is shrunk to 1 px under the circles");
    group.children[1].click();
    await settle();
    ok(last(t).method === "SetWindowState" && last(t).payload.join() === "8,3", "the yellow circle minimizes");
    group.children[0].click();
    await settle();
    ok(last(t).method === "SetWindowState" && last(t).payload.join() === "8,2", "the green circle maximizes a normal window");
    group.children[2].click();
    await settle();
    ok(last(t).method === "CloseWindow", "the red circle closes");
    t.menu().onClick();
    const lightRow = (function find(n) { return n.dataset?.key === "trafficLights" ? n : n.children.map(find).find(Boolean); })(t.modal().content);
    lightRow.children[1].click();
    await settle();
    ok(t.html.dataset.amLights === "off" && last(t).method === "SetButtonsVisibility" && last(t).payload.join() === "8,1", "turning the setting off brings Windows' own buttons back");
    ok(heights(t).pop() !== "8,1", "and gives the title bar its height back");

    t = loadTheme({ mainRgb: "28,28,30" });
    await settle();
    // Liquid Glass's volume slider: the pointer's height is the level.
    {
      const v = loadTheme({ mainRgb: "28,28,30", volume: true });
      await settle();
      const pop = v.volumeBar.children.find((c) => c.className === "am-volume");
      const track = pop?.children[0];
      const fill = track?.children[0];
      ok(pop && pop.getAttribute("aria-hidden") === "true" && fill.style.transform === "scaleY(0.5)", "the volume slider is added to Spotify's volume control and shows the current level");
      track.getBoundingClientRect = () => ({ top: 100, height: 200 });
      pop.listeners.pointerdown({ clientY: 150, pointerId: 1 });
      ok(fill.style.transform === "scaleY(0.75)" && v.volumes.join() === "0.75" && pop.dataset.drag === "true", "pressing a quarter of the way down sets 75%");
      pop.listeners.pointermove({ clientY: 500 });
      pop.listeners.pointerup({});
      ok(fill.style.transform === "scaleY(0)" && v.volumes.join() === "0.75,0" && !("drag" in pop.dataset), "dragging below the pill stops at silent, and letting go ends the drag");
      pop.listeners.pointermove({ clientY: 120 });
      ok(v.volumes.length === 2, "moving over it without pressing changes nothing");
    }
    const history = t.ctx.Spicetify.Platform.History;
    history.push("/playlist/x");
    ok(t.fades.join() === "0" && t.pushed.join() === "/playlist/x" && t.html.dataset.amPageFade === "true", "going to another page navigates once, inside a cross-fade");
    history.push("/");
    ok(t.fades.length === 1 && t.pushed.length === 2, "the current page (or a second click mid-fade) navigates plainly");
    ok(!lights(t) && t.calls.length === 0, "on other systems nothing is added and nothing is called");
  }

  // Appearance: the injected schemes match color.ini exactly.
  for (const name of ["Dark", "Light"]) {
    t = loadTheme({ stored: JSON.stringify({ appearance: name.toLowerCase() }), mainRgb: "28,28,30" });
    const style = t.html.children.find((c) => c.id === "am-appearance");
    ok(style && Object.entries(sections[name]).every(([k, hex]) => style.textContent.includes(`--spice-${k}: #${hex};`)), `Appearance ${name} injects every [${name}] color from color.ini`);
  }
  t = loadTheme({ stored: JSON.stringify({ appearance: "default" }), mainRgb: "28,28,30" });
  ok(!t.html.children.some((c) => c.id === "am-appearance") && t.html.dataset.amAppearance === "default", "Appearance Default leaves Spicetify's scheme alone");

  // Light scheme clamps to 35-50%.
  t = loadTheme({ mainRgb: "255,255,255" });
  await tick();
  await tick();
  const lLight = rgbToL(t.html.style.props.get("--am-accent-rgb"));
  ok(t.html.dataset.amScheme === "light" && lLight >= 0.35 - 0.01 && lLight <= 0.5 + 0.01, `light accent lightness clamped to 35-50% (got ${lLight.toFixed(3)})`);

  // Greyscale cover: accent falls back to the theme red (inline vars removed).
  setCover((i) => (i % 2 ? [40, 40, 40] : [200, 200, 200]));
  t = loadTheme({ mainRgb: "28,28,30" });
  await tick();
  await tick();
  ok(!t.html.style.props.has("--am-accent-rgb"), "greyscale cover keeps the default accent");

  // Saved settings are sanitized and applied before anything renders.
  setCover(orangeCover);
  t = loadTheme({ stored: JSON.stringify({ design: "v1", bar: "bottom", mesh: false, blur: false, dynamicColors: "yes" }), mainRgb: "28,28,30" });
  ok(t.html.dataset.amBar === "bottom" && t.html.dataset.amMesh === "false" && t.html.dataset.amBlur === "false", "saved settings applied");
  ok(t.html.dataset.amDynamicColors === "true", "non-boolean setting falls back to default");
  t = loadTheme({ stored: "{not json", mainRgb: "28,28,30" });
  ok(t.html.dataset.amDesign === "v2" && t.html.dataset.amMesh === "true", "corrupt storage falls back to defaults");

  // Numbers are clamped and rounded, unknown values fall back.
  t = loadTheme({ stored: JSON.stringify({ glass: 500, radius: 7.6, auraSpeed: "fast", accent: "#123456", auraStyle: "web", font: "comic" }), mainRgb: "28,28,30" });
  const vars = t.html.style.props;
  ok(vars.get("--am-glass-alpha") === "0.95" && vars.get("--am-radius") === "8px" && vars.get("--am-lcd-w") === "560px", "numeric settings clamped/rounded into CSS variables");
  ok(vars.get("--am-aura-time") === "1" && t.html.dataset.amAuraStill === "false", "invalid speed falls back to 100%");
  ok(!vars.has("--am-custom-accent-rgb") && t.html.dataset.amAuraStyle === "web" && t.html.dataset.amFont === "apple", "unknown accent/font rejected, valid style kept");
  ok(t.html.dataset.amHideUpsell === "true" && t.html.dataset.amAlwaysShowTime === "false", "boolean defaults mirrored as data attributes");

  // Epic quality is a valid setting, mirrored for the CSS; Glow is clamped; Depth defaults on.
  t = loadTheme({ stored: JSON.stringify({ quality: "epic", glow: 250 }), mainRgb: "28,28,30" });
  ok(t.html.dataset.amQuality === "epic" && t.html.dataset.amDepth === "true", "Epic quality accepted, depth on by default");
  t.menu().onClick();
  const glowRow = (function find(n) { return n.dataset?.key === "glow" ? n : n.children.map(find).find(Boolean); })(t.modal().content);
  ok(glowRow && glowRow.children[1].children[1].textContent === "100%", "Glow clamped to 100%");

  // Settings modal: every schema key has a row; each control type applies live and persists.
  t = loadTheme({ mainRgb: "28,28,30" });
  await tick();
  t.menu().onClick();
  const content = t.modal().content;
  const rows = {};
  const walk = (n) => (n.dataset?.key ? (rows[n.dataset.key] = n) : n.children.forEach(walk));
  walk(content);
  const saved = () => JSON.parse(t.store.get("am_theme_settings"));
  ok(t.modal().title === "AppleMusic Settings" && Object.keys(rows).length === 37, `modal shows all 37 settings (got ${Object.keys(rows).length})`);
  const control = (key) => rows[key].children[1];
  const meshSwitch = control("mesh");
  meshSwitch.click();
  ok(t.html.dataset.amMesh === "false" && meshSwitch.getAttribute("aria-checked") === "false", "mesh switch applies live");
  ok(saved().mesh === false, "mesh switch persisted");
  const [classicBtn] = control("design").children;
  classicBtn.click();
  ok(t.html.dataset.amDesign === "v1" && t.html.dataset.amBar === "top" && saved().design === "v1", "the Design setting switches to Classic live, and its bar goes back on top");
  const [, bottomBtn] = control("bar").children;
  bottomBtn.click();
  ok(t.html.dataset.amBar === "bottom" && bottomBtn.getAttribute("aria-checked") === "true", "bar position applies live");
  const [range, readout] = control("glass").children;
  range.value = "30";
  range.fire("input");
  ok(t.html.style.props.get("--am-glass-alpha") === "0.3" && readout.textContent === "30%", "slider applies while dragging");
  ok(saved().glass === 20, "slider not saved until released");
  range.fire("change");
  ok(saved().glass === 30, "slider saved on release");
  const speed = control("auraSpeed").children[0];
  speed.value = "0";
  speed.fire("input");
  ok(t.html.dataset.amAuraStill === "true", "speed 0% pauses the blobs");
  const pink = control("accent").children.find((b) => b.getAttribute("aria-label") === "Pink");
  pink.click();
  ok(t.html.style.props.get("--am-custom-accent-rgb") === "255, 55, 95" && pink.getAttribute("aria-checked") === "true", "accent swatch applies");
  control("auraStyle").children[3].click();
  ok(t.html.dataset.amAuraStyle === "blobs", "aura style applies live");
  // Tabs: one per section, the first open; clicking another shows its rows and hides the rest.
  const tabs = byClass(content, "am-settings-tabs").children;
  const groups = byClass(content, "am-settings-body").children;
  const open = () => groups.map((g) => !g.hidden).join("");
  ok(tabs.length === 7 && groups.length === 7 && open() === "truefalsefalsefalsefalsefalsefalse" && tabs[0].getAttribute("aria-selected") === "true", "settings open on the first of 7 tabs");
  tabs[2].click();
  ok(open() === "falsefalsetruefalsefalsefalsefalse" && tabs[2].getAttribute("aria-selected") === "true" && tabs[0].getAttribute("aria-selected") === "false" && byClass(content, "am-settings-pane-title").textContent === "Background" && tabs[2].dataset.tab === "background", "clicking a tab shows its rows and title");
  const reset = byClass(content, "am-settings-reset");
  reset.click();
  ok(t.html.dataset.amMesh === "true" && t.html.dataset.amDesign === "v2" && saved().bar === "top" && !t.html.style.props.has("--am-custom-accent-rgb") && saved().glass === 20, "reset restores defaults");
  ok(content.children.length === 2 && !byClass(content, "am-settings-body").children[2].hidden, "reset redraws the panel on the same tab");

  console.log(`All ${passed} checks passed.`);
})().catch((e) => {
  console.error("FAIL:", e.message);
  process.exit(1);
});
