import { DurableObject } from 'cloudflare:workers';
import { cleanName, isBadName } from './names.js';
import { canStart, canSubmit, checkScore, validTarget } from './rules.js';

const TOP = 67;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
// CLOCK_OFFSET_MS is only for rehearsals: set it in .dev.vars to pretend it is New Year's Eve.
const clock = (env) => Date.now() + Number(env.CLOCK_OFFSET_MS || 0);
const cache = new Map(); // per-isolate, a few seconds, keeps the midnight rush off the board

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const country = /^[A-Z]{2}$/.test(req.cf?.country ?? '') ? req.cf.country : 'XX';
    const board = env.BOARD.get(env.BOARD.idFromName('main'));
    const route = `${req.method} ${url.pathname}`;
    try {
      if (route === 'GET /api/time') return json({ now: clock(env), country });
      if (route === 'GET /api/board') {
        const q = url.searchParams.get('region') ?? '';
        const region = q === 'ALL' || /^[A-Z]{2}$/.test(q) ? q : country;
        const hit = cache.get(region);
        if (hit && hit.until > Date.now()) return json(hit.data);
        const data = await board.top(region);
        if (cache.size > 300) cache.clear();
        cache.set(region, { data, until: Date.now() + 4000 });
        return json(data);
      }
      if (route === 'POST /api/round' || route === 'POST /api/score') {
        const origin = req.headers.get('Origin');
        if (origin && new URL(origin).host !== url.host) return json({ error: 'origin' }, 403);
        const text = await req.text();
        if (text.length > 20000) return json({ error: 'size' }, 413);
        let body;
        try { body = JSON.parse(text); } catch { return json({ error: 'json' }, 400); }
        if (!body || typeof body !== 'object') return json({ error: 'json' }, 400);
        const ip = req.headers.get('CF-Connecting-IP') ?? '';
        const res = url.pathname.endsWith('round')
          ? await board.start(body.target, country, ip, clock(env))
          : await board.submit(body, clock(env));
        if (res.ok) cache.clear();
        return json(res, res.ok ? 200 : 400);
      }
      if (req.method === 'DELETE' && url.pathname.startsWith('/api/score/')) {
        if (!env.ADMIN_KEY || req.headers.get('Authorization') !== `Bearer ${env.ADMIN_KEY}`) return json({ error: 'auth' }, 401);
        cache.clear();
        return json(await board.remove(Number(url.pathname.split('/').pop())));
      }
      return json({ error: 'not_found' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'server' }, 500);
    }
  },
};

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS rounds (id TEXT PRIMARY KEY, started INTEGER, target INTEGER, region TEXT, used INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, count INTEGER, region TEXT, year INTEGER, at INTEGER);
      CREATE INDEX IF NOT EXISTS by_region ON scores (region, count DESC, id);
      CREATE INDEX IF NOT EXISTS by_count ON scores (count DESC, id);
    `);
    this.hits = new Map();
  }

  start(target, region, ip, now) {
    if (!validTarget(target) || !canStart(now, target)) return { ok: false, error: 'closed' };
    // Generous, because a whole mobile network or party can share one address.
    const slot = Math.floor(now / 600000);
    if (this.slot !== slot) { this.slot = slot; this.hits.clear(); }
    const n = (this.hits.get(ip) ?? 0) + 1;
    this.hits.set(ip, n);
    if (n > 400) return { ok: false, error: 'busy' };
    const id = crypto.randomUUID();
    this.sql.exec('INSERT INTO rounds (id, started, target, region) VALUES (?, ?, ?, ?)', id, now, target, region);
    return { ok: true, round: id };
  }

  submit(body, now) {
    const round = this.sql.exec('SELECT * FROM rounds WHERE id = ?', String(body.round)).toArray()[0];
    if (!round) return { ok: false, error: 'round' };
    if (round.used) return { ok: false, error: 'used' };
    if (!canSubmit(now, round.target)) return { ok: false, error: 'closed' };
    const name = cleanName(body.name);
    if (!name) return { ok: false, error: 'name_empty' };
    if (isBadName(name)) return { ok: false, error: 'name_bad' };
    const why = checkScore({ count: body.count, times: body.times, startedAt: round.started, target: round.target });
    if (why) return { ok: false, error: 'score', why };
    this.sql.exec('UPDATE rounds SET used = 1 WHERE id = ?', round.id);
    const year = new Date(round.target + 86400000).getUTCFullYear();
    const { id } = this.sql.exec('INSERT INTO scores (name, count, region, year, at) VALUES (?, ?, ?, ?, ?) RETURNING id',
      name, body.count, round.region, year, now).one();
    const rank = (where, ...args) => this.sql.exec(`SELECT COUNT(*) AS n FROM scores WHERE ${where} (count > ? OR (count = ? AND id < ?))`, ...args, body.count, body.count, id).one().n + 1;
    return { ok: true, id, name, region: round.region, rank: rank('region = ? AND', round.region), worldRank: rank('') };
  }

  top(region) {
    const all = region === 'ALL';
    const rows = all
      ? this.sql.exec('SELECT id, name, count, region FROM scores ORDER BY count DESC, id LIMIT ?', TOP).toArray()
      : this.sql.exec('SELECT id, name, count, region FROM scores WHERE region = ? ORDER BY count DESC, id LIMIT ?', region, TOP).toArray();
    const regions = this.sql.exec('SELECT region, COUNT(*) AS players FROM scores GROUP BY region ORDER BY players DESC LIMIT 60').toArray();
    return { region, rows, regions };
  }

  remove(id) {
    this.sql.exec('DELETE FROM scores WHERE id = ?', id);
    return { ok: true };
  }
}
