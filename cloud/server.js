// The 67 leaderboard on Google Cloud Run, with the scores in Firestore. No packages to install.
// Only the site's Cloudflare Worker may call it (X-Board-Key); it has already checked names and scores.
import http from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';

const PROJECT = process.env.GOOGLE_CLOUD_PROJECT,
  KEY = process.env.BOARD_SECRET ?? process.env.BOARD_KEY ?? '',
  EMU = process.env.FIRESTORE_EMULATOR_HOST;
const DB = `projects/${PROJECT}/databases/(default)/documents`,
  API = `${EMU ? `http://${EMU}` : 'https://firestore.googleapis.com'}/v1/${DB}`;

let token = { value: EMU ? 'owner' : '', until: EMU ? Infinity : 0 },
  asking = null;
async function bearer() {
  if (token.until > Date.now()) return token.value;
  asking ??= fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
    headers: { 'Metadata-Flavor': 'Google' },
  })
    .then((r) => r.json())
    .then((j) => {
      token = { value: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
    })
    .finally(() => {
      asking = null;
    });
  await asking;
  return token.value;
}
async function firestore(path, body, method = 'POST') {
  for (let n = 0; ; n++) {
    const r = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${await bearer()}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    const j = await r.json();
    if (r.ok) return j;
    const e = Array.isArray(j) ? j[0]?.error : j.error;
    if (n < 3 && (r.status === 429 || r.status >= 500 || e?.status === 'ABORTED')) {
      await new Promise((ok) => setTimeout(ok, 150 * 2 ** n + Math.random() * 150));
      continue;
    }
    throw Object.assign(new Error(`firestore ${r.status} ${e?.message ?? ''}`), { status: e?.status });
  }
}
const wrap = (o) =>
  Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v }]),
  );
const open = (f) =>
  Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, 'integerValue' in v ? Number(v.integerValue) : v.stringValue]));

// Every score is written twice, to its country's list and to the world list, so each list sorts on one plain field.
const list = (year, region) => `boards/${year}-${region}`;
const from = [{ collectionId: 'scores' }],
  field = { fieldPath: 's' };
const above = async (year, region, s) =>
  count(year, region, { where: { fieldFilter: { field, op: 'GREATER_THAN', value: { integerValue: String(s) } } } });
async function count(year, region, more = {}) {
  const r = await firestore(`/${list(year, region)}:runAggregationQuery`, {
    structuredAggregationQuery: { structuredQuery: { from, ...more }, aggregations: [{ alias: 'n', count: {} }] },
  });
  return Number(r[0].result.aggregateFields.n.integerValue);
}

const known = new Map(); // countries this instance has listed, or is listing right now
function listRegion(year, region) {
  const k = `${year}-${region}`;
  if (!known.has(k))
    known.set(
      k,
      firestore(':commit', { writes: [{ update: { name: `${DB}/regions/${k}`, fields: wrap({ region, year }) } }] }).catch(
        (e) => {
          known.delete(k);
          console.error(e);
        },
      ),
    );
  return known.get(k);
}
async function add({ year, id, name, region, count: n, s, at }) {
  const row = { name, count: n, region, s, at };
  let mine = row;
  try {
    await firestore(':commit', {
      writes: [region, 'ALL'].map((r) => ({
        update: { name: `${DB}/${list(year, r)}/scores/${id}`, fields: wrap(row) },
        currentDocument: { exists: false },
      })),
    });
  } catch (e) {
    if (e.status !== 'ALREADY_EXISTS' && e.status !== 'FAILED_PRECONDITION') throw e;
    mine = await find(year, id); // sent before: the first score stands
  }
  await listRegion(year, region);
  // The score is safe by now. If counting the others is slow, leave the ranks out instead of failing the whole post.
  return {
    count: mine.count,
    rank: null,
    worldRank: null,
    ...(await ranks(year, mine).catch((e) => {
      console.error(e);
      return {};
    })),
  };
}
async function ranks(year, { region, s }) {
  const [rank, worldRank] = await Promise.all([above(year, region, s), above(year, 'ALL', s)]);
  return { rank: rank + 1, worldRank: worldRank + 1 };
}
const find = (year, id) =>
  firestore(`/${list(year, 'ALL')}/scores/${id}`, null, 'GET').then(
    (d) => open(d.fields),
    (e) => {
      if (e.status === 'NOT_FOUND') return null;
      throw e;
    },
  );
