// Counts "6-7" swaps: one hand goes up while the other comes down = 1.
// Works on direction reversals of (left height - right height), so it does not
// care where the hands rest or how far the player stands from the camera.
export const MIN_SWING = 0.3;   // in shoulder widths
export const MIN_GAP_MS = 70;   // faster than this is tracking jitter
const MIN_SHARE = 0.18;         // each hand must do at least this share of the move

export class SwingCounter {
  constructor() { this.count = 0; this.times = []; this.reset(); }
  reset() { this.dir = 0; this.ext = null; this.last = -1e9; }

  /** l, r: hand heights in shoulder widths (up = larger). Returns true when a swap is counted. */
  push(l, r, t) {
    const p = { d: l - r, l, r };
    if (!this.ext) { this.ext = p; this.lo = p; this.hi = p; return false; }
    if (this.dir === 0) {
      // The first move only tells us which way the hands are going.
      if (p.d < this.lo.d) this.lo = p;
      if (p.d > this.hi.d) this.hi = p;
      if (p.d - this.lo.d >= MIN_SWING) { this.dir = 1; this.ext = p; }
      else if (this.hi.d - p.d >= MIN_SWING) { this.dir = -1; this.ext = p; }
      return false;
    }
    if ((p.d - this.ext.d) * this.dir >= 0) { this.ext = p; return false; }
    const move = Math.abs(p.d - this.ext.d);
    if (move < MIN_SWING || t - this.last < MIN_GAP_MS) return false;
    const ml = p.l - this.ext.l, mr = p.r - this.ext.r;
    const bothHands = ml * mr < 0 && Math.min(Math.abs(ml), Math.abs(mr)) >= MIN_SHARE * move;
    this.dir = -this.dir;
    this.ext = p;
    if (!bothHands) return false;
    this.last = t;
    this.count++;
    this.times.push(t);
    return true;
  }
}
