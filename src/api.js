import { code, rivalsAbove, shift, testing, withRivals } from './testmode.js';
import { store } from './i18n.js';
async function call(path, body) {
  const ctl = new AbortController(),
    id = setTimeout(() => ctl.abort(), 9000);
  try {
    const headers = testing ? { 'X-Test-Code': code } : {};
    const r = await fetch(
      path,
      body
        ? {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: ctl.signal,
          }
        : { headers, signal: ctl.signal },
    );
    if (!r.headers.get('Content-Type')?.includes('json')) throw new Error('offline');
    const j = await r.json();
    if (r.status >= 500) throw new Error('server');
    return j;
  } finally {
    clearTimeout(id);
  }
}
/** A random number that stands for this device: one score each. Never shown to anyone. */
export function device() {
  const k = testing ? 'device-test' : 'device';
  let d = store.get(k) ?? device.temp;
  if (!d) {
    d = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
    device.temp = d;
    store.set(k, d);
  }
  return d;
}
export const getTime = () => call('/api/time');
export const getBoard = async (region, target) =>
  withRivals(await call(`/api/board?region=${region}&target=${target}${testing ? `&test=${shift}` : ''}`));
export async function getRank(id, target) {
  const { mine } = await call(`/api/rank?id=${id}&target=${target}${testing ? `&test=${shift}` : ''}`);
  return mine && testing ? { ...mine, rank: mine.rank + rivalsAbove(mine.count) } : mine;
}
export async function postScore(b) {
  const r = await call('/api/score', { ...b, device: device(), ...(testing && { test: shift }) });
  return testing && r.ok && r.rank
    ? { ...r, rank: r.rank + rivalsAbove(r.count), worldRank: r.worldRank + rivalsAbove(r.count) }
    : r;
}
