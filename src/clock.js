// Countdown target: the player's own local midnight, on a clock corrected by the server.
let offset = 0;
export const now = () => Date.now() + offset;
export const setServerTime = (serverMs, sentAt, gotAt) => { offset = serverMs - (sentAt + gotAt) / 2; };
export const ROUND_MS = 67000;
export const LOBBY_MS = 30 * 60000;
export const SEASONS = [2027, 2037]; // 2026->7 now, 2036->7 next
export const midnightOf = (year) => new Date(year, 0, 1, 0, 0, 0, 0).getTime();
export function season(t = now()) {
  const year = SEASONS.find((y) => t < midnightOf(y)) ?? SEASONS.at(-1);
  return { year, target: midnightOf(year) };
}
export function split(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
}
