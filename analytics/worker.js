// Install counter for the AppleMusic Spicetify theme (Cloudflare Worker, free plan).
// The privacy policy (PRIVACY.md) describes exactly what this file does.
//
// What it stores: named numbers, and nothing else.
//   day:<n>             installs counted on day n (UTC); the total is their sum
//   net:<n>:<code>      installs from one internet connection on day n, keyed by a
//                       scrambled code (see networkCode); deleted when the day ends
//   minute:<n>          pings seen in minute n (abuse limit; deleted after 2 minutes)
//   notified_total      how many installs Discord has already been told about
//   last_notify         when it last posted to Discord (for the 1-per-minute limit)
//
// What it never does: store or log an IP address, read cookies, headers (other
// than Origin, and the connection address Cloudflare provides) or a request
// body (the theme sends none). There is no user ID of any kind. Logging is off
// in wrangler.toml.
//
//   POST /install  add 1 to the total (sent once per computer, only after the
//                  user allows it in the theme's pop-up)
//   GET  /badge    the total, in shields.io's badge format
//   GET  /stats    the total, as JSON

const SPOTIFY_ORIGIN = "https://xpui.app.spotify.com";
const DISCORD_COOLDOWN_MS = 60_000; // at most one Discord message a minute

// Abuse limits. Real installs never come close to them.
const PER_NETWORK_PER_DAY = 3; // one internet connection: a family can share one, a script can't multiply it
const INSTANCE_PER_MINUTE = 10; // per Worker instance, in memory: free, stops floods before D1
const GLOBAL_PER_MINUTE = 30; // all instances together
const DAILY_LIMIT = 1000; // hard ceiling per day, whatever happens; raise it if you ever need to

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "X-Content-Type-Options": "nosniff",
};

let instanceMinute = 0;
let instanceCount = 0;

function instanceAllows(minute) {
  if (minute !== instanceMinute) {
    instanceMinute = minute;
    instanceCount = 0;
  }
  return ++instanceCount <= INSTANCE_PER_MINUTE;
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: HEADERS });

    if (pathname === "/install" && request.method === "POST") {
      // Only Spotify's own window counts, so no web page can inflate the total.
      if (request.headers.get("Origin") !== SPOTIFY_ORIGIN) return new Response(null, { status: 403, headers: HEADERS });
      // Without the secret key there is no safe way to tell connections apart:
      // count nothing (the theme tries again next launch).
      if (!env.IP_HASH_KEY) return new Response(null, { status: 503, headers: HEADERS });
      const minute = Math.floor(Date.now() / 60_000);
      const network = await networkCode(request, env, Math.floor(minute / 1440));
      // Over a limit: the same answer as a counted install, so a script can't
      // tell it is being ignored.
      if (network && instanceAllows(minute) && (await countInstall(env, minute, network))) ctx.waitUntil(notifyDiscord(env));
      return new Response(null, { status: 204, headers: HEADERS });
    }

    // The bare address: a plain-text note for anyone who finds it in theme.js.
    if (request.method === "GET" && pathname === "/") {
      const installs = await total(env);
      const text = [
        "AppleMusic for Spicetify: install counter",
        "",
        `Installs so far: ${installs.toLocaleString("en-US")}`,
        "",
        "It only counts installs from people who choose Allow in the theme's",
        "one-time prompt, and it stores nothing about anyone: only the number",
        "of installs per day.",
        "",
        "Privacy policy: https://github.com/RealIcy/spicetify-apple-theme/blob/main/PRIVACY.md",
        "Theme: https://github.com/RealIcy/spicetify-apple-theme",
        "",
      ].join("\n");
      return new Response(text, { headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" } });
    }

    if (request.method === "GET" && (pathname === "/badge" || pathname === "/stats")) {
      const installs = await total(env);
      const body =
        pathname === "/badge"
          ? { schemaVersion: 1, label: "installs", message: installs.toLocaleString("en-US"), color: "fa243c" }
          : { installs };
      return Response.json(body, { headers: { ...HEADERS, "Cache-Control": "public, max-age=300" } });
    }

    return new Response("Not found", { status: 404, headers: HEADERS });
  },

  // Hourly (see wrangler.toml): announce installs the per-minute Discord limit
  // held back, and delete every per-minute tally and every connection code
  // from previous days.
  async scheduled(event, env, ctx) {
    const minute = Math.floor(Date.now() / 60_000);
    const day = Math.floor(minute / 1440);
    ctx.waitUntil(
      Promise.all([
        notifyDiscord(env),
        env.DB.prepare("DELETE FROM counters WHERE (name LIKE 'minute:%' AND name < ?1) OR (name LIKE 'net:%' AND name < ?2)")
          .bind(`minute:${minute - 2}`, `net:${day}:`)
          .run(),
      ])
    );
  },
};

