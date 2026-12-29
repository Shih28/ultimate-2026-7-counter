// Everything that moves. Pure functions of time, so the live game and the exported video match.
import { C, FONT, TAG, digit, glove, lettering, rng, splat } from './art.js';
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const outCubic = (k) => 1 - (1 - k) ** 3;
const inCubic = (k) => k ** 3;
const outBack = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
const spring = (t, f = 26, d = 7) => (t < 0 ? 0 : Math.cos(t * f) * Math.exp(-t * d));
const mix = (p, q, k) => ({ x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k) });
export const ease = { clamp, lerp, seg, outCubic, inCubic, outBack, spring };
export const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let stage = null;
/** Plugs in the 3D stage; without it everything falls back to flat drawing. */
export const useStage = (s) => {
  const was = stage;
  stage = s;
  return was;
};

/** The 6's power-up ring. e: 0..1 */
export function aura(g, x, y, size, e, t) {
  if (e <= 0.02) return;
  g.save();
  g.translate(x, y);
  g.globalCompositeOperation = 'lighter';
  const col = e > 0.8 ? C.yellow : e > 0.4 ? C.orange : C.pink,
    R = size * (0.75 + e * 0.6);
  const gr = g.createRadialGradient(0, 0, size * 0.2, 0, 0, R * 1.25);
  gr.addColorStop(0, col);
  gr.addColorStop(1, 'transparent');
  g.globalAlpha = 0.25 + e * 0.5;
  g.fillStyle = gr;
  g.fillRect(-R * 1.3, -R * 1.3, R * 2.6, R * 2.6);
  g.globalAlpha = 0.9;
  g.fillStyle = col;
  const n = Math.round(8 + e * 16),
    r = rng(6);
  for (let i = 0; i < n; i++) {
    // flames licking upward
    const a = (i / n) * TAU,
      life = (t * (1.2 + r()) + r()) % 1,
      rad = size * 0.52 + life * size * 0.3 * e;
    const px = Math.cos(a) * rad,
      py = Math.sin(a) * rad * 1.1 - life * size * 0.5 * e,
      s = size * 0.07 * (1 - life) * (0.6 + e);
    g.beginPath();
    g.moveTo(px - s, py);
    g.quadraticCurveTo(px, py - s * 5, px + s, py);
    g.arc(px, py, s, 0, Math.PI);
    g.fill();
  }
  if (e > 0.75) {
    // sparks when nearly full
    g.strokeStyle = C.white;
    g.lineWidth = size * 0.02;
    const q = rng(Math.floor(t * 14));
    for (let i = 0; i < 4; i++) {
      let a = q() * TAU,
        d = size * 0.5;
      g.beginPath();
      g.moveTo(Math.cos(a) * d, Math.sin(a) * d);
      for (let j = 0; j < 4; j++) {
        a += (q() - 0.5) * 0.5;
        d += size * 0.1;
        g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      g.stroke();
    }
  }
  g.restore();
}

/** 6 and 7 riding the player's hands. size = digit height. */
export function handDigits(g, L, R, size, { energy = 0, t = 0, pulse = 0, spin = [0, 0], W = 0, H = 0, view }) {
  if (stage && W) {
    stage.hands(L, R, size, W, H, { energy, t, pulse, spin, view });
    return stage.blit(g, W, H, view);
  }
  aura(g, L.x, L.y - size * 0.5, size, energy, t);
  const k = 1 + pulse * 0.16,
    shake = calm ? 0 : energy > 0.7 ? Math.sin(t * 70) * size * 0.012 : 0;
  digit(g, '7', R.x, R.y - size * 0.55, size * k, { rot: 0.08 + pulse * 0.06 });
  digit(g, '6', L.x + shake, L.y - size * 0.55, size * k * (1 + energy * 0.14), { rot: -0.08 - pulse * 0.06 });
}

/** Demo loop for the home page: gloves juggling 6 and 7. */
export function demoHands(g, W, H, t) {
  const a = calm ? 0.35 : Math.sin(t * 6.2),
    s = Math.min(H * 0.5, W * 0.36),
    y = H * 0.76,
    dx = s * 0.52;
  for (const [ch, sgn] of [
    ['6', -1],
    ['7', 1],
  ]) {
    const yy = y + a * sgn * s * 0.17;
    glove(g, W / 2 + sgn * dx, yy, s * 0.62, sgn > 0);
    digit(g, ch, W / 2 + sgn * dx, yy - s * 0.6 - Math.max(0, -a * sgn) * s * 0.06, s, { rot: sgn * 0.07 + a * 0.05 });
  }
}

// ---------------------------------------------------------------- finale
// Paced like a fighting-game super: wind-up, dash, hit-stop, launch, beat, counter-hit.
export const F = {
  dash: 0.5,
  hit1: 0.62,
  go1: 1.16,
  d1: 1.82,
  d2: 1.96,
  d3: 2.1,
  land: 2.34,
  glint: 2.72,
  comet: 2.96,
  hit2: 3.26,
  go2: 3.84,
  text: 4.55,
  end: 8.6,
};

function burstLines(g, x, y, W, H, col, n, inner, seed) {
  const r = rng(seed),
    R = Math.hypot(W, H);
  g.fillStyle = col;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = ((i + r() * 0.7) / n) * TAU,
      w = 0.012 + r() * 0.035,
      d = inner * (0.8 + r() * 0.7);
    g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    g.lineTo(x + Math.cos(a - w) * R, y + Math.sin(a - w) * R);
    g.lineTo(x + Math.cos(a + w) * R, y + Math.sin(a + w) * R);
  }
  g.fill();
}
export function finaleLayout(W, H, st) {
  const D = Math.min(W * 0.295, H * 0.42),
    gap = D * 0.76,
    cx = W / 2 - D * 0.04,
    cy = H * 0.48;
  const slot = (i) => ({ x: cx + (i - 1.5) * gap, y: cy });
  const s0 = st.size ?? D * 0.6;
  const L = { x: st.L.x, y: st.L.y - s0 * 0.55 },
    R = { x: st.R.x, y: st.R.y - s0 * 0.55 };
  return { D, slot, cx, cy, s0, L, R };
}
function shakeAt(t, D) {
  if (calm) return [0, 0];
  let a = 0;
  for (const [at, p, len] of [
    [F.hit1, 0.09, 0.5],
    [F.d1, 0.02, 0.15],
    [F.d2, 0.02, 0.15],
    [F.d3, 0.02, 0.15],
    [F.land, 0.045, 0.25],
    [F.hit2, 0.13, 0.8],
  ])
    if (t >= at && t < at + len) a = Math.max(a, p * (1 - (t - at) / len));
  return [Math.sin(t * 131) * a * D, Math.cos(t * 97) * a * D];
}

