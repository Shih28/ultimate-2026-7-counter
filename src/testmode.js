// Test mode: the real site on a pretend clock. Scores go to a separate board.
const box = {
  get: (k) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
};
/** The address ends in ?test=<code>. The server checks the code; without the right one this is only a page with a wrong clock. */
export const code = new URLSearchParams(location.search).get('test') ?? '';
export const testing = code.length === 16;
export let shift = testing ? Number(box.get('shift')) || 0 : 0;
export function setShift(ms) {
  shift = Math.round(ms);
  box.set('shift', shift);
}
/** Pretend rivals, so both endings can be seen: 'slow' ones you beat, 'fast' ones you do not. */
export let rivals = testing ? box.get('rivals') || 'slow' : 'none';
export function setRivals(v) {
  rivals = v;
  box.set('rivals', v);
}
const NAMES = ['手速過人的阿宏', '隔壁老王', 'K董', '晚睡冠軍', 'Jenny'],
  SCORES = { slow: [6, 5, 4, 3, 2], fast: [608, 571, 540, 512, 499], none: [] };
const fake = (region) =>
  SCORES[rivals].map((count, i) => ({ id: `rival${i}`, name: NAMES[i], count, region: region === 'ALL' ? 'TW' : region }));
export const withRivals = (b) =>
  b.open && rivals !== 'none' ? { ...b, rows: [...b.rows, ...fake(b.region)].sort((p, q) => q.count - p.count) } : b;
export const rivalsAbove = (count) => SCORES[rivals].filter((n) => n > count).length;
