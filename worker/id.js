const enc = new TextEncoder();
/** Public id of a player's row, or the fingerprint of an address. What went in cannot be read back. */
export async function entryId(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`id:${text}`)));
  return [...h.slice(0, 10)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** One home or phone is a whole /64 in IPv6, so only the first four groups count. */
export function network(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::'),
    a = head ? head.split(':') : [],
    b = tail ? tail.split(':') : [];
  const all = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return all
    .slice(0, 4)
    .map((x) => x.replace(/^0+(?=.)/, ''))
    .join(':');
}