/** Backdrop over the camera picture. */
export function finaleBack(g, t, W, H, st) {
  const { slot, L, R, cy, D } = finaleLayout(W, H, st);
  g.save();
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  const eye = { x: W / 2, y: H / 2 },
    mid = stage ? eye : mix(L, R, 0.7);
  if (t < F.hit1) {
    g.fillStyle = `rgba(11,9,18,${0.8 * outCubic(seg(t, 0, 0.25))})`;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = seg(t, 0.05, 0.3) * 0.75;
    burstLines(g, L.x, L.y, W, H, C.orange, 34, D * (1.7 - t), Math.floor(t * 24));
  } else if (t < F.go1) {
    // first impact frame, held
    g.fillStyle = calm ? C.ink : C.yellow;
    g.fillRect(0, 0, W, H);
    burstLines(g, mid.x, mid.y, W, H, calm ? C.wall : C.ink, 46, D * 0.9, 3);
  } else if (t < F.hit2) {
    const k = seg(t, F.go1, F.go1 + 0.45);
    g.fillStyle = `rgba(11,9,18,${lerp(0.88, 0.5, k)})`;
    g.fillRect(0, 0, W, H);
    if (k < 1) {
      g.globalAlpha = 1 - k;
      burstLines(g, mid.x, mid.y, W, H, C.yellow, 30, D * (1 + k * 3), 4);
      g.globalAlpha = 1;
    }
    const s = stage ? eye : slot(3);
    if (t > F.glint) {
      g.globalAlpha = seg(t, F.glint, F.hit2) * 0.6;
      burstLines(g, s.x, s.y, W, H, C.cyan, 26, D * 1.3, Math.floor(t * 20));
    }
  } else if (t < F.go2) {
    const s = stage ? eye : slot(3);
    g.fillStyle = calm ? C.ink : C.white;
    g.fillRect(0, 0, W, H);
    burstLines(g, s.x, s.y, W, H, calm ? C.wall : t < F.hit2 + 0.12 ? C.ink : C.pink, 60, D * 0.8, 9);
  } else {
    const k = outCubic(seg(t, F.go2, F.go2 + 0.6));
    g.fillStyle = `rgba(11,9,18,${lerp(0.85, 0.42, k)})`;
    g.fillRect(0, 0, W, H);
    // One picture: a cyan bang behind the 7. Everything else stays quiet.
    const at = { x: slot(3).x + D * 0.1, y: cy };
    g.save();
    g.translate(at.x, at.y);
    g.rotate((calm ? 0 : t - F.go2) * 0.1);
    g.globalAlpha = 0.22 * k;
    g.fillStyle = C.blue;
    const RR = Math.hypot(W, H) * 1.3;
    for (let i = 0; i < 12; i++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, RR, (i / 12) * TAU, ((i + 0.5) / 12) * TAU);
      g.fill();
    }
    g.restore();
    for (const [dx, dy, s, c, kind, d] of [
      [0, 0, 2.9, C.blue, 2, 0],
      [0.72, -0.95, 0.75, C.yellow, 1, 0.1],
      [-0.62, 0.98, 0.5, C.yellow, 3, 0.18],
    ]) {
      const p = seg(t, F.go2 + d, F.go2 + d + 0.14);
      if (p > 0) splat(g, at.x + dx * D, at.y + dy * D, D * s * outBack(p), c, kind, 0.6);
    }
  }
  g.restore();
}

