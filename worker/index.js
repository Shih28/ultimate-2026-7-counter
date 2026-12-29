import { DurableObject } from 'cloudflare:workers';
import { cleanName, isBadName } from './names.js';
import { canStart, canSubmit, checkScore, revealed, sortKey, validTarget, yearOf } from './rules.js';
import { entryId, readTicket, signTicket } from './ticket.js';

const TOP = 67;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" } });
// CLOCK_OFFSET_MS is only for rehearsals: set it in .dev.vars to pretend it is New Year's Eve.
const clock = (env) => Date.now() + Number(env.CLOCK_OFFSET_MS || 0);
// Test mode: a browser that knows the code brings its own pretend time. Everything it posts goes to a
// separate board (9027), never the real one. Only the code's fingerprint is kept here.
const TEST = 7000, TEST_HASH = '7ccb88ad3d892179e8ca996fd664cd1eaf35a11ed6c88b8b9936c3fb11f79b9a';
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function mayTest(req) { const code = req.headers.get('X-Test-Code'); return !!code && code.length < 100 && hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))) === TEST_HASH; }
const testOf = (v) => { const n = Number(v); return v != null && v !== '' && Number.isInteger(n) && Math.abs(n) < 4e8 ? n : null; };
const cache = new Map(); // per-isolate, a few seconds, keeps the midnight rush off the board

