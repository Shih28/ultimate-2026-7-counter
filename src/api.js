async function call(path, body) {
  const ctl = new AbortController(), id = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal } : { signal: ctl.signal });
    if (!r.headers.get('Content-Type')?.includes('json')) throw new Error('offline');
    return await r.json();
  } finally { clearTimeout(id); }
}
export const getTime = () => call('/api/time');
export const getBoard = (region = '') => call(`/api/board?region=${region}`);
export const startRound = (target) => call('/api/round', { target });
export const postScore = (b) => call('/api/score', b);
