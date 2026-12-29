// All artwork is drawn here from code: bubble-letter digits, gloved hands, paint and the wall.
export const C = {
  ink: '#0b0912',
  wall: '#15121f',
  white: '#ffffff',
  pink: '#ff2d87',
  cyan: '#1fd5ff',
  yellow: '#ffd91a',
  lime: '#a8ff2a',
  orange: '#ff7a1a',
  red: '#ff2b3d',
  blue: '#2b5cff',
};
/** Paint for splats, in the order they are used. */
export const COLS = [C.pink, C.cyan, C.yellow, C.lime, C.orange];
export const FONT = "'Titan One','Chiron GoRound TC','PingFang TC','Noto Sans TC',sans-serif";
export const TAG = "'Sedgwick Ave Display','Chiron GoRound TC','PingFang TC',cursive";

const make = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c;
};
export const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const TAU = Math.PI * 2;

// Centre lines on a 100 x 140 box; a fat round stroke turns them into bubble letters.
export const LINES = {
  0: 'M50 24 C22 24 20 48 20 70 C20 92 22 116 50 116 C78 116 80 92 80 70 C80 48 78 24 50 24 Z',
  2: 'M22 46 C22 14 80 14 78 46 C76 70 34 88 24 114 L80 114',
  6: 'M74 24 C42 28 20 56 21 88 C22 126 80 126 80 90 C80 58 34 58 23 84',
  7: 'M20 26 L80 26 C66 52 52 82 47 116',
  '?': 'M26 46 C26 12 78 12 76 46 C74 68 50 66 50 90',
  1: 'M34 40 L54 25 L54 116',
  3: 'M24 38 C32 14 78 18 74 46 C72 62 56 66 46 67 C62 66 82 74 79 94 C75 124 30 122 22 98',
  4: 'M60 116 L60 24 L20 88 L82 88',
  5: 'M76 25 L34 25 L29 64 C46 50 80 60 79 88 C78 122 32 122 22 100',
  8: 'M50 68 C20 62 22 24 50 24 C78 24 80 62 50 68 C14 76 16 116 50 116 C84 116 86 76 50 68 Z',
  9: 'M77 56 C77 82 22 84 21 52 C20 14 79 14 79 52 C80 84 60 112 28 116',
};
export const GOLD = { fill: ['#fff6b0', C.yellow, C.orange], rim: '#b34700', halo: C.pink };
export const LOOK = {
  6: { fill: [C.yellow, C.orange, C.pink], rim: '#c4004f', halo: C.cyan },
  7: { fill: ['#7af0ff', C.cyan, C.blue], rim: '#1430a8', halo: C.yellow },
  0: { fill: ['#e6ff5c', C.lime, '#1fbf62'], rim: '#0c7a45', halo: C.pink },
  2: { fill: ['#e6ff5c', C.lime, '#1fbf62'], rim: '#0c7a45', halo: C.pink },
};
export const DRIPS = {
  '?': [],
  1: [],
  3: [],
  4: [],
  5: [],
  8: [],
  9: [],
  6: [
    [30, 112, 22],
    [66, 113, 34],
  ],
  7: [[47, 118, 26]],
  0: [
    [38, 114, 28],
    [62, 114, 16],
  ],
  2: [
    [34, 114, 20],
    [70, 114, 32],
  ],
};

const S = 4,
  PAD = 46; // sprite scale and padding in box units
