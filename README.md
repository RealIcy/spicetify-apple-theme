<div align="center">

# AppleMusic for Spicetify

**Spotify with the look and feel of Apple Music: a living, artwork-colored background, frosted glass panels, and a floating capsule player.**

![Spicetify](https://img.shields.io/badge/Spicetify-2.46%2B-1ed760?style=flat-square)
![Spotify](https://img.shields.io/badge/Spotify-1.2.x%E2%80%931.3.x-1db954?style=flat-square)
![Designs](https://img.shields.io/badge/designs-Liquid%20Glass%20%7C%20Classic-bf5af2?style=flat-square)
![Schemes](https://img.shields.io/badge/schemes-Dark%20%7C%20Light-fa243c?style=flat-square)
![Spicy Lyrics](https://img.shields.io/badge/Spicy%20Lyrics-compatible-ff375f?style=flat-square)
![Installs](https://img.shields.io/endpoint?url=https%3A%2F%2Fapplemusic-installs.realicy.workers.dev%2Fbadge&style=flat-square&cacheSeconds=600)

![The Liquid Glass design: floating glass sidebars, a capsule player at the bottom and the artwork-colored background](preview.png)

<sub><b>Liquid Glass (v2)</b>, the default design. All artwork and names in the screenshots are placeholders.</sub>

**[Install](#install)** · **[Two designs](#two-designs)** · **[What's new](#whats-new-in-20)** · **[Settings](#using-the-theme)** · **[Privacy](#privacy)** · **[Troubleshooting](#troubleshooting)**

</div>

---

## Two designs

The theme ships with two layouts. Switch between them any time in **AppleMusic Settings → Design**; everything else (background, colors, glass, lyrics, notifications) works the same in both.

| | Liquid Glass (v2) | Classic (v1) |
| --- | --- | --- |
| **Player** | A capsule floating over the bottom of the page: cover, title and like button on the left, controls over the progress bar in the middle. | The Apple Music bar on top, with a centered LCD display showing the cover, title, artist and a hairline scrubber. Can also sit at the bottom. |
| **Panels** | Your Library and Now Playing float as rounded glass islands; the page lies straight on the background. | Three glass panels side by side, with the page in its own panel. |
| **Top bar** | With the library open, it rises to the top of the window and holds back/forward, your extension buttons and your profile picture. Search centers over the page. | Spotify's own top bar. |
| **Volume** | One speaker button. Pointing at it raises a vertical slider that follows the pointer exactly. | Spotify's sideways slider, leading the right-hand group. |

<p align="center">
  <img src="preview-classic.png" alt="The Classic design in Light and Dark: the LCD player bar on top and three glass panels" width="820"><br>
  <sub><b>Classic (v1)</b>, shown in Light (left) and Dark (right).</sub>
</p>

## What's new in 2.0

- **Liquid Glass (v2)**, the new default design described above. Classic is one click away, and a small "What's New" card offers the switch the first time you open Spotify after updating.
- **A volume slider that glides** (Liquid Glass): no steps, and it stays in sync with volume keys and other devices.
- **Updated for Spotify 1.3.14 and Spicetify 2.47.**
- **Fixes:** Home's shortcut tiles are glass instead of solid grey, and with Spicy Lyrics installed the progress bar stays centered (Liquid Glass) and the scrub line starts at the cover again (Classic).

## Highlights

- **🎨 Apple Music aura.** The playing cover, or the track's Canvas video, becomes a slowly flowing background behind the whole app, in the artwork's own colors. It crossfades on every song change.
- **💧 Two designs.** Liquid Glass or Classic, [as above](#two-designs).
- **🪟 Glass everywhere.** Translucent panels, frosted bars and sidebars, rounded corners, and real blacks.
- **🌗 Dark & Light.** Switch instantly in the theme's settings, or set **Auto** to follow Windows / macOS.
- **🎯 Dynamic accent.** Sliders, toggles and highlights take on the cover's color, adjusted so text always stays readable.
- **⚙️ 35+ settings** in an in-app panel styled like macOS System Settings. No config files needed.
- **🚀 From low-end to Epic.** Eco quality runs at 15 fps; **Epic** runs at your monitor's refresh rate with HDR glow, a depth layer and frosted menus.
- **🎶 Apple-style lyrics.** Spotify's own lyrics page gets large bold lines over the flowing background. Optionally, songs Spotify has no lyrics for get synced lyrics from [LRCLIB](https://lrclib.net).
- **💬 Themed notifications.** Spotify's pop-ups ("Added to Liked Songs", "Added to playlist" and the rest) appear as frosted-glass banners at the top center, and an **Up Next** banner shows the next song's cover, title, artist and album shortly before the current one ends.
- **🚦 Traffic-light window buttons.** On Windows, green, yellow and red circles replace the minimize, maximize and close buttons at the top right, like a Mac window.
- **🔔 Update prompt.** Marketplace installs get an "Update Available" prompt with a Restart button when a new version is out, even while Spotify is open.
- **🎤 Spicy Lyrics friendly.** Its button, fullscreen and cinema modes are never covered or broken.

## Install

### Option 1: Spicetify Marketplace (easiest)

1. Install [Spicetify](https://spicetify.app) and the [Marketplace](https://github.com/spicetify/marketplace).
2. In Spotify, open **Marketplace → Themes**, search for **Apple**, and click **Install**.
3. Pick **Dark** or **Light** in the scheme dropdown. You can also switch later from inside the theme.

### Option 2: Manual install

1. Download this repository (**Code → Download ZIP**) and unzip it.
2. Copy `color.ini`, `user.css` and `theme.js` into a folder named **`AppleMusic`** inside your Spicetify Themes folder.
3. Run the commands for your system.

**Windows (PowerShell), from the unzipped folder:**

```powershell
$dest = "$env:APPDATA\spicetify\Themes\AppleMusic"
New-Item -ItemType Directory -Force $dest | Out-Null
Copy-Item color.ini, user.css, theme.js $dest
spicetify config current_theme AppleMusic color_scheme Dark inject_css 1 replace_colors 1 overwrite_assets 1 inject_theme_js 1
spicetify apply
```

**macOS / Linux:**

```sh
mkdir -p ~/.config/spicetify/Themes/AppleMusic
cp color.ini user.css theme.js ~/.config/spicetify/Themes/AppleMusic/
spicetify config current_theme AppleMusic color_scheme Dark inject_css 1 replace_colors 1 overwrite_assets 1 inject_theme_js 1
spicetify apply
```

> [!IMPORTANT]
> `inject_theme_js 1` is required. Without it you only get the static layout: no animated background, settings panel or dynamic colors.

### Uninstall

```sh
spicetify config current_theme " "
spicetify apply
```

## Using the theme

Click your **profile picture → AppleMusic Settings**. Every change applies instantly and is remembered. (In Liquid Glass with the library open, your profile picture is at the top right of the library panel.)

### Background styles

| Style | Look |
| --- | --- |
| **Apple Music** *(default)* | The flowing gradient of the Apple Music app: the artwork stretched through softly bending, drifting curves. |
| **Liquid** | A swirling, saturated liquid, like the Spicy Lyrics background. |
| **Apple Web** | The darker, deeper background from Apple Music on the web. |
| **Blobs** | Lightweight CSS gradients for older PCs; also the automatic fallback without WebGL. |

When a track has a Spotify **Canvas** or a music video is playing, the background follows the video instead of the cover.

### Quality

| Quality | Frame rate | Best for |
| --- | --- | --- |
| Eco | 15 fps, low resolution | Laptops on battery, older PCs |
| Balanced *(default)* | 30 fps | Most PCs |
| High | 60 fps, full resolution | Gaming PCs |
| **Epic** | Your monitor's refresh rate (120/144/165 Hz) | Dedicated GPUs. Adds 4× artwork detail, a denser mesh, HDR **Glow**, a **Depth layer** and frosted menus, popovers and dialogs. |

Epic switches to WebGL 2 on your dedicated GPU and falls back gracefully if something isn't supported.

<details>
<summary><b>All settings</b></summary>

| Section | Setting | What it does |
| --- | --- | --- |
| Design | Design | **Liquid Glass** (v2): floating glass panels and a capsule player. **Classic** (v1): the original layout. |
| Player bar | Position | *(Classic)* **Top** (Apple Music) or **Bottom** (classic Spotify). |
| | Bar tint | How solid the player bar or capsule is. Lower shows more of the background. |
| | Display width | *(Classic)* Width of the now-playing display (400–800 px). |
| | Always show times | *(Classic)* Elapsed and total time stay visible instead of appearing on hover. |
| | Up Next notification | Shows the next song shortly before the current one ends. |
| | Traffic-light buttons | Windows: green, yellow and red circles for zoom, minimize and close, in place of Windows' own buttons. While on, Spotify's "..." menu button is hidden too; press Alt to open that menu. |
| | Blend window buttons | Windows, dark appearance, with traffic lights off: removes the dark strip behind Windows' own buttons. |
| Background | Animated background | Turns the background on or off. |
| | Style | Apple Music, Liquid, Apple Web or Blobs. |
| | Source | **Video + cover** follows the Canvas or music video, **Cover only** doesn't. |
| | Speed | 0–300%. 0% holds a still picture. |
| | Calm when paused | The background slows to a drift while music is paused. |
| | Scale | Zoom into the artwork. |
| | Softness | How strongly the artwork is blurred. |
| | Saturation | Color intensity. |
| | Brightness | Lower it if text gets hard to read. |
| | Vignette | How much the window edges darken. |
| | Quality | Eco, Balanced, High or Epic (see above). |
| | Glow | *(Epic)* How much bright areas bleed light. |
| | Depth layer | *(Epic)* A slower second layer showing through drifting pockets. Blacks stay black. |
| Glass | Frosted glass | Blur behind the bar and sidebar. Turn it off on low-end PCs. |
| | Animations | Pages, menus and dialogs ease in, covers lift on hover. Off automatically when Windows' reduced motion is on. |
| | Blur strength | How frosted the glass is. |
| | Panel tint / Sidebar tint | How solid the main page and the sidebars are. In Liquid Glass, Panel tint veils the whole window. |
| | Corner radius | Rounding of panels, cards, covers and menus. |
| | Panel spacing | Gaps between panels. |
| | Panel outlines | Thin edges around panels. |
| Color & text | Appearance | **Default** (scheme picked in Spicetify), **Dark**, **Light** or **Auto** (follows your OS). |
| | Dynamic album colors | Accent color follows the cover. |
| | Accent color | macOS accent colors, used when dynamic colors are off. |
| | Font | **SF Pro / Inter** or Spotify's own font. |
| | Striped track lists | Alternate row shading in playlists and albums. |
| | Hide upgrade buttons | Hides Premium and app download prompts. |
| Lyrics | Find missing lyrics | Off by default. When Spotify has no lyrics for a song, shows lyrics from LRCLIB on Spotify's lyrics page, synced where possible. Sends the song's title, artist, album and length to lrclib.net. |
| Privacy | Count my install | Off until you answer the one-time prompt. When on, one empty "installed" signal is sent, once per computer. See the [privacy policy](PRIVACY.md). |

**Reset to defaults** is at the bottom of the panel. The theme also respects your system's **Reduce motion** setting.

</details>

### Customizing colors

Edit `color.ini` to change any color of either scheme. Besides Spicetify's standard keys there are two theme keys:

- `glass`: the tint of the translucent panels;
- `aura`: the base color under the background.

Run `spicetify apply` afterwards.

## Privacy

**The theme asks before sending anything, and never sends anything about you.**

The installs badge at the top counts people who chose to be counted:
- **You're asked once.** The first time the theme runs, a "Count this install?" prompt explains what happens. **Don't Allow** (or Escape) means nothing is ever sent.
- **If you allow it,** Spotify sends one empty "installed" request, once per computer. It contains no name, account, songs, settings or cookies.
- **Your internet address is only used scrambled.** To stop fake installs, the server turns it into a one-way code with a secret key and today's date. That code lets each connection count at most 3 installs a day, and it's deleted when the day ends. The address itself is never stored or logged.
- **Only the number of installs per day is kept.**
- **You can change your mind** any time in **AppleMusic Settings → Privacy → Count my install**.

Two other things can reach the internet, and neither goes to the theme's creator:
- **Find missing lyrics** is off unless you turn it on. While on, the title, artist, album and length of a song without lyrics are sent to [LRCLIB](https://lrclib.net) to look its lyrics up, only while Spotify's lyrics page is open.
- **Update checks** (Marketplace installs only) re-download the theme's own two files from jsDelivr, the same place they're loaded from at every launch. Nothing about you is included.

Full details: **[Privacy policy](PRIVACY.md)**. The server's code is public: [`analytics/worker.js`](analytics/worker.js).

## Spicy Lyrics

Works out of the box with [Spicy Lyrics](https://github.com/Spikerko/spicy-lyrics):
- the theme never styles, hides or resizes its page (the lyrics styling and **Find missing lyrics** only apply to Spotify's own lyrics page);
- it never traps its fullscreen overlay;
- it steps aside, hiding the bar and pausing the background, while Spicy Lyrics fullscreen or cinema mode is open.

## Troubleshooting

<details>
<summary><b>"Theme AppleMusic not found"</b></summary>

The folder must be named exactly `AppleMusic` and must contain `color.ini`, `user.css` and `theme.js`:
- Windows: `%APPDATA%\spicetify\Themes\AppleMusic`
- macOS / Linux: `~/.config/spicetify/Themes/AppleMusic`
</details>

<details>
<summary><b>No animated background, and no "AppleMusic Settings" in the menu</b></summary>

Turn on theme scripts, then re-apply:

```sh
spicetify config inject_theme_js 1
spicetify apply
```
</details>

<details>
<summary><b>The theme disappeared after a Spotify update</b></summary>

Spotify updates remove Spicetify. Re-apply with:

```sh
spicetify backup apply
```
</details>

<details>
<summary><b>Spotify feels slow</b></summary>

In AppleMusic Settings, try these in order:
1. **Quality → Eco**.
2. **Style → Blobs**.
3. Turn off **Frosted glass**.
</details>

<details>
<summary><b>The background doesn't follow the Canvas video</b></summary>

Spotify only plays the Canvas while the **Now Playing** panel is open. Some videos are copy-protected and can't be read; the theme then falls back to the cover automatically.
</details>

## Fonts

**Inter** loads automatically, so there's nothing to install. If Apple's **SF Pro** is installed it's used first ([developer.apple.com/fonts](https://developer.apple.com/fonts/)). Check Apple's license before installing it on a non-Apple system.

## Development

```sh
node tests/check.js
node analytics/test.mjs   # install counter: abuse limits, on a real SQLite database (Node 22.5+)
```

Audits the release rules and runs `theme.js` against a stubbed Spotify to test:
- settings, the color extraction and the Dark/Light schemes;
- every control in the settings panel, both designs and the What's New card;
- the update prompt, lyrics, notifications, window buttons, page fades and the volume slider.

The rules audited:
- valid manifest and color file;
- Spicy Lyrics safety;
- animation limited to transform, opacity, translate and scale;
- backdrop blur only on the surfaces allowed to have it.

The theme only targets Spotify's stable class names and `data-testid`s, never hashed classes. It's built against Spotify 1.3.14 with Spicetify 2.47.

## License

Free to use, **not** free to copy. You can install and use AppleMusic for personal use and customize it on your own device. You may not re-upload, redistribute, sell or republish it (modified or not), or reuse its code in other projects, without permission. Pull requests are welcome. See [LICENSE](LICENSE) for the full terms.

## Credits

- The Liquid Glass (v2) layout follows the look of [Mystify](https://github.com/Angelydapeely56/Mystify)'s Liquid Glass layout (MIT). No code is shared: Mystify is a native app, and this is CSS written for Spotify's own interface.
- Background techniques were inspired by public write-ups:
  - Apple Music web's lyrics scene;
  - the gradient-mesh approach popularized by [Apple Music-like Lyrics](https://github.com/Steve-xmh/applemusic-like-lyrics);
  - the [Kawarp](https://github.com/better-lyrics/kawarp) warp used by Spicy Lyrics.

  All shader code here is original.
- Missing lyrics come from [LRCLIB](https://lrclib.net), a free and open lyrics database.
- [Inter](https://rsms.me/inter/) by Rasmus Andersson (OFL), served from a pinned [Fontsource](https://fontsource.org) release.
- Built on [Spicetify](https://spicetify.app).

---

<sub>Not affiliated with, endorsed by, or sponsored by Apple Inc. or Spotify AB. "Apple Music" and "macOS" are trademarks of Apple Inc. "Spotify" is a trademark of Spotify AB.</sub>
