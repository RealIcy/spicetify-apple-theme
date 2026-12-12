// Attack test for the install counter: runs worker.js against a real SQLite
// database (Node 22.5+ built-in) and checks every limit and privacy promise.
// Run: node analytics/test.mjs

import assert from "node:assert";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

// D1 on a real SQLite database: the exact SQL the Worker runs in production.
const db = new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
const stmt = (sql) => {
  let args = [];
  const s = {
    bind: (...a) => ((args = a), s),
    async first(col) {
      const row = db.prepare(sql).get(...args);
      return row ? row[col] : null;
    },
    async run() {
      if (/RETURNING/i.test(sql)) {
        const rows = db.prepare(sql).all(...args);
        return { results: rows, meta: { changes: rows.length } };
      }
      const r = db.prepare(sql).run(...args);
      return { results: [], meta: { changes: Number(r.changes) } };
    },
  };
  return s;
};
const DB = {
  prepare: stmt,
  async batch(list) {
    // D1 runs a batch as one transaction.
    db.exec("BEGIN");
    try {
      const out = [];
      for (const s of list) out.push(await s.run());
      db.exec("COMMIT");
      return out;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  },
};

let now = Date.UTC(2026, 11, 12, 12, 0, 5);
Date.now = () => now;
const posts = [];
globalThis.fetch = async (url, o) => (posts.push(JSON.parse(o.body).content), new Response(null, { status: 204 }));
const env = { DB, DISCORD_WEBHOOK: "https://discord.example/hook", IP_HASH_KEY: "test-secret-key" };
const pending = [];
const ctx = { waitUntil: (p) => pending.push(p) };
const settle = () => Promise.all(pending.splice(0));
const SPOT = "https://xpui.app.spotify.com";
const post = (w, ip, { origin = SPOT, e = env } = {}) => {
  const headers = {};
  if (origin) headers.Origin = origin;
  if (ip) headers["CF-Connecting-IP"] = ip;
  return w.fetch(new Request("https://w.example/install", { method: "POST", headers }), e, ctx);
};
const stats = async (w) => (await (await w.fetch(new Request("https://w.example/stats"), env, ctx)).json()).installs;
let iso = 0;
const isolate = async () => (await import(`./worker.js?isolate=${++iso}`)).default; // a fresh Worker instance
const rows = (prefix) => db.prepare("SELECT name, value FROM counters WHERE name LIKE ?1 ORDER BY name").all(prefix + "%");

const w1 = await isolate();

// 1. Refused: wrong or missing Origin; no secret key configured (nothing counted).
assert.equal((await post(w1, "198.51.100.1", { origin: "https://evil.example" })).status, 403);
assert.equal((await post(w1, "198.51.100.1", { origin: null })).status, 403);
assert.equal((await post(w1, "198.51.100.1", { e: { ...env, IP_HASH_KEY: undefined } })).status, 503);
assert.equal(await stats(w1), 0);

// 2. A real install: counted and announced.
assert.equal((await post(w1, "198.51.100.1")).status, 204);
await settle();
assert.equal(await stats(w1), 1);
assert.equal(posts.length, 1);

// 3. One connection can add at most 3 a day, however often it sends (across minutes and instances).
for (let m = 0; m < 5; m++) {
  now += 60_000;
  const w = await isolate();
  for (let i = 0; i < 20; i++) assert.equal((await post(w, "198.51.100.1")).status, 204);
}
assert.equal(await stats(w1), 3, "per-connection limit");

// 4. IPv6: rotating addresses inside one household's /56 doesn't help; another /56 counts.
now += 60_000;
const w6 = await isolate();
for (const ip of ["2001:db8:abcd:1200::1", "2001:db8:abcd:12ff:ffff::5", "2001:0db8:abcd:1234::abcd", "2001:db8:abcd:1201:1:2:3:4", "2001:db8:abcd:1288::9"]) await post(w6, ip);
assert.equal(await stats(w1), 6, "one /56 = one connection");
await post(w6, "2001:db8:abcd:1300::1");
assert.equal(await stats(w1), 7, "a different /56 counts");
// An IPv4-mapped IPv6 address is the same connection as the IPv4 address.
for (let i = 0; i < 3; i++) await post(await isolate(), "::ffff:198.51.100.1");
assert.equal(await stats(w1), 7, "::ffff:198.51.100.1 is 198.51.100.1");

// 5. Many different connections in one minute: global cap 30, every reply still 204.
now += 60_000;
const codes = new Set();
for (let n = 0; n < 8; n++) {
  const w = await isolate();
  for (let i = 0; i < 20; i++) codes.add((await post(w, `203.0.113.${n * 20 + i}`)).status);
}
await settle();
assert.deepEqual([...codes], [204]);
assert.equal(await stats(w1), 37, "global per-minute cap");

// 6. A distributed flood from fresh connections for 40 minutes: the day stops at 1000.
for (let m = 1; m <= 40; m++) {
  now += 60_000;
  for (let n = 0; n < 4; n++) {
    const w = await isolate();
    for (let i = 0; i < 12; i++) await post(w, `10.${m}.${n}.${i}`);
  }
}
await settle();
assert.equal(await stats(w1), 1000, "daily ceiling");

// 7. Privacy: connection codes are hex only, never an address; codes from different
// days don't match; the hourly job deletes yesterday's codes.
const today = rows("net:");
assert(today.length > 0 && today.every((r) => /^net:\d+:[0-9a-f]{32}$/.test(r.name)), "codes only");
const dump = JSON.stringify(db.prepare("SELECT * FROM counters").all());
for (const ip of ["198.51.100.1", "2001:db8", "203.0.113", "10.1.0.0"]) assert(!dump.includes(ip), `no address stored (${ip})`);
const codeToday = today.find((r) => r.value >= 3).name.split(":")[2];
now = Date.UTC(2026, 11, 13, 9, 0, 0); // the next day
await post(await isolate(), "198.51.100.1");
assert.equal(await stats(w1), 1001, "the next day, the same connection counts again");
const tomorrow = rows(`net:${Math.floor(now / 86_400_000)}:`);
assert.equal(tomorrow.length, 1);
assert.notEqual(tomorrow[0].name.split(":")[2], codeToday, "codes can't be linked across days");
now += 5 * 60_000;
await w1.scheduled({}, env, ctx);
await settle();
assert.deepEqual(rows("net:").map((r) => r.name), tomorrow.map((r) => r.name), "yesterday's codes deleted");
assert.equal(rows("minute:").length, 0, "minute tallies deleted");

// 8. Discord, badge, unknown routes, junk in the URL.
assert(posts.length < 60, "Discord not spammed");
assert.deepEqual(await (await w1.fetch(new Request("https://w.example/badge"), env, ctx)).json(), { schemaVersion: 1, label: "installs", message: "1,001", color: "fa243c" });
assert.equal((await w1.fetch(new Request("https://w.example/install"), env, ctx)).status, 404);
const home = await w1.fetch(new Request("https://w.example/"), env, ctx);
const homeText = await home.text();
assert(home.status === 200 && home.headers.get("Content-Type").startsWith("text/plain") && homeText.includes("Installs so far: 1,001") && homeText.includes("PRIVACY.md"), "the bare address explains itself");
assert.equal((await w1.fetch(new Request("https://w.example/stats?x=1'; DROP TABLE counters;--"), env, ctx)).status, 200);

console.log("ALL ATTACK CHECKS PASSED");
