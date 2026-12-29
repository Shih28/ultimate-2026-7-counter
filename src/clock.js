// Countdown target: the player's own local midnight, on a clock corrected by the server.
import { shift } from './testmode.js';
let offset = 0;
export const now = () => Date.now() + offset + shift;
let best = Infinity,
  bestAt = 0,
  frozen = false;
/** Keeps the sample with the quickest round trip. Never moves the clock during a round. */
export function setServerTime(serverMs, sentAt, gotAt) {
  const trip = gotAt - sentAt;
  if (frozen || trip > 1500 || (trip > best * 1.5 && gotAt - bestAt < 20 * 60000)) return;
  best = trip;
  bestAt = gotAt;
  offset = serverMs - (sentAt + gotAt) / 2;
}
export const freezeClock = (on) => {
  frozen = on;
};
export const ROUND_MS = 67000;
export const LOBBY_MS = 30 * 60000;
export const REVEAL_MS = 180000; // the king is announced this long after midnight
export const PULL_MS = 150000; // a practice round is stopped this long before midnight
export const SEASONS = [2027, 2037]; // 2026->7 now, 2036->7 next
export const midnightOf = (year) => new Date(year, 0, 1, 0, 0, 0, 0).getTime();
export function season(t = now()) {
  const year = SEASONS.find((y) => t < midnightOf(y)) ?? SEASONS.at(-1);
  return { year, target: midnightOf(year) };
}
/** The last New Year that has passed here, or 0: whose board to show. */
export const lastMidnight = (t = now()) =>
  SEASONS.map(midnightOf)
    .filter((m) => t >= m)
    .at(-1) ?? 0;
export function split(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
}