function trail(g, ch, pos, h, n, opt) {
  for (let i = n; i > 0; i--) {
    const p = pos(i);
    digit(g, ch, p.x, p.y, h, { ...opt, alpha: 0.5 * (1 - i / (n + 1)), flash: 0.5 });
  }
}
function star(g, x, y, s, rot, col = C.white) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = col;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU,
      d = i % 2 ? s * 0.14 : s;
    g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  g.fill();
  g.restore();
}
function confetti(g, t, x, y, D, H, seed, n, power) {
  const r = rng(seed),
    cols = [C.pink, C.cyan, C.yellow, C.lime, C.orange, C.white];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU,
      v = (0.5 + r()) * power * D,
      spin = (r() - 0.5) * 16,
      w = D * (0.03 + r() * 0.05),
      drag = 1 - Math.exp(-t * 2.2),
      g0 = D * (0.9 + r() * 0.7);
    const px = x + Math.cos(a) * v * drag,
      py = y + Math.sin(a) * v * drag * 0.9 - D * 0.5 * drag + 0.5 * g0 * t * t * 0.55;
    if (py > H * 1.6) continue;
    g.save();
    g.translate(px, py);
    g.rotate(spin * t);
    g.fillStyle = cols[i % 6];
    if (i % 3) g.fillRect(-w / 2, -w / 4, w, (w / 2) * Math.abs(Math.cos(spin * t * 0.7)) + 1);
    else {
      g.beginPath();
      g.arc(0, 0, w * 0.42, 0, TAU);
      g.fill();
    }
    g.restore();
  }
}

