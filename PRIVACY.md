# Privacy policy

**Effective:** 12 December 2026
**Applies to:** the AppleMusic theme for Spicetify ("the theme"), published at [github.com/RealIcy/spicetify-apple-theme](https://github.com/RealIcy/spicetify-apple-theme).

## In short

- The theme asks you **once**. Nothing is sent unless you choose **Allow**.
- If you allow it, your Spotify sends **one empty request, once per computer**, so the creator can see how many people use the theme.
- What's kept is the **number of installs per day**. Nothing that identifies you is stored.
- **Find missing lyrics** is a separate setting that is **off unless you turn it on**. While on, it looks songs up on LRCLIB, a lyrics database not run by the theme's creator.

## When the theme sends something, and what

The theme sends a request only after you choose **Allow** in the "Count this install?" prompt, or turn on **AppleMusic Settings → Privacy → Count my install**. It then sends a single HTTPS request to the theme's install counter, once per computer, and never again on that computer.

**The request contains nothing:**
- no body;
- no cookies;
- no identifier;
- no information about your Spotify account, your music or your settings.

Like every request on the internet, it reaches the server over your connection. The server can therefore see:
- your **IP address**;
- the standard details your Spotify app includes with web requests, such as its version and that the request comes from Spotify.

The server ignores everything except the two things below.

## What the server does with it

1. **It checks the request comes from Spotify's own window,** so websites can't send fake installs.
2. **It turns your IP address into a code that can't be reversed.** As the request arrives, the address is combined with a secret key and today's date (UTC) through a one-way function (HMAC-SHA-256).
   - For IPv6, only the network block a household is given (/56) is used.
   - The **IP address itself is never stored or logged.**
   - The code is used for one thing only: at most 3 installs per internet connection count per day, so nobody can fake installs from one connection.
   - **Codes are deleted when the day ends (UTC),** within about an hour of midnight by an automatic cleanup. That's never more than about 25 hours after your request.
   - Codes from different days can't be linked to each other, and nobody, including the theme's creator, can turn a code back into an address.
3. **It adds 1 to today's install count,** unless an abuse limit is reached. The limits are 3 per connection per day, 30 per minute in total and 1,000 per day in total.

**What is stored long-term:**
- the number of installs per day;
- two numbers the server uses to post install updates to the creator's Discord.

Request logging is turned off.

The server's complete code is public: [`analytics/worker.js`](analytics/worker.js).

## Find missing lyrics (optional, off by default)

If you turn on **AppleMusic Settings → Lyrics → Find missing lyrics**, the theme looks up lyrics for songs Spotify has none for.

- **When:** only while Spotify's lyrics page is open, and only for a song Spotify shows no lyrics for.
- **What is sent:** the song's **title, artist, album and length**, in one HTTPS request to [lrclib.net](https://lrclib.net). No cookies, no account, no identifier. Like any request, it reaches LRCLIB over your connection, so LRCLIB can see your IP address.
- **Who receives it:** LRCLIB, a free and open lyrics database. It is not run by the theme's creator, and the creator never sees these requests.
- **Turning it off** stops the requests immediately. Nothing is stored on your computer except the setting itself.

## Update checks (Marketplace installs)

When installed through the Spicetify Marketplace, the theme's two files (`theme.js` and `user.css`) are loaded from jsDelivr every time Spotify starts. While Spotify stays open, the theme re-downloads the same two files from jsDelivr (at most every 30 minutes) to see whether a new version is out, and offers a restart if so. These requests contain nothing about you, and they go to jsDelivr only. Manual installs never do this.

## What is never collected

The theme's creator and the install counter never collect:
- your name, email, username or Spotify account ID;
- login tokens;
- what you listen to, your playlists or your settings (the optional lyrics lookup above goes to LRCLIB, not to the creator);
- device identifiers or location;
- browser fingerprints;
- cookies.

## Who else is involved

- **Cloudflare, Inc.** hosts the install counter (Cloudflare Workers and D1). As the host, it handles the request to deliver it, under [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).
- **Discord** receives messages like "Someone just installed the theme! Total installs: 120" in the creator's Discord server. They contain only the count.
- **shields.io / GitHub** fetch the total count to show the badge on the GitHub page. They never receive anything about you from the theme.
- **LRCLIB** answers lyrics lookups, only if you turned on **Find missing lyrics**.
- **jsDelivr** serves the theme's font (Inter) and, for Marketplace installs, the theme's script and style sheet (at launch and for update checks), like any website loads a font or script. See [jsDelivr's privacy policy](https://www.jsdelivr.com/terms/privacy-policy-jsdelivr-net).
- Album covers and Canvas videos come from Spotify itself, exactly as Spotify already shows them.

## Your choices

- **Don't Allow** in the prompt, or pressing Escape, means nothing is ever sent.
- You can change your answer any time in **AppleMusic Settings → Privacy → Count my install**. Turning it on later sends the one request then. **Reset to defaults** never changes this choice.
- If your install was already counted, there's nothing to remove: the count holds no information about you.

## What the theme keeps on your computer

The theme saves a few entries in Spotify's local storage on your computer:
- `am_theme_settings`: your theme settings;
- `am_install_asked`: whether you've answered the prompt;
- `am_install_counted`: whether your install was counted;
- `am_news_seen`: which "What's New" card you have already seen.

They never leave your computer.

## Access and deletion

The server keeps no information that identifies you, so there's no personal data that could be looked up, exported or deleted for you. The temporary connection code deletes itself within about a day.

## Changes to this policy

Changes are published in this file with a new effective date. If the theme ever wants to collect anything beyond what's described here, it will ask you again before sending it.

## Contact

Open an issue on [GitHub](https://github.com/RealIcy/spicetify-apple-theme/issues). For security problems, follow [SECURITY.md](SECURITY.md).