const sprites = {};
function digitSprite(ch) {
  if (sprites[ch]) return sprites[ch];
  const p = new Path2D(LINES[ch]),
    look = LOOK[ch],
    W = 34;
  const c = make((100 + PAD * 2) * S, (140 + PAD * 2) * S),
    g = c.getContext('2d');
  const setup = (x) => {
    x.setTransform(S, 0, 0, S, PAD * S, PAD * S);
    x.lineCap = x.lineJoin = 'round';
  };
  setup(g);
  const line = (x, w, col, dx = 0, dy = 0) => {
    x.save();
    x.translate(dx, dy);
    x.lineWidth = w;
    x.strokeStyle = col;
    x.stroke(p);
    x.restore();
  };
  const drips = (w, col, dx = 0, dy = 0) => {
    for (const [x, y, len] of DRIPS[ch]) {
      g.beginPath();
      g.moveTo(x + dx, y + dy);
      g.lineTo(x + dx, y + len + dy);
      g.lineWidth = w;
      g.strokeStyle = col;
      g.stroke();
    }
  };
  for (let i = 0; i <= 12; i += 2) line(g, W + 25, look.halo, i, i);
  drips(20, look.halo);
  for (let i = 0; i <= 12; i += 1) line(g, W + 14, C.ink, i, i);
  drips(11, C.ink);
  // Paint layer, shaded inside its own shape.
  const f = make(c.width, c.height),
    x = f.getContext('2d');
  setup(x);
  line(x, W, look.rim);
  x.globalCompositeOperation = 'source-atop';
  const gr = x.createLinearGradient(0, 8, 0, 134);
  look.fill.forEach((k, i) => gr.addColorStop([0.05, 0.5, 0.95][i], k));
  line(x, W, gr, -3.5, -4);
  const r = rng(ch.charCodeAt(0) * 77);
  x.fillStyle = 'rgba(255,255,255,.95)';
  for (let i = 0; i < 9; i++) {
    x.beginPath();
    x.arc(r() * 100, 60 + r() * 72, 1.2 + r() * 2.6, 0, TAU);
    x.fill();
  }
  x.setLineDash([46, 9, 10, 400]);
  x.lineDashOffset = ch === '0' ? -170 : -6;
  line(x, 5, 'rgba(255,255,255,.95)', -8, -8.5);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(f, 0, 0);
  setup(g);
  for (const [dx, dy, len] of DRIPS[ch]) {
    g.beginPath();
    g.moveTo(dx, dy + 11);
    g.lineTo(dx, dy + len - 2);
    g.lineWidth = 5;
    g.strokeStyle = look.fill[2];
    g.stroke();
  }
  const sil = make(c.width, c.height),
    q = sil.getContext('2d');
  q.drawImage(c, 0, 0);
  q.globalCompositeOperation = 'source-in';
  q.fillStyle = '#fff';
  q.fillRect(0, 0, sil.width, sil.height);
  return (sprites[ch] = { c, sil });
}
/** Draws a digit centred on x,y with cap height h. */
export function digit(g, ch, x, y, h, { rot = 0, sx = 1, sy = 1, flash = 0, alpha = 1 } = {}) {
  const s = digitSprite(String(ch)),
    k = h / 140;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(k * sx, k * sy);
  g.globalAlpha *= alpha;
  const w = 100 + PAD * 2,
    hh = 140 + PAD * 2;
  if (flash < 1) g.drawImage(s.c, -w / 2, -hh / 2, w, hh);
  if (flash > 0) {
    g.globalAlpha *= flash;
    g.drawImage(s.sil, -w / 2, -hh / 2, w, hh);
  }
  g.restore();
}

/** Palm-up cartoon glove. flip = mirrored. */
export function glove(g, x, y, s, flip = false, col = C.white) {
  g.save();
  g.translate(x, y);
  g.scale(flip ? -s / 100 : s / 100, s / 100);
  g.lineCap = g.lineJoin = 'round';
  const hand = new Path2D(
    'M-48 34 C-52 14 -44 2 -30 0 C-10 -2 6 2 22 -2 C34 -6 44 -14 53 -10 C61 -6 56 6 48 12 C56 14 58 23 50 27 C54 32 50 39 42 40 C42 46 36 49 28 49 C8 54 -16 56 -48 50 Z',
  );
  const thumb = new Path2D('M-22 6 C-30 -12 -18 -26 -8 -20 C0 -15 -6 -4 2 4');
  for (const [w, k] of [
    [20, C.pink],
    [10, C.ink],
  ]) {
    g.strokeStyle = k;
    g.lineWidth = w;
    g.stroke(hand);
    g.stroke(thumb);
  }
  g.fillStyle = col;
  g.fill(thumb);
  g.fill(hand);
  g.strokeStyle = C.ink;
  g.lineWidth = 4;
  g.stroke(new Path2D('M48 12 C40 17 32 18 24 18 M50 27 C40 31 32 31 24 31 M42 40 C34 43 28 43 22 42 M-22 6 C-16 14 -6 15 4 10'));
  g.fillStyle = C.yellow;
  g.lineWidth = 6;
  const cuff = new Path2D('M-66 28 L-46 30 L-46 54 L-66 56 Z');
  g.stroke(cuff);
  g.fill(cuff);
  g.restore();
}

