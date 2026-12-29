// What counts as a believable New Year round.
export const ROUND_MS = 67000;
export const MAX_PER_SEC = 10;
export const SEASONS = [2027, 2037];
export const REVEAL_MS = 180000; // the king is announced this long after local midnight
const MIN = 60000;

/** target must be local midnight of a season's New Year in a real UTC offset. */
export function validTarget(target) {
  if (!Number.isInteger(target)) return false;
  return SEASONS.some((y) => {
    const off = (Date.UTC(y, 0, 1) - target) / MIN;
    return off >= -720 && off <= 840 && off % 15 === 0;
  });
}
export const canStart = (now, target) => now >= target - 35 * MIN && now <= target - 3000;
// Closed before the king is announced, so nobody can post one more than the winner.
export const canSubmit = (now, target) => now >= target - 1500 && now <= target + REVEAL_MS - 4000;
export const revealed = (now, target) => now >= target + REVEAL_MS;
export const yearOf = (target) => new Date(target + 86400000).getUTCFullYear();
/** Higher is better. Same count: whoever got there first. */
export const sortKey = (count, times) => count * 100000 + 99999 - Math.min(99999, Math.max(0, Math.round(times.at(-1) ?? 99999)));

/** times: ms offsets of each swap from the start of the round. Returns null or a reason. */
export function checkScore({ count, times }) {
  if (!Number.isInteger(count) || count < 0) return 'count';
  if (!Array.isArray(times) || times.length !== count) return 'times';
  if (count > Math.ceil((ROUND_MS / 1000) * MAX_PER_SEC)) return 'too_fast';
  const gaps = [];
  for (let i = 0; i < count; i++) {
    const t = times[i];
    if (!Number.isFinite(t) || t < -1000 || t > ROUND_MS + 1000) return 'times';
    if (i) { const g = t - times[i - 1]; if (g < 60) return 'too_fast'; gaps.push(g); }
  }
  if (gaps.length >= 20) {
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
    if (sd / mean < 0.02) return 'robotic'; // people are never this even
  }
  return null;
}