async function rankOf(year, id) {
  const mine = await find(year, id);
  return mine && { count: mine.count, region: mine.region, ...(await ranks(year, mine)) };
}
const memo = new Map();
function cached(key, ms, make) {
  // one question to the database at a time, however many people ask
  const hit = memo.get(key);
  if (hit && hit.until > Date.now()) return hit.p;
  const p = make();
  memo.set(key, { p, until: Date.now() + ms });
  p.catch(() => memo.delete(key));
  if (memo.size > 500) memo.delete(memo.keys().next().value);
  return p;
}
const regions = (year) =>
  cached(`r${year}`, 30000, async () => {
    const rows = await firestore(':runQuery', {
      structuredQuery: {
        from: [{ collectionId: 'regions' }],
        where: { fieldFilter: { field: { fieldPath: 'year' }, op: 'EQUAL', value: { integerValue: String(year) } } },
        limit: 60,
      },
    });
    const codes = rows.filter((r) => r.document).map((r) => open(r.document.fields).region);
    return (await Promise.all(codes.map(async (region) => ({ region, players: await count(year, region) })))).sort(
      (a, b) => b.players - a.players,
    );
  });
const top = (year, region, n) =>
  cached(`t${year}-${region}`, 3000, async () => {
    const [rows, all] = await Promise.all([
      firestore(`/${list(year, region)}:runQuery`, {
        structuredQuery: { from, orderBy: [{ field, direction: 'DESCENDING' }], limit: n },
      }),
      regions(year),
    ]);
    return {
      rows: rows
        .filter((r) => r.document)
        .map(({ document: d }) => {
          const f = open(d.fields);
          return { id: d.name.split('/').pop(), name: f.name, count: f.count, region: f.region };
        }),
      regions: all,
    };
  });
async function remove(year, id) {
  const mine = await find(year, id);
  if (mine)
    await firestore(':commit', { writes: [mine.region, 'ALL'].map((r) => ({ delete: `${DB}/${list(year, r)}/scores/${id}` })) });
  memo.clear();
  return { ok: true };
}

const hash = (s) => createHash('sha256').update(String(s)).digest(),
  good = hash(KEY);
const reply = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};
http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x'),
        q = url.searchParams,
        year = Number(q.get('year')),
        region = q.get('region') ?? '';
      if (url.pathname === '/') return reply(res, 200, { ok: true, what: '67 leaderboard' });
      if (!KEY || !timingSafeEqual(hash(req.headers['x-board-key'] ?? ''), good)) return reply(res, 401, { error: 'key' });
      const route = `${req.method} ${url.pathname}`,
        id = /^[0-9a-f]{20}$/.test(q.get('id') ?? '') && year > 2000 ? q.get('id') : null;
      if (route === 'GET /top' && /^([A-Z]{2}|ALL)$/.test(region) && year > 2000)
        return reply(res, 200, await top(year, region, Math.min(100, Number(q.get('n')) || 67)));
      if (route === 'GET /rank' && id) return reply(res, 200, await rankOf(year, id));
      if (route === 'DELETE /score' && id) return reply(res, 200, await remove(year, id));
      if (route === 'POST /add') {
        let text = '';
        for await (const c of req) {
          text += c;
          if (text.length > 4000) return reply(res, 413, { error: 'size' });
        }
        const b = JSON.parse(text),
          ok =
            [b.year, b.count, b.s, b.at].every(Number.isSafeInteger) &&
            /^[0-9a-f]{20}$/.test(b.id) &&
            /^[A-Z]{2}$/.test(b.region) &&
            typeof b.name === 'string' &&
            b.name &&
            b.name.length <= 48;
        return ok ? reply(res, 200, await add(b)) : reply(res, 400, { error: 'body' });
      }
      reply(res, 404, { error: 'not_found' });
    } catch (e) {
      console.error(e);
      reply(res, 500, { error: 'server' });
    }
  })
  .listen(Number(process.env.PORT) || 8080, () => console.log('67 board ready'));