/* ------------------------------------------------------ connection codes */

// The connection is turned into a code that can't be reversed:
// HMAC-SHA256(secret key, day + network). The key is a Cloudflare secret that
// can't be read back; the day makes codes from different days unrelated, and
// they are deleted when the day ends. The address itself is never stored.
let hmacKey = null;
let hmacSecret = null;

async function networkCode(request, env, day) {
  const address = request.headers.get("CF-Connecting-IP"); // set by Cloudflare, not by the client
  if (!address) return null;
  if (hmacSecret !== env.IP_HASH_KEY) {
    hmacSecret = env.IP_HASH_KEY;
    hmacKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(hmacSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  }
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(`${day}|${network(address)}`)));
  let code = "";
  for (const b of mac.subarray(0, 16)) code += b.toString(16).padStart(2, "0");
  return `net:${day}:${code}`;
}

// IPv4: the address. IPv6: the /56 block a household is given, since one
// home can use billions of addresses inside it and a script could rotate them.
function network(address) {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  if (!address.includes(":")) return address;
  const [head, tail = ""] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right].map((g) => g.padStart(4, "0"));
  return `${groups.slice(0, 3).join(":")}:${groups[3].slice(0, 2)}/56`;
}

/* --------------------------------------------------------------- counting */

function counter(env, name) {
  return env.DB.prepare("SELECT value FROM counters WHERE name = ?1").bind(name).first("value");
}

async function total(env) {
  return (await env.DB.prepare("SELECT COALESCE(SUM(value), 0) AS n FROM counters WHERE name LIKE 'day:%'").first("n")) ?? 0;
}

// One transaction: tally this minute and this connection, then count the
// install into today only while the connection, the minute and the day are
// all under their limits. Returns whether the install was counted.
async function countInstall(env, minute, network) {
  const minuteKey = `minute:${minute}`;
  const dayKey = `day:${Math.floor(minute / 1440)}`;
  const tally = "INSERT INTO counters (name, value) VALUES (?1, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1";
  const [, , counted] = await env.DB.batch([
    env.DB.prepare(tally).bind(minuteKey),
    env.DB.prepare(tally).bind(network),
    env.DB.prepare(
      "INSERT INTO counters (name, value) SELECT ?1, 1 " +
        "WHERE (SELECT value FROM counters WHERE name = ?2) <= ?3 AND (SELECT value FROM counters WHERE name = ?4) <= ?5 " +
        "ON CONFLICT(name) DO UPDATE SET value = value + 1 WHERE value < ?6 RETURNING value"
    ).bind(dayKey, minuteKey, GLOBAL_PER_MINUTE, network, PER_NETWORK_PER_DAY, DAILY_LIMIT),
  ]);
  return counted.results.length > 0;
}

// "Someone just installed" in your Discord. One message a minute at most: if
// several installs land within a minute, the next message reports them together.
async function notifyDiscord(env) {
  if (!env.DISCORD_WEBHOOK) return;
  const now = Date.now();
  // Claim the slot atomically, so two installs at once can't both post.
  const claim = await env.DB.prepare("UPDATE counters SET value = ?1 WHERE name = 'last_notify' AND value <= ?2")
    .bind(now, now - DISCORD_COOLDOWN_MS)
    .run();
  if (!claim.meta.changes) return;

  const sum = await total(env);
  const told = (await counter(env, "notified_total")) ?? 0;
  if (sum <= told) return;
  await env.DB.prepare("UPDATE counters SET value = ?1 WHERE name = 'notified_total'").bind(sum).run();

  const fresh = sum - told;
  const count = sum.toLocaleString("en-US");
  const content =
    fresh === 1
      ? `🎵 Someone just installed your AppleMusic theme! Total installs: **${count}**`
      : `🎵 ${fresh} new AppleMusic installs! Total installs: **${count}**`;
  await fetch(env.DISCORD_WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  });
}
