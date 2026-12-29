// Fills the real server code with made-up players and compares every board with an answer worked out separately here.
// Runs on the Cloudflare board, and on the Google one too when FIRESTORE_EMULATOR_HOST is set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { webcrypto, randomBytes, timingSafeEqual } from 'node:crypto';

webcrypto.subtle.timingSafeEqual ??= (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b));
registerHooks({
  resolve: (s, c, next) =>
    s === 'cloudflare:workers'
      ? { url: 'data:text/javascript,export class DurableObject { constructor(ctx) { this.ctx = ctx; } }', shortCircuit: true }
      : next(s, c),
});

const TAIPEI = Date.UTC(2026, 11, 31, 16),
  ORIGIN = 'https://67.test',
  CODE = process.env.TEST_CODE;
function cloudflareBoard(Board) {
  const db = new DatabaseSync(':memory:'),
    kept = new Map();
  const exec = (q, ...a) => {
    if (/^\s*CREATE/.test(q)) {
      db.exec(q);
      return null;
    }
    const rows = db
      .prepare(q)
      .all(...a)
      .map((r) => ({ ...r }));
    return { toArray: () => rows, one: () => rows[0] };
  };
  const it = new Board({ storage: { sql: { exec }, get: async (k) => kept.get(k), put: async (k, v) => kept.set(k, v) } });
  const stub = new Proxy(it, { get: (o, k) => (typeof o[k] === 'function' ? async (...a) => o[k](...a) : o[k]) });
  return { idFromName: () => 0, get: () => stub };
}
async function googleBoard() {
  const port = 18000 + Math.floor(Math.random() * 2000),
    child = spawn(process.execPath, ['cloud/server.js'], {
      env: { ...process.env, PORT: port, BOARD_SECRET: 'k', GOOGLE_CLOUD_PROJECT: `demo-${randomBytes(4).toString('hex')}` },
      stdio: 'inherit',
    });
  for (let i = 0; i < 50; i++) {
    if (
      await fetch(`http://127.0.0.1:${port}/`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 100));
  }
  return { env: { BOARD_URL: `http://127.0.0.1:${port}`, BOARD_KEY: 'k' }, stop: () => child.kill() };
}

/** Repeatable players: many share a count, so the tie rule is really used. */
function players(n) {
  let seed = 67;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: n }, (_, i) => {
    const count = 40 + Math.floor(rnd() * 30),
      pace = 500 + rnd() * 300;
    let at = 200 + rnd() * 500;
    const times = Array.from({ length: count }, () => Math.round((at += pace + rnd() * 200)));
    return {
      device: randomBytes(16).toString('hex'),
      name: `選手${i}`,
      country: ['TW', 'TW', 'TW', 'JP', 'US'][Math.floor(rnd() * 5)],
      count,
      times,
    };
  });
}
/** The rule in one line: more swaps win; on a tie, whoever made the last one earlier. */
const order = (list) => [...list].sort((a, b) => b.count - a.count || a.times.at(-1) - b.times.at(-1));

async function check(t, env) {
  const { default: worker, Board } = await import(`../worker/index.js?${t.name}`); // its own copy, as the short-lived cache is shared
  env.BOARD = cloudflareBoard(Board);
  const at = (ms) => {
    env.CLOCK_OFFSET_MS = TAIPEI + ms - Date.now();
  };
  const ask = async (path, country = 'TW', init = {}) => {
    const req = new Request(ORIGIN + path, init);
    Object.defineProperty(req, 'cf', { value: { country } });
    return (await worker.fetch(req, env)).json();
  };
  const post = (p, extra = {}, headers = {}) => {
    const body = JSON.stringify({ target: TAIPEI, device: p.device, name: p.name, count: p.count, times: p.times, ...extra });
    return ask('/api/score', p.country, {
      method: 'POST',
      body,
      headers: { Origin: ORIGIN, 'Content-Length': String(Buffer.byteLength(body)), ...headers },
    });
  };
  const board = (region, more = '', init) => ask(`/api/board?target=${TAIPEI}&region=${region}${more}`, 'TW', init);
  const all = players(160),
    names = (l) => l.map((p) => `${p.name} ${p.count}`);

  at(5000);
  for (let i = 0; i < all.length; i += 20)
    for (const [k, r] of (await Promise.all(all.slice(i, i + 20).map((p) => post(p)))).entries()) {
      assert.ok(r.ok, JSON.stringify(r));
      all[i + k].id = r.id;
    }
  await t.test('a second try and a repeated send change nothing', async () => {
    const p = all[3],
      again = await post(p),
      better = await post(p, { count: 90, times: Array.from({ length: 90 }, (_, i) => 500 + i * 600 + (i % 7) * 20) });
    assert.equal(again.count, p.count);
    assert.equal(better.count, p.count);
    assert.equal(better.id, p.id);
  });
  await t.test('nothing is shown before 00:03:00, and nothing is accepted after the count closes', async () => {
    at(179000);
    assert.deepEqual((await board('TW')).rows, []);
    assert.equal((await ask(`/api/rank?target=${TAIPEI}&id=${all[0].id}`)).mine, null);
    assert.equal((await post({ ...all[0], device: randomBytes(16).toString('hex') })).error, 'closed');
  });
  at(180500);
  for (const region of ['TW', 'JP', 'US', 'ALL'])
    await t.test(`${region}: right people, right order, right king`, async () => {
      const want = order(region === 'ALL' ? all : all.filter((p) => p.country === region)),
        got = await board(region);
      assert.ok(got.open);
      assert.deepEqual(names(got.rows), names(want.slice(0, 67)));
      assert.equal(got.rows[0].id, want[0].id);
      for (const r of got.regions) assert.equal(r.players, all.filter((p) => p.country === r.region).length);
    });
  await t.test('everyone gets the right final place, also below the 67 shown', async () => {
    const world = order(all);
    for (const p of [world[0], world[66], world[67], world.at(-1), all[3]]) {
      const { mine } = await ask(`/api/rank?target=${TAIPEI}&id=${p.id}`);
      assert.equal(mine.worldRank, world.indexOf(p) + 1);
      assert.equal(mine.rank, order(all.filter((q) => q.country === p.country)).indexOf(p) + 1);
      assert.equal(mine.count, p.count);
    }
  });
  await t.test('test scores never reach the real board', { skip: !CODE && 'needs TEST_CODE' }, async () => {
    const h = { 'X-Test-Code': CODE },
      star = {
        ...all[0],
        device: randomBytes(16).toString('hex'),
        name: '測試員',
        count: 90,
        times: Array.from({ length: 90 }, (_, i) => 500 + i * 600 + (i % 7) * 20),
      };
    env.CLOCK_OFFSET_MS = 0;
    const shift = TAIPEI + 5000 - Date.now();
    assert.ok((await post(star, { test: shift }, h)).ok);
    assert.equal((await board('TW', `&test=${shift + 180000}`, { headers: h })).rows[0].name, '測試員');
    at(181000);
    assert.ok(!(await board('ALL')).rows.some((r) => r.name === '測試員'));
  });
}
test('leaderboard on Cloudflare', (t) => check(t, {}));
test(
  'leaderboard on Google (Firestore)',
  { skip: !process.env.FIRESTORE_EMULATOR_HOST && 'needs FIRESTORE_EMULATOR_HOST' },
  async (t) => {
    const g = await googleBoard();
    try {
      await check(t, g.env);
    } finally {
      g.stop();
    }
  },
);
