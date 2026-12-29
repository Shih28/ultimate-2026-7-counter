// A round ticket is a signed note, not a database row: midnight must not start with a write storm.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const keyOf = (secret) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export async function signTicket(secret, data) {
  const body = b64(enc.encode(JSON.stringify(data)));
  return `${body}.${b64(new Uint8Array(await crypto.subtle.sign('HMAC', await keyOf(secret), enc.encode(body))))}`;
}
export async function readTicket(secret, ticket) {
  try {
    const [body, sig] = String(ticket).split('.');
    if (!(await crypto.subtle.verify('HMAC', await keyOf(secret), un64(sig), enc.encode(body)))) return null;
    return JSON.parse(dec.decode(un64(body)));
  } catch { return null; }
}
/** Public id of a player's row. The device id itself is never shown to anyone. */
export async function entryId(secret, device) {
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', await keyOf(secret), enc.encode(`id:${device}`)));
  return [...h.slice(0, 10)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
