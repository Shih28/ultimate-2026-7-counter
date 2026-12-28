// What counts as a believable New Year round.
export const ROUND_MS = 67000;
export const MAX_PER_SEC = 10;
export const SEASONS = [2027, 2037];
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
export const canSubmit = (now, target) => now >= target - 1500 && now <= target + 60 * MIN;

/** times: ms offsets of each swap from the start of the round. Returns null or a reason. */
export function checkScore({ count, times, startedAt, target }) {
  if (!Number.isInteger(count) || count < 0) return 'count';
  if (!Array.isArray(times) || times.length !== count) return 'times';
  const playable = Math.min(ROUND_MS, target - startedAt);
  if (count > Math.ceil((playable / 1000) * MAX_PER_SEC)) return 'too_fast';
  const from = ROUND_MS - playable - 2000;
  const gaps = [];
  for (let i = 0; i < count; i++) {
    const t = times[i];
    if (!Number.isFinite(t) || t < from || t > ROUND_MS + 1000) return 'times';
    if (i) { const g = t - times[i - 1]; if (g < 60) return 'too_fast'; gaps.push(g); }
  }
  if (gaps.length >= 20) {
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
    if (sd / mean < 0.02) return 'robotic'; // people are never this even
  }
  return null;
}
