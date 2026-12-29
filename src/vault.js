// Keeps the New Year round (its pictures too) on this device, so the page can be closed before the ranking is out.
import { testing } from './testmode.js';
const KEY = testing ? 'test' : 'live';
const db = () =>
  new Promise((ok, no) => {
    const r = indexedDB.open('ultimate67', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('rounds');
    r.onsuccess = () => ok(r.result);
    r.onerror = r.onblocked = () => no(r.error);
  });
async function run(mode, ask) {
  const d = await db();
  try {
    return await new Promise((ok, no) => {
      const tx = d.transaction('rounds', mode),
        r = ask(tx.objectStore('rounds'));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } finally {
    d.close();
  }
}
// Pictures go in as plain bytes: Safari's private windows refuse to store blobs.
export async function putRound({ last, nick }) {
  const shot = last.frames.filter((f) => f.blob),
    frames = await Promise.all(shot.map(async ({ blob, ...f }) => ({ ...f, jpg: await blob.arrayBuffer() })));
  await run('readwrite', (s) => s.put({ last: { ...last, frames }, nick }, KEY));
}
export async function getRound() {
  const v = await run('readonly', (s) => s.get(KEY));
  if (v) v.last.frames = v.last.frames.map(({ jpg, ...f }) => ({ ...f, blob: new Blob([jpg], { type: 'image/jpeg' }) }));
  return v;
}
export const dropRound = () => run('readwrite', (s) => s.delete(KEY)).catch(() => {});
