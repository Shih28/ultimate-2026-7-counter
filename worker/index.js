import { DurableObject } from 'cloudflare:workers';
import { cleanName, isBadName } from './names.js';
import { canSubmit, checkScore, revealed, sortKey, validTarget, yearOf } from './rules.js';
import { entryId, network } from './id.js';

const TOP = 67;
const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    },
  });
// CLOCK_OFFSET_MS is only for rehearsals: set it in .dev.vars to pretend it is New Year's Eve.
const clock = (env) => Date.now() + Number(env.CLOCK_OFFSET_MS || 0);
// Test mode: a browser that knows the code brings its own pretend time. Everything it posts goes to a
// separate board (9027), never the real one. Only the code's fingerprint is kept here.
const TEST = 7000,
  TEST_HASH = '7ccb88ad3d892179e8ca996fd664cd1eaf35a11ed6c88b8b9936c3fb11f79b9a';
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function mayTest(req) {
  const code = req.headers.get('X-Test-Code');
  return !!code && code.length < 100 && hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))) === TEST_HASH;
}
const testOf = (v) => {
  const n = Number(v);
  return v != null && v !== '' && Number.isInteger(n) && Math.abs(n) < 4e8 ? n : null;
};
const cache = new Map(); // per-isolate, a few seconds, keeps the midnight rush off the board

// ---------------------------------------------------------------- where the scores live
/** Google Cloud when BOARD_URL and BOARD_KEY are set; until then the Durable Object below stands in. The two never mix. */
const setting = (env, name) => String(env[name] ?? '').trim(); // a pasted value often brings a space or a line break along
const missing = (env) => ['BOARD_URL', 'BOARD_KEY'].filter((name) => !setting(env, name));
const onGoogle = (env) => !missing(env).length;
const local = (env) => env.BOARD.get(env.BOARD.idFromName('main'));
async function google(env, path, init = {}) {
  const r = await fetch(new URL(path, setting(env, 'BOARD_URL')), {
    ...init,
    headers: { 'Content-Type': 'application/json', 'X-Board-Key': setting(env, 'BOARD_KEY') },
    signal: AbortSignal.timeout(7000),
  });
  if (!r.ok) throw new Error(`google ${r.status}`);
  return r.json();
}
const store = (env) =>
  onGoogle(env)
    ? {
        add: (e) => google(env, '/add', { method: 'POST', body: JSON.stringify(e) }),
        top: (year, region) => google(env, `/top?year=${year}&region=${region}&n=${TOP}`),
        rank: (year, id) => google(env, `/rank?year=${year}&id=${id}`),
        remove: (year, id) => google(env, `/score?year=${year}&id=${id}`, { method: 'DELETE' }),
      }
    : local(env);
let secret = null; // turns device numbers into public ids
const secretOf = async (env) => (onGoogle(env) ? setting(env, 'BOARD_KEY') : (secret ??= await local(env).secret()));

// Attack limits. Per address: a burst limit at the edge, then a hard cap on how many names it can put on one board.
const PER_ADDRESS = 1000; // generous, because a whole party or phone network can share one address
const addressOf = (req) => network(req.headers.get('CF-Connecting-IP') ?? 'local');
const calm = async (limiter, key) => !limiter || (await limiter.limit({ key })).success;