// ---------------------------------------------------------------- where the scores live
/** Google Cloud when BOARD_URL and BOARD_KEY are set; until then the Durable Object below stands in. The two never mix. */
const onGoogle = (env) => !!(env.BOARD_URL && env.BOARD_KEY);
const local = (env) => env.BOARD.get(env.BOARD.idFromName('main'));
async function google(env, path, init = {}) {
  const r = await fetch(new URL(path, env.BOARD_URL), { ...init, headers: { 'Content-Type': 'application/json', 'X-Board-Key': env.BOARD_KEY }, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error(`google ${r.status}`);
  return r.json();
}
const store = (env) => (onGoogle(env) ? {
  add: (e) => google(env, '/add', { method: 'POST', body: JSON.stringify(e) }),
  top: (year, region) => google(env, `/top?year=${year}&region=${region}&n=${TOP}`),
  remove: (year, id) => google(env, `/score?year=${year}&id=${id}`, { method: 'DELETE' }),
} : local(env));
let secret = null; // signs round tickets
const secretOf = async (env) => (onGoogle(env) ? env.BOARD_KEY : (secret ??= await local(env).secret()));

// Attack limits. Per address: a burst limit at the edge, then a hard cap on how many names it can put on one board.
const PER_ADDRESS = 100; // generous, because a whole party or phone network can share one address
const addressOf = (req) => { const ip = req.headers.get('CF-Connecting-IP') ?? 'local'; return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; };
const calm = async (limiter, key) => !limiter || (await limiter.limit({ key })).success;

// ---------------------------------------------------------------- the three things a player does
async function start(env, body, country, now) {
  const { target, device } = body, test = testOf(body.test); now += test ?? 0;
  if (!validTarget(target) || !canStart(now, target)) return { ok: false, error: 'closed' };
  if (typeof device !== 'string' || !/^[\w-]{16,64}$/.test(device)) return { ok: false, error: 'device' };
  const name = cleanName(body.name); // may be empty: latecomers give it with the score
  if (isBadName(name)) return { ok: false, error: 'name_bad' };
  const key = await secretOf(env);
  return { ok: true, name, round: await signTicket(key, { ...(test != null && { test }), target, name, region: country, id: await entryId(key, device) }) };
}
async function submit(env, body, address, now) {
  const key = await secretOf(env), round = await readTicket(key, body.round);
  if (!round) return { ok: false, error: 'round' };
  now += round.test ?? 0; // signed, so a test ticket can never turn into a real one
  if (!canSubmit(now, round.target)) return { ok: false, error: 'closed' };
  const why = checkScore(body);
  if (why) return { ok: false, error: 'score', why };
  const { id, region, target } = round, name = round.name || cleanName(body.name);
  if (!name) return { ok: false, error: 'name_empty' };
  if (isBadName(name)) return { ok: false, error: 'name_bad' };
  const year = yearOf(target) + (round.test != null ? TEST : 0);
  if (!(await local(env).admit(year, await entryId(key, `address:${address}`), id, PER_ADDRESS))) return { ok: false, error: 'busy' };
  // Adding the same id twice keeps the first score, so a retry is safe and a second try is pointless.
  const r = await store(env).add({ year, id, name, region, count: body.count, s: sortKey(body.count, body.times), at: now });
  return { ok: true, id, name, region, count: r.count, rank: r.rank, worldRank: r.worldRank };
}
async function board(env, url, country, now, mode) {
  const q = url.searchParams.get('region') ?? '', region = q === 'ALL' || /^[A-Z]{2}$/.test(q) ? q : country;
  const target = Number(url.searchParams.get('target')), test = mode ? testOf(url.searchParams.get('test')) : null, year = validTarget(target) ? yearOf(target) + (test != null ? TEST : 0) : 0;
  if (!validTarget(target) || !revealed(now + (test ?? 0), target)) return { region, open: false, rows: [], regions: [] };
  const key = `${year}-${region}`, hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.data;
  const got = await store(env).top(year, region), data = { region, open: true, rows: got.rows, regions: got.regions };
  if (cache.size > 300) cache.clear();
  cache.set(key, { data, until: Date.now() + 4000 });
  return data;
}

let health = null;
/** Compares fingerprints, so the time it takes says nothing about the key. */
const same = async (a, b) => { const [x, y] = await Promise.all([a, b].map((v) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))); return crypto.subtle.timingSafeEqual(x, y); };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const country = /^[A-Z]{2}$/.test(req.cf?.country ?? '') ? req.cf.country : 'XX';
    const route = `${req.method} ${url.pathname}`, now = clock(env), address = addressOf(req);
    try {
      if (!(await calm(req.method === 'GET' ? env.READS : env.WRITES, address))) return json({ ok: false, error: 'busy' }, 429);
      if (route === 'GET /api/time') return json({ now, country });
      if (route === 'GET /api/board') return json(await board(env, url, country, now, await mayTest(req)));
      if (route === 'GET /api/health') { // open this address in a browser to see where the scores go
        const where = onGoogle(env) ? 'google' : 'cloudflare';
        health ??= { at: 0 }; if (Date.now() - health.at > 10000) health = { at: Date.now(), ok: await store(env).top(9027, 'ALL').then(() => true, (e) => { console.error(e); return false; }) };
        return json({ ok: health.ok, board: where }, health.ok ? 200 : 503);
      }
      if (route === 'POST /api/round' || route === 'POST /api/score') {
        const origin = req.headers.get('Origin');
        if (origin !== url.origin && !(origin === null && req.headers.get('Sec-Fetch-Site') === null)) return json({ error: 'origin' }, 403);
        if (Number(req.headers.get('Content-Length') ?? 0) > 12000) return json({ error: 'size' }, 413);
        const text = await req.text();
        if (text.length > 12000) return json({ error: 'size' }, 413);
        let body;
        try { body = JSON.parse(text); } catch { return json({ error: 'json' }, 400); }
        if (!body || typeof body !== 'object') return json({ error: 'json' }, 400);
        if (body.test != null && !(await mayTest(req))) return json({ ok: false, error: 'test' }, 403);
        const res = url.pathname.endsWith('round') ? await start(env, body, country, now) : await submit(env, body, address, now);
        return json(res, res.ok ? 200 : 400);
      }
      if (req.method === 'DELETE' && url.pathname.startsWith('/api/score/')) {
        if (!env.ADMIN_KEY || !(await same(req.headers.get('Authorization') ?? '', `Bearer ${env.ADMIN_KEY}`))) return json({ error: 'auth' }, 401);
        const id = url.pathname.split('/').pop(); if (!/^[0-9a-f]{20}$/.test(id)) return json({ error: 'id' }, 400);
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
  async secret() {
    let s = await this.ctx.storage.get('secret');
    if (!s) { s = crypto.randomUUID() + crypto.randomUUID(); await this.ctx.storage.put('secret', s); }
    return s;
  }
  /** Each address (kept only as a fingerprint) may post for so many devices. Strict, and shared by the whole world. */
  admit(year, address, id, max) {
    if (this.sql.exec('SELECT 1 FROM senders WHERE year = ? AND address = ? AND id = ?', year, address, id).toArray().length) return true;
    if (this.sql.exec('SELECT COUNT(*) AS n FROM senders WHERE year = ? AND address = ?', year, address).one().n >= max) return false;
    this.sql.exec('INSERT INTO senders (year, address, id) VALUES (?, ?, ?)', year, address, id); return true;
  }
  add({ year, id, name, region, count, s, at }) {
    this.sql.exec('INSERT OR IGNORE INTO entries (year, id, name, count, region, s, at) VALUES (?, ?, ?, ?, ?, ?, ?)', year, id, name, count, region, s, at);
    const mine = this.sql.exec('SELECT count, region, s FROM entries WHERE year = ? AND id = ?', year, id).one();
    const above = (where, ...args) => this.sql.exec(`SELECT COUNT(*) AS n FROM entries WHERE year = ? AND s > ? ${where}`, year, mine.s, ...args).one().n + 1;
    return { count: mine.count, rank: above('AND region = ?', mine.region), worldRank: above('') };
  }
  top(year, region) {
    const rows = region === 'ALL'
      ? this.sql.exec('SELECT id, name, count, region FROM entries WHERE year = ? ORDER BY s DESC, id LIMIT ?', year, TOP).toArray()
      : this.sql.exec('SELECT id, name, count, region FROM entries WHERE year = ? AND region = ? ORDER BY s DESC, id LIMIT ?', year, region, TOP).toArray();
    const regions = this.sql.exec('SELECT region, COUNT(*) AS players FROM entries WHERE year = ? GROUP BY region ORDER BY players DESC LIMIT 60', year).toArray();
    return { rows, regions };
  }
  remove(year, id) { this.sql.exec('DELETE FROM entries WHERE year = ? AND id = ?', year, id); return { ok: true }; }
}