const splats = new Map();
function splatSprite(color, k) {
  const id = color + k;
  if (splats.has(id)) return splats.get(id);
  const c = make(400, 400),
    g = c.getContext('2d'),
    r = rng(k * 991 + 7);
  g.translate(200, 200);
  g.fillStyle = color;
  g.beginPath();
  const n = 22,
    pts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU,
        d = (i % 2 ? 58 : 82) + r() * 42;
      return [Math.cos(a) * d, Math.sin(a) * d];
    });
  for (let i = 0; i < n; i++) {
    const a = pts[i],
      b = pts[(i + 1) % n],
      m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    i ? g.quadraticCurveTo(a[0], a[1], m[0], m[1]) : g.moveTo(m[0], m[1]);
  }
  g.quadraticCurveTo(pts[0][0], pts[0][1], (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
  g.fill();
  for (let i = 0; i < 46; i++) {
    const a = r() * TAU,
      d = 95 + r() * r() * 100;
    g.beginPath();
    g.arc(Math.cos(a) * d, Math.sin(a) * d, 1.5 + r() * r() * 13, 0, TAU);
    g.fill();
  }
  splats.set(id, c);
  return c;
}
export function splat(g, x, y, size, color, k = 0, rot = 0, alpha = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.globalAlpha *= alpha;
  g.drawImage(splatSprite(color, k % 4), -size / 2, -size / 2, size, size);
  g.restore();
}

/** Night grade: pulls the room back so the paint pops. k 1 = full grade, 0 = untouched. */
export function grade(g, x, y, w, h, k = 1) {
  if (k <= 0) return;
  g.save();
  g.globalCompositeOperation = 'saturation';
  g.globalAlpha = 0.5 * k;
  g.fillStyle = '#808080';
  g.fillRect(x, y, w, h);
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = 0.62 * k;
  const gr = g.createRadialGradient(x + w / 2, y + h * 0.42, h * 0.12, x + w / 2, y + h * 0.42, Math.hypot(w, h) * 0.6);
  gr.addColorStop(0, '#b8aef0');
  gr.addColorStop(1, '#24135c');
  g.fillStyle = gr;
  g.fillRect(x, y, w, h);
  g.restore();
}

/** Outlined lettering with a hard drop shadow. */
export function lettering(
  g,
  text,
  x,
  y,
  size,
  {
    fill = C.white,
    edge = C.ink,
    halo = null,
    align = 'center',
    rot = 0,
    font = FONT,
    depth = 0.09,
    max = 0,
    alpha = 1,
    scale = 1,
  } = {},
) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(scale, scale);
  g.globalAlpha *= alpha;
  g.font = `900 ${size}px ${font}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (max) {
    const w = g.measureText(text).width;
    if (w > max) g.scale(max / w, max / w);
  }
  const d = size * depth;
  if (halo) {
    g.strokeStyle = halo;
    g.lineWidth = size * 0.36;
    g.strokeText(text, d / 2, d / 2);
  }
  g.strokeStyle = edge;
  g.lineWidth = size * 0.2;
  for (let i = 0; i <= 3; i++) g.strokeText(text, (d * i) / 3, (d * i) / 3);
  if (Array.isArray(fill)) {
    const gr = g.createLinearGradient(0, -size / 2, 0, size / 2);
    fill.forEach((k, i) => gr.addColorStop(i / (fill.length - 1), k));
    fill = gr;
  }
  g.fillStyle = fill;
  g.fillText(text, 0, 0);
  g.restore();
}

/** Flat crown sticker, w wide, sitting on x,y. */
export function crown(g, x, y, w, rot = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(w / 200, w / 200);
  g.lineJoin = 'round';
  const p = new Path2D('M-88 0 L-100 -92 L-52 -48 L0 -118 L52 -48 L100 -92 L88 0 Z'),
    dots = [
      [-100, -98],
      [0, -126],
      [100, -98],
    ];
  for (const [lw, k] of [
    [42, C.pink],
    [24, C.ink],
  ]) {
    g.strokeStyle = g.fillStyle = k;
    g.lineWidth = lw;
    g.stroke(p);
    for (const [a, b] of dots) {
      g.beginPath();
      g.arc(a, b, 13 + lw / 2, 0, TAU);
      g.fill();
    }
  }
  const gr = g.createLinearGradient(0, -120, 0, 0);
  gr.addColorStop(0, '#fff6b0');
  gr.addColorStop(0.5, C.yellow);
  gr.addColorStop(1, C.orange);
  g.fillStyle = gr;
  g.fill(p);
  for (const [a, b] of dots) {
    g.beginPath();
    g.arc(a, b, 13, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#b34700';
  g.fillRect(-86, -20, 172, 6);
  for (const [a, k] of [
    [-48, C.cyan],
    [0, C.pink],
    [48, C.cyan],
  ]) {
    g.fillStyle = k;
    g.beginPath();
    g.arc(a, -36, a ? 8 : 11, 0, TAU);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.beginPath();
  g.ellipse(-70, -50, 5, 18, -0.15, 0, TAU);
  g.fill();
  g.restore();
}

/** Practice court: dark asphalt, painted lines. */
export function court(g, W, H) {
  const r = rng(12);
  g.save();
  g.fillStyle = '#062a33';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.2)';
    g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3);
  }
  const glow = g.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, H * 0.55);
  glow.addColorStop(0, 'rgba(31,213,255,.34)');
  glow.addColorStop(1, 'transparent');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(168,255,42,.5)';
  g.lineWidth = W * 0.013;
  g.strokeRect(W * 0.04, W * 0.04, W * 0.92, H - W * 0.08);
  g.beginPath();
  g.moveTo(W * 0.04, H * 0.735);
  g.lineTo(W * 0.96, H * 0.735);
  g.stroke();
  g.beginPath();
  g.arc(W / 2, H * 0.735, W * 0.3, 0, TAU);
  g.stroke();
  g.restore();
  g.save();
  for (let i = 0; i < 260; i++) {
    g.fillStyle = 'rgba(6,42,51,.55)';
    g.fillRect(r() * W, r() * H, 4 + r() * 26, 2 + r() * 5);
  }
  g.restore(); // worn paint
}

/** Night-time brick wall with overspray. */
export function wall(g, W, H, seed = 67, plain = false) {
  const r = rng(seed);
  g.save();
  g.fillStyle = '#0e0b17';
  g.fillRect(0, 0, W, H);
  const bh = Math.max(26, Math.round(Math.max(W, H) / 38)),
    bw = bh * 2.5;
  for (let row = 0, y = 0; y < H; y += bh, row++)
    for (let x = row % 2 ? -bw / 2 : 0; x < W; x += bw) {
      const v = r();
      g.fillStyle = `hsl(${252 + v * 14} ${20 + v * 8}% ${9.5 + r() * 4.5}%)`;
      g.beginPath();
      g.roundRect(x + 1.5, y + 1.5, bw - 3, bh - 3, 3);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.035)';
      g.fillRect(x + 3, y + 2, bw - 6, 1.5);
    }
  const spray = (x, y, rad, col, a) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, col);
    gr.addColorStop(1, 'transparent');
    g.globalAlpha = a;
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  const m = Math.max(W, H);
  spray(W * 0.02, H * 0.12, m * 0.34, C.pink, 0.34);
  spray(W, H * 0.4, m * 0.36, C.blue, 0.4);
  spray(W * 0.1, H * 0.95, m * 0.32, C.cyan, 0.2);
  spray(W * 0.9, H * 0.98, m * 0.2, C.orange, 0.2);
  if (plain) {
    g.restore();
    return;
  }
  for (let i = 0; i < 4; i++) {
    const edge = r() < 0.5 ? r() * 0.12 : 0.88 + r() * 0.12;
    splat(g, edge * W, r() * H, m * (0.06 + r() * 0.08), COLS[i % 5], i, r() * 6, 0.75);
  }
  g.globalAlpha = 0.9;
  for (let i = 0; i < 18; i++) {
    g.fillStyle = COLS[(r() * 5) | 0];
    g.beginPath();
    g.arc((r() < 0.5 ? r() * 0.15 : 1 - r() * 0.15) * W, r() * H, r() * r() * bh * 0.2 + 0.8, 0, TAU);
    g.fill();
  }
  g.restore();
}