// ---------------------------------------------------------------- what a player does
async function submit(env, body, country, address, test, now) {
  const { target, device } = body;
  now += test ?? 0;
  if (!validTarget(target) || !canSubmit(now, target)) return { ok: false, error: 'closed' };
  if (typeof device !== 'string' || !/^[0-9a-f]{32}$/.test(device)) return { ok: false, error: 'device' };
  const name = cleanName(body.name);
  if (!name) return { ok: false, error: 'name_empty' };
  if (isBadName(name)) return { ok: false, error: 'name_bad' };
  const why = checkScore(body);
  if (why) return { ok: false, error: 'score', why };
  const key = await secretOf(env),
    id = await entryId(key, device),
    year = yearOf(target) + (test != null ? TEST : 0);
  const room = await local(env)
    .admit(year, await entryId(key, `address:${address}`), id, PER_ADDRESS)
    .catch((e) => {
      console.error(e);
      return true;
    }); // a broken guard must not cost anyone a score
  if (!room) return { ok: false, error: 'busy' };
  // Adding the same id twice keeps the first score, so a retry is safe and a second try is pointless.
  const r = await store(env).add({
    year,
    id,
    name,
    region: country,
    count: body.count,
    s: sortKey(body.count, body.times),
    at: now,
  });
  return { ok: true, id, name, region: country, count: r.count, rank: r.rank, worldRank: r.worldRank };
}
/** The board year this request may look at, or 0 while the count is still secret. */
function openYear(url, now, mode) {
  const target = Number(url.searchParams.get('target')),
    test = mode ? testOf(url.searchParams.get('test')) : null;
  return validTarget(target) && revealed(now + (test ?? 0), target) ? yearOf(target) + (test != null ? TEST : 0) : 0;
}
async function board(env, url, country, year) {
  const q = url.searchParams.get('region') ?? '',
    region = q === 'ALL' || /^[A-Z]{2}$/.test(q) ? q : country;
  if (!year) return { region, open: false, rows: [], regions: [] };
  const key = `${year}-${region}`,
    hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.data;
  const got = await store(env).top(year, region),
    data = { region, open: true, rows: got.rows, regions: got.regions };
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  cache.set(key, { data, until: Date.now() + 4000 });
  return data;
}

let health = null;
/** Compares fingerprints, so the time it takes says nothing about the key. */
const same = async (a, b) => {
  const [x, y] = await Promise.all([a, b].map((v) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))));
  return crypto.subtle.timingSafeEqual(x, y);
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const country = /^[A-Z]{2}$/.test(req.cf?.country ?? '') ? req.cf.country : 'XX';
    const route = `${req.method} ${url.pathname}`,
      now = clock(env),
      address = addressOf(req);
    try {
      if (!(await calm(req.method === 'GET' ? env.READS : env.WRITES, address))) return json({ ok: false, error: 'busy' }, 429);
      if (route === 'GET /api/time') return json({ now, country });
      if (route === 'GET /api/board') return json(await board(env, url, country, openYear(url, now, await mayTest(req))));
      if (route === 'GET /api/rank') {
        // the final place of someone below the part of the board that is shown
        const id = url.searchParams.get('id') ?? '',
          year = openYear(url, now, await mayTest(req));
        return json({ mine: year && /^[0-9a-f]{20}$/.test(id) ? await store(env).rank(year, id) : null });
      }
      if (route === 'GET /api/health') {
        // open this address in a browser to see where the scores go
        const where = onGoogle(env) ? 'google' : 'cloudflare';
        const works = (asked) =>
          asked.then(
            () => true,
            (e) => (console.error(e), false),
          );
        if (!health || Date.now() - health.at > 10000) {
          const at = Date.now(),
            [ok, finalRank] = await Promise.all([
              works(store(env).top(9027, 'ALL')),
              works(store(env).rank(9027, '0'.repeat(20))),
            ]);
          health = { at, ok, finalRank }; // finalRank is false while Google still runs the first version of cloud/server.js
        }
        return json(
          { ok: health.ok, board: where, finalRank: health.finalRank, ...(where === 'cloudflare' && { missing: missing(env) }) },
          health.ok ? 200 : 503,
        );
      }
      if (route === 'POST /api/score') {
        const origin = req.headers.get('Origin');
        if (origin !== url.origin && !(origin === null && req.headers.get('Sec-Fetch-Site') === null))
          return json({ error: 'origin' }, 403);
        const size = Number(req.headers.get('Content-Length') ?? NaN); // browsers always say; whoever does not is not a browser
        if (!(size <= 12000)) return json({ error: 'size' }, 413);
        const text = await req.text();
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          return json({ error: 'json' }, 400);
        }
        if (!body || typeof body !== 'object') return json({ error: 'json' }, 400);
        const test = testOf(body.test);
        if (body.test != null && (test === null || !(await mayTest(req)))) return json({ ok: false, error: 'test' }, 403);
        const res = await submit(env, body, country, address, test, now);
        return json(res, res.ok ? 200 : 400);
      }
      if (req.method === 'DELETE' && url.pathname.startsWith('/api/score/')) {
        if (!env.ADMIN_KEY || !(await same(req.headers.get('Authorization') ?? '', `Bearer ${env.ADMIN_KEY}`)))
          return json({ error: 'auth' }, 401);
        const id = url.pathname.split('/').pop();
        if (!/^[0-9a-f]{20}$/.test(id)) return json({ error: 'id' }, 400);
        cache.clear();
        return json(await store(env).remove(Number(url.searchParams.get('year') ?? 2027), id));
      }
      return json({ error: 'not_found' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'server' }, 500);
    }
  },
};