/** Characters and effects. st: { L, R, size, bobL, bobR } in the same pixel space as W,H. */
export function finaleFront(g, t, W, H, st) {
  const { D, slot, cx, cy, s0, L, R } = finaleLayout(W, H, st);
  const bob = seg(t, F.text, F.text + 0.5),
    bL = clamp((st.bobL ?? 0) * D, -D * 0.3, D * 0.3) * bob,
    bR = clamp((st.bobR ?? 0) * D, -D * 0.3, D * 0.3) * bob;
  const [qx, qy] = shakeAt(t, D);
  g.save();
  g.translate(qx, qy);
  if (stage) {
    stage.finale(t, W, H, { ...st, bobL: (st.bobL ?? 0) * bob, bobR: (st.bobR ?? 0) * bob });
    stage.blit(g, W, H, st.view);
    if (st.words !== false || t < F.text) words2d(g, t, W, cx, cy, D, st.view ? 1e9 : H);
    g.restore();
    return;
  }
  const away = Math.sign(R.x - L.x) || 1,
    back = { x: L.x - away * D * 0.35, y: L.y + D * 0.08 },
    contact = { x: R.x - away * D * 0.5, y: R.y };

  if (t < F.hit1) {
    // 6 lets go of the hand, winds up, dashes
    const w = outCubic(seg(t, 0, 0.42)),
      h = lerp(s0, D, w);
    digit(g, '7', R.x, R.y, lerp(s0, D * 0.95, w), { rot: 0.08 + (calm ? 0 : Math.sin(t * 60) * 0.03 * w) });
    if (t < F.dash) {
      const p = mix(L, back, w),
        j = calm ? 0 : Math.sin(t * 90) * D * 0.025 * w;
      aura(g, p.x, p.y, h * 1.15, 1, t);
      const r = rng(8);
      g.fillStyle = C.yellow;
      for (let i = 0; i < 26; i++) {
        const a = r() * TAU,
          k = (t * 2.6 + r()) % 1,
          d = D * 1.5 * (1 - k);
        g.beginPath();
        g.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, D * 0.03 * k + 1, 0, TAU);
        g.fill();
      }
      digit(g, '6', p.x + j, p.y, h, {
        rot: -0.08 - w * 0.3 * away,
        sx: 1 + w * 0.12,
        sy: 1 - w * 0.12,
        flash: t > 0.4 ? 0.7 : 0,
      });
    } else {
      const k = seg(t, F.dash, F.hit1),
        at = (q) => mix(back, contact, inCubic(clamp(q)));
      trail(g, '6', (i) => at(k - i * 0.12), D, 5, { rot: 0.25 * away, sx: 1.4, sy: 0.75 });
      const p = at(k);
      digit(g, '6', p.x, p.y, D * 1.05, { rot: 0.3 * away, sx: 1.4, sy: 0.78 });
    }
  } else if (t < F.go1) {
    // hit-stop
    const j = calm ? 0 : Math.sin(t * 160) * D * 0.03;
    star(g, (contact.x + R.x) / 2, R.y, D * 1.5, 0.3, C.white);
    digit(g, '7', R.x + away * D * 0.12 + j, R.y, D * 0.95, { rot: 0.35 * away, sx: 0.7, sy: 1.15, flash: 0.35 });
    digit(g, '6', contact.x, contact.y, D * 1.12, { rot: 0.15 * away, sx: 1.06 });
  } else if (t < F.hit2) {
    const u = t - F.go1,
      k = seg(t, F.go1, F.d1 - 0.05),
      exit = { x: W * 0.9, y: H * 0.1 };
    if (k < 1) {
      // 7 is launched into the sky
      const pos = (q) => {
        const m = mix(R, exit, outCubic(clamp(q)));
        m.y -= Math.sin(clamp(q) * Math.PI) * D * 0.4;
        return m;
      };
      trail(g, '7', (i) => pos(k - i * 0.06), D * 0.95 * (1 - k * 0.8), 4, { rot: u * 16 });
      const p = pos(k);
      digit(g, '7', p.x, p.y, D * 0.95 * (1 - k * 0.85), { rot: u * 18 });
    }
    const tw = seg(t, F.d1 - 0.08, F.d1 + 0.22);
    if (tw > 0 && tw < 1) star(g, exit.x, exit.y, D * 0.5 * Math.sin(tw * Math.PI), tw * 2);
    confetti(g, u, R.x, R.y, D, H, 61, 34, 2);
    const ko = seg(t, F.go1 + 0.04, F.go1 + 0.16);
    if (ko > 0 && t < F.d1)
      lettering(g, 'K.O.!', cx, cy + D * 1.05, D * 0.62, {
        fill: [C.yellow, C.orange],
        halo: C.pink,
        font: FONT,
        rot: -0.08,
        scale: lerp(2.2, 1, outCubic(ko)),
        alpha: ko * (1 - seg(t, F.d1 - 0.1, F.d1)),
      });
    // 2 0 2 slam down, 6 hops into place
    [
      ['2', F.d1],
      ['0', F.d2],
      ['2', F.d3],
    ].forEach(([ch, at], i) => {
      const f = seg(t, at - 0.14, at);
      if (f <= 0) return;
      const s = slot(i),
        q = spring(t - at) * 0.22;
      digit(g, ch, s.x, lerp(-D, s.y, inCubic(f)) + D * q * 0.25, D, {
        sx: 1 + (f === 1 ? q : -0.12),
        sy: 1 - (f === 1 ? q : -0.2),
      });
      dust(g, s.x, s.y + D * 0.52, D, t - at);
    });
    const s = slot(3),
      hop = seg(t, F.d3 - 0.22, F.land),
      q = t >= F.land ? spring(t - F.land) * 0.26 : 0,
      wary = seg(t, F.glint, F.glint + 0.15);
    const p = hop < 1 ? mix(contact, s, hop) : s;
    const lift = Math.sin(hop * Math.PI) * D * 0.7;
    if (hop < 1) aura(g, p.x, p.y - lift, D * 1.1, 0.7, t);
    digit(g, '6', p.x, p.y - lift + q * D * 0.25, D * lerp(1.12, 1, hop), {
      rot: hop < 1 ? hop * TAU * away : -0.12 * wary,
      sx: 1 + q,
      sy: 1 - q - wary * 0.05,
    });
    dust(g, s.x, s.y + D * 0.52, D * 1.3, t - F.land);
    if (wary > 0) lettering(g, '!', s.x + D * 0.1, s.y - D * 0.92, D * 0.5, { fill: C.yellow, scale: outBack(wary), rot: 0.12 });
    if (t > F.glint) {
      const from = { x: W * 0.94, y: H * 0.06 };
      star(g, from.x, from.y, D * 0.6 * Math.sin(seg(t, F.glint, F.comet + 0.05) * Math.PI), t * 5, C.cyan);
      if (t > F.comet) {
        const c = seg(t, F.comet, F.hit2),
          pos = (v) => mix(from, { x: s.x + D * 0.4, y: s.y - D * 0.25 }, inCubic(clamp(v)));
        trail(g, '7', (i) => pos(c - i * 0.07), D * lerp(0.4, 1.1, c), 6, { rot: 0.6, sx: 0.8, sy: 1.35 });
        const m = pos(c);
        digit(g, '7', m.x, m.y, D * lerp(0.4, 1.15, c), { rot: 0.6, sx: 0.85, sy: 1.3 });
      }
    }
  } else {
    const u = t - F.go2,
      froze = t < F.go2,
      s3 = slot(3);
    [0, 1, 2].forEach((i) => {
      const s = slot(i),
        wv = froze ? 0 : spring(u - (2 - i) * 0.05, 20, 5) * 0.16;
      digit(g, '202'[i], s.x, s.y - D * wv + (i < 2 ? bL : bR), D, { rot: froze ? -0.06 : wv * 0.5, sy: 1 + wv });
    });
    if (froze) {
      const j = calm ? 0 : Math.sin(t * 170) * D * 0.035;
      star(g, s3.x + D * 0.1, s3.y - D * 0.1, D * 1.9, 0.5, C.yellow);
      digit(g, '6', s3.x - D * 0.16 + j, s3.y + D * 0.18, D, { rot: -0.4, sx: 1.25, sy: 0.72, flash: 0.4 });
      digit(g, '7', s3.x + D * 0.3, s3.y - D * 0.28, D * 1.15, { rot: 0.4 });
    } else {
      const q = spring(u, 18, 4.5) * 0.35;
      confetti(g, u, s3.x, s3.y, D, H, 67, 70, 4);
      confetti(g, u, cx, cy, D, H, 2027, 60, 3.2);
      digit(g, '7', s3.x, s3.y + bR, D * (1.06 + q), {
        rot: q * 0.5,
        sx: 1 + q * 0.4,
        sy: 1 - q * 0.4,
        flash: 1 - seg(u, 0, 0.18),
      });
      const f = seg(u, 0, 0.62);
      if (f < 1) {
        const e = f * f * 0.6 + f * 0.4;
        digit(
          g,
          '6',
          lerp(s3.x - D * 0.16, W * 0.08, e),
          lerp(s3.y, H * 1.15, e) - Math.sin(f * Math.PI) * D * 0.9,
          D * lerp(1, 3.4, e),
          { rot: -u * 13 },
        );
      } // tumbles past the camera
      const k = seg(t, F.text, F.text + 0.22);
      if (k > 0) {
        lettering(g, 'HAPPY NEW YEAR', cx, cy + D * 1.02, D * 0.34, {
          fill: [C.white, C.yellow],
          halo: C.pink,
          rot: -0.035,
          scale: lerp(1.8, 1, outCubic(k)),
          alpha: k,
          max: W * 0.86,
        });
        lettering(g, 'ultimate countdown', cx - D * 0.2, cy - D * 0.92, D * 0.26, {
          fill: C.cyan,
          font: TAG,
          rot: -0.06,
          depth: 0.05,
          alpha: seg(t, F.text + 0.15, F.text + 0.4),
        });
      }
    }
  }
  g.restore();
}
function dust(g, x, y, D, u) {
  if (u < 0 || u > 0.4) return;
  const k = u / 0.4;
  g.save();
  g.fillStyle = C.white;
  g.globalAlpha *= (1 - k) * 0.8;
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.arc(x + s * D * (0.25 + k * (0.25 + i * 0.13)), y - i * D * 0.03 * k, D * 0.07 * (1 - k) + 1, 0, TAU);
      g.fill();
    }
  g.restore();
}

function words2d(g, t, W, cx, cy, D, H) {
  const ko = seg(t, F.go1 + 0.02, F.go1 + 0.14);
  if (ko > 0 && t < F.d1 - 0.07)
    lettering(g, 'K.O.!', cx, Math.max(D * 0.62, cy - D * 1.35), D * 0.9, {
      fill: [C.yellow, C.orange],
      halo: C.pink,
      rot: -0.08,
      scale: lerp(2.4, 1, outCubic(ko)),
      alpha: ko,
    });
  const k = seg(t, F.text, F.text + 0.22);
  if (k > 0)
    lettering(g, 'HAPPY NEW YEAR', cx, Math.min(H - D * 0.3, cy + D * 1.12), D * 0.38, {
      fill: [C.white, C.yellow],
      halo: C.pink,
      rot: -0.035,
      scale: lerp(1.8, 1, outCubic(k)),
      alpha: k,
      max: W * 0.88,
    });
}
