# Install counter: one-time setup (for the theme's author)

This deploys the free Cloudflare Worker in this folder. It counts installs, posts to your Discord, and serves the number for the README badge. Everything stays on Cloudflare's free plan: 100,000 requests a day for Workers, and D1 as the database. No credit card is needed.

You need:
- a free [Cloudflare account](https://dash.cloudflare.com/sign-up);
- [Node.js](https://nodejs.org) (LTS);
- a Discord server where you can manage webhooks.

## 1. Log in and create the database

In PowerShell, inside this `analytics` folder:

```powershell
npx wrangler login
npx wrangler d1 create applemusic-installs
```

The second command prints a `database_id`. Paste it into `wrangler.toml` in place of `PASTE-YOUR-DATABASE-ID-HERE`. Then create the table:

```powershell
npx wrangler d1 execute applemusic-installs --remote --file=schema.sql
```

## 2. Deploy

```powershell
npx wrangler deploy
```

It prints your Worker's address, for example `https://applemusic-installs.rain.workers.dev`.

The first time, Cloudflare may ask you to pick your `workers.dev` subdomain.

## 3. Connect Discord

1. In Discord, open **Server Settings → Integrations → Webhooks → New Webhook**.
2. Pick the channel, then **Copy Webhook URL**.
3. Store it as a secret, so it's never in your code or on GitHub:

```powershell
npx wrangler secret put DISCORD_WEBHOOK
```

Paste the URL when asked. It takes effect immediately.

## 3b. Add the scrambling key

The Worker turns each connection's address into a one-way code with a secret key (see PRIVACY.md). Without the key, it counts nothing. Generate a random key and store it as a secret:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
npx wrangler secret put IP_HASH_KEY
```

Paste the generated key when asked. Don't save it anywhere else. If it ever leaks, replace it with a new one the same way: existing counts are unaffected.

## 4. Point the theme and the README at it

In both places below, replace `YOUR-SUBDOMAIN` with your subdomain from step 2:

- **`theme.js`:** `const INSTALL_URL = "https://applemusic-installs.YOUR-SUBDOMAIN.workers.dev/install";`
- **`README.md`:** the installs badge at the top.

Commit and push. To get the new `theme.js` to Marketplace users right away instead of after jsDelivr's cache expires (up to 12 hours), open `https://purge.jsdelivr.net/gh/RealIcy/spicetify-apple-theme@main/theme.js` once.

## 5. Test it

```powershell
curl.exe -X POST -H "Origin: https://xpui.app.spotify.com" https://applemusic-installs.YOUR-SUBDOMAIN.workers.dev/install
curl.exe https://applemusic-installs.YOUR-SUBDOMAIN.workers.dev/stats
```

A Discord message should appear, and `/stats` should show `{"installs":1}`. To set the count back to zero after testing:

```powershell
npx wrangler d1 execute applemusic-installs --remote --command "DELETE FROM counters WHERE name LIKE 'day:%' OR name LIKE 'minute:%'; UPDATE counters SET value = 0"
```

## Notes

- **One message a minute:** Discord gets at most one message a minute. Installs that arrive close together are reported together, either in the next message or by the hourly check.
- **What counts as an install:** a computer is counted once, after its user chooses **Allow** in the one-time prompt, or turns on **Count my install** later. People who already had the theme see the prompt once after they update.
- **Fake pings:** the count is a good indicator, not an audited number. Anything inside `theme.js` (a key, a token) is public, so the Worker relies on things a script can't fake:
  - it only accepts pings from Spotify's own window, so no website can inflate the total;
  - each internet connection counts at most **3 installs a day**. The connection comes from Cloudflare, not the request, so faking it takes a separate real internet connection for every 3 fakes. IPv6 is grouped per household block (/56).
  - at most 10 a minute per Worker instance and 30 a minute overall;
  - it counts at most **1,000 a day** (`DAILY_LIMIT` in `worker.js`).

  So the worst a fake-traffic script can do is +1,000 for that day. Over-limit requests get the normal reply, so the script can't tell. A run of "30 new installs" every minute in Discord means someone is faking it.
- **What it stores:** installs per day (`day:<n>`, the total is their sum), one-day connection codes for the 3-per-connection limit (`net:<n>:<code>`, made with your `IP_HASH_KEY` and deleted when the day ends), per-minute tallies (`minute:<n>`, deleted after two minutes), and `notified_total` / `last_notify` for Discord. No IP address is ever stored, and logging is off in `wrangler.toml`. [PRIVACY.md](../PRIVACY.md) describes this for users; keep it accurate if you change the Worker.