/** Stand-in board, same three calls as the Google one in cloud/server.js. */
export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS entries (year INTEGER, id TEXT, name TEXT, count INTEGER, region TEXT, s INTEGER, at INTEGER, PRIMARY KEY (year, id));
      CREATE TABLE IF NOT EXISTS senders (year INTEGER, address TEXT, id TEXT, PRIMARY KEY (year, address, id));
      CREATE INDEX IF NOT EXISTS entries_region ON entries (year, region, s DESC);
      CREATE INDEX IF NOT EXISTS entries_all ON entries (year, s DESC);
    `);
  }
  secret() {
    return (this.key ??= (async () => {
      const old = await this.ctx.storage.get('secret'),
        s = old ?? crypto.randomUUID() + crypto.randomUUID();
      if (!old) await this.ctx.storage.put('secret', s);
      return s;
    })());
  }
  /** Each address (kept only as a fingerprint) may post for so many devices. Strict, and shared by the whole world. */
  admit(year, address, id, max) {
    if (this.sql.exec('SELECT 1 FROM senders WHERE year = ? AND address = ? AND id = ?', year, address, id).toArray().length)
      return true;
    if (this.sql.exec('SELECT COUNT(*) AS n FROM senders WHERE year = ? AND address = ?', year, address).one().n >= max)
      return false;
    this.sql.exec('INSERT INTO senders (year, address, id) VALUES (?, ?, ?)', year, address, id);
    return true;
  }
  add({ year, id, name, region, count, s, at }) {
    this.sql.exec(
      'INSERT OR IGNORE INTO entries (year, id, name, count, region, s, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      year,
      id,
      name,
      count,
      region,
      s,
      at,
    );
    return this.rank(year, id);
  }
  rank(year, id) {
    const mine = this.sql.exec('SELECT count, region, s FROM entries WHERE year = ? AND id = ?', year, id).toArray()[0];
    if (!mine) return null;
    const above = (where, ...args) =>
      this.sql.exec(`SELECT COUNT(*) AS n FROM entries WHERE year = ? AND s > ? ${where}`, year, mine.s, ...args).one().n + 1;
    return { count: mine.count, region: mine.region, rank: above('AND region = ?', mine.region), worldRank: above('') };
  }
  top(year, region) {
    const rows =
      region === 'ALL'
        ? this.sql
            .exec('SELECT id, name, count, region FROM entries WHERE year = ? ORDER BY s DESC, id LIMIT ?', year, TOP)
            .toArray()
        : this.sql
            .exec(
              'SELECT id, name, count, region FROM entries WHERE year = ? AND region = ? ORDER BY s DESC, id LIMIT ?',
              year,
              region,
              TOP,
            )
            .toArray();
    const old = (this.seen ??= new Map()).get(year),
      regions =
        old?.until > Date.now()
          ? old.regions
          : this.sql
              .exec(
                'SELECT region, COUNT(*) AS players FROM entries WHERE year = ? GROUP BY region ORDER BY players DESC LIMIT 60',
                year,
              )
              .toArray();
    if (regions !== old?.regions) this.seen.set(year, { regions, until: Date.now() + 20000 }); // counting everyone is the costly part
    return { rows, regions };
  }
  remove(year, id) {
    this.sql.exec('DELETE FROM entries WHERE year = ? AND id = ?', year, id);
    return { ok: true };
  }
}
