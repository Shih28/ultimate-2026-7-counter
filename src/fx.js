// Page-wide paint: click splats and the roller wipe between screens.
import { COLS, splat } from './art.js';
import { calm } from './scene.js';
const cv = document.getElementById('fx'),
  g = cv.getContext('2d');
let items = [],
  wipe = null,
  on = false;
const size = () => {
  const d = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * d;
  cv.height = innerHeight * d;
  g.setTransform(d, 0, 0, d, 0, 0);
};
addEventListener('resize', size);
size();
cv.hidden = true; // an empty full-screen layer still costs a phone something
const kick = () => {
  if (!on) {
    on = true;
    cv.hidden = false;
    requestAnimationFrame(frame);
  }
};
export function pop(x, y, s = 120) {
  if (calm) return;
  items.push({
    x,
    y,
    s,
    t: performance.now(),
    c: COLS[(Math.random() * 5) | 0],
    k: (Math.random() * 4) | 0,
    r: Math.random() * 6,
  });
  kick();
}
export function wipeTo(swap) {
  if (calm) {
    swap();
    return Promise.resolve();
  }
  if (wipe) {
    wipe.swap?.();
    wipe.done();
  } // whoever waits for the old one must not wait forever
  return new Promise((done) => {
    wipe = { t: performance.now(), swap, done };
    kick();
  });
}
function band(i, n, p, W, H) {
  // one fat roller stroke
  const h = H / n,
    y = i * h,
    dir = i % 2 ? -1 : 1,
    k = Math.min(1, Math.max(0, p));
  const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2,
    w = (W + h * 2) * e;
  g.beginPath();
  g.roundRect(dir > 0 ? -h : W + h - w, y - 2, w, h + 4, [h / 2]);
  return e;
}
function frame(now) {
  const W = innerWidth,
    H = innerHeight;
  g.clearRect(0, 0, W, H);
  items = items.filter((i) => now - i.t < 650);
  for (const i of items) {
    const k = (now - i.t) / 650;
    splat(g, i.x, i.y, i.s * (1 - (1 - Math.min(1, k * 4)) ** 3), i.c, i.k, i.r, 1 - Math.max(0, k - 0.45) / 0.55);
  }
  if (wipe) {
    const p = (now - wipe.t) / 1000,
      n = 5,
      IN = 0.34,
      st = 0.045;
    if (p < IN + st * n)
      for (let i = 0; i < n; i++) {
        band(i, n, (p - i * st) / IN, W, H);
        g.fillStyle = COLS[i];
        g.fill();
      }
    else {
      if (wipe.swap) {
        const s = wipe.swap;
        wipe.swap = null;
        s();
      }
      const q = p - IN - st * n - 0.03;
      for (let i = 0; i < n; i++) {
        g.fillStyle = COLS[i];
        g.fillRect(0, (i * H) / n - 1, W, H / n + 2);
      }
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = '#000';
      for (let i = 0; i < n; i++) {
        band(i, n, (q - i * st) / IN, W, H);
        g.fill();
      }
      g.globalCompositeOperation = 'source-over';
      if (q > IN + st * n) {
        const d = wipe.done;
        wipe = null;
        g.clearRect(0, 0, W, H);
        d();
      }
    }
  }
  if (items.length || wipe) requestAnimationFrame(frame);
  else {
    on = false;
    cv.hidden = true;
  }
}
