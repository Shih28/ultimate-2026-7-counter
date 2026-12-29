// The shop shutter in front of the site. Rolling it up is also the tap that lets the browser play sound.
import { C, digit, lettering, splat } from './art.js';
import { calm } from './scene.js';
let art = null,
  key = '';
function slats(W, H) {
  const pic = () => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      return [c, c.getContext('2d')];
    },
    [c, g] = pic(),
    [lines, l] = pic(),
    h = Math.max(22, H / 30);
  for (let y = 0; y < H; y += h) {
    const q = g.createLinearGradient(0, y, 0, y + h);
    q.addColorStop(0, '#3b3456');
    q.addColorStop(0.45, '#2a2440');
    q.addColorStop(0.86, '#1b172b');
    q.addColorStop(1, '#07060c');
    g.fillStyle = q;
    g.fillRect(0, y, W, h + 1);
    l.fillStyle = 'rgba(5,3,12,.5)';
    l.fillRect(0, y + h - 3, W, 3);
    l.fillStyle = 'rgba(255,255,255,.1)';
    l.fillRect(0, y, W, 2);
  }
  const v = g.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, Math.hypot(W, H) * 0.62);
  v.addColorStop(0, 'rgba(255,255,255,.10)');
  v.addColorStop(0.5, 'transparent');
  v.addColorStop(1, 'rgba(0,0,0,.72)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#07060c';
  g.fillRect(0, H - 26, W, 26);
  g.fillStyle = '#5a5180';
  g.fillRect(0, H - 26, W, 5);
  g.fillStyle = C.yellow;
  g.beginPath();
  g.roundRect(W / 2 - 46, H - 19, 92, 11, 6);
  g.fill();
  return { c, lines };
}
/** g: a cleared 2D context of W x H; t: seconds since the page opened. */
export function drawGate(g, W, H, t) {
  if (key !== `${W}x${H}`) {
    key = `${W}x${H}`;
    art = slats(W, H);
  }
  g.drawImage(art.c, 0, 0);
  const u = Math.min(W, H * 0.72),
    cy = H * 0.41,
    s = u * 0.5,
    b = calm ? 0 : t * 5.2,
    y6 = -Math.max(0, Math.sin(b)) * s * 0.12,
    y7 = -Math.max(0, -Math.sin(b)) * s * 0.12,
    sq = (y) => 1 + (y > -1 ? 0.05 : -0.02),
    on = calm ? 1 : Math.min(1, t / 0.45);
  splat(g, W / 2, cy, u * 1.12 * (1 - (1 - on) ** 3), '#6a22f0', 2, 0.4);
  if (on >= 1) {
    digit(g, '6', W / 2 - s * 0.4, cy + y6, s, { rot: -0.1, sx: sq(y6), sy: 2 - sq(y6) });
    digit(g, '7', W / 2 + s * 0.42, cy + y7, s, { rot: 0.1, sx: sq(y7), sy: 2 - sq(y7) });
  }
  lettering(g, 'ULTIMATE 2026/7', W / 2, cy - s * 0.86, u * 0.095, { fill: C.white, rot: -0.03, max: W * 0.86, depth: 0.06 });
  g.drawImage(art.lines, 0, 0); // the slats show through the paint
}
