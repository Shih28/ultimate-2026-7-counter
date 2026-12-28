// One round: camera check, wait, 67 seconds, finale.
import { C, lettering, splat } from './art.js';
import { F, calm, finaleBack, finaleFront, handDigits } from './scene.js';
import { SwingCounter } from './swing.js';
import { CameraError, closeCamera, detect, openCamera, preload } from './detector.js';
import { Recorder } from './recorder.js';
import * as audio from './audio.js';
import { ROUND_MS, now } from './clock.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const COLS = [C.pink, C.cyan, C.yellow, C.lime, C.orange];

/** opts: { live, target, playMs, onStart }. Resolves with the result, or null if the player quits. */
export async function playRound(opts) {
  const video = $('cam'), cv = $('stage'), g = cv.getContext('2d');
  let quit = false, W = 0, H = 0, dpr = 1, lock = null;
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; };
  size(); addEventListener('resize', size);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
  const onQuit = () => { quit = true; }; $('quit').onclick = onQuit; $('quit').hidden = false;
  const lines = t('loading'); let li = 0; $('loadingText').textContent = lines[0]; $('loading').hidden = false;
  const spin = setInterval(() => { $('loadingText').textContent = lines[++li % lines.length]; }, 900);
  try {
    const ready = preload().catch((e) => { console.error(e); throw new CameraError('load'); }); ready.catch(() => {});
    await openCamera(video); await ready;
    navigator.wakeLock?.request('screen').then((l) => { lock = l; }, () => {});
    clearInterval(spin); $('loading').hidden = true;
    if (quit) return null;
    return await loop();
  } finally {
    clearInterval(spin); $('loading').hidden = true; removeEventListener('resize', size); audio.stopBeat(); closeCamera(video); lock?.release().catch(() => {});
  }

  function loop() {
    return new Promise((resolve, reject) => {
      const counter = new SwingCounter(); let rec = null;
      let phase = 'calib', zero = opts.live ? opts.target : 0, hold = 0, lostAt = 0, last = performance.now(), info = null;
      let spin = [0, 0], spinV = [0, 0]; let L = null, R = null, swapAt = -1e9, comboStart = 0, lastSwap = -1e9, energy = 0, finaleSt = null, lastSec = 99, bobMid = null, eggAt = -1e9, hypeAt = -1e9, hype = '', hypeI = Math.floor(Math.random() * 10);
      const splats = [], times = []; const total = opts.playMs;
      const toScreen = (p) => { const a = video.videoWidth / video.videoHeight, k = Math.max(W / a, H), w = k * a, h = k; return { x: p.x * w - (w - W) / 2, y: p.y * h - (h - H) / 2 }; };
      const start = () => { phase = 'play'; counter.reset(); counter.count = 0; counter.times = []; rec = new Recorder(video, total); audio.play('chord', 0.5); audio.startBeat(() => Math.min(1, zero - now() < 10000 ? 1 : energy * 0.95)); opts.onStart?.(); };

      const step = (ts) => {
        if (quit) return resolve(null);
        try { frame(ts); } catch (e) { return reject(e); }
        if (phase !== 'done') requestAnimationFrame(step);
      };
      function frame(ts) {
        const dt = Math.min(0.1, (ts - last) / 1000), clock = now(), left = zero - clock; last = ts;
        const unit = Math.min(W, H), digitH = Math.min(230, Math.max(110, unit * 0.3));
        // --- tracking
        const seen = detect(video, ts);
        if (seen) {
          info = seen;
          if (seen.ok) {
            const a = toScreen(seen.L), b = toScreen(seen.R), k = 0.7;
            L = L ? { x: L.x + (a.x - L.x) * k, y: L.y + (a.y - L.y) * k } : a; R = R ? { x: R.x + (b.x - R.x) * k, y: R.y + (b.y - R.y) * k } : b; lostAt = 0;
            if (phase === 'play' || phase === 'warm') if (counter.push(seen.l, seen.r, ts)) onSwap(ts, clock, seen);
          } else { lostAt ||= ts; if (ts - lostAt > 400) counter.reset(); }
        }
        const lost = lostAt && ts - lostAt > 700;
        const keep = (p) => ({ x: Math.min(W - digitH * 0.45, Math.max(digitH * 0.45, p.x)), y: Math.min(H, Math.max(digitH * 1.2, p.y)) });
        const pL = keep(L ?? { x: W * 0.3, y: H * 0.62 }), pR = keep(R ?? { x: W * 0.7, y: H * 0.62 });
        for (const i of [0, 1]) if (spinV[i] > 0) { spinV[i] = Math.max(0, spinV[i] - dt / 0.38); spin[i] = calm ? 0 : (i ? -1 : 1) * 6.283 * (1 - spinV[i]) ** 0.6 % 6.283; } else spin[i] = 0;
        const pose = { W, H, spin, t: ts / 1000, pulse: Math.max(0, 1 - (ts - swapAt) / 160) };
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);

        if (phase === 'calib' || phase === 'warm' || phase === 'three') {
          g.fillStyle = 'rgba(11,9,18,.34)'; g.fillRect(0, 0, W, H);
          if (L) handDigits(g, pL, pR, digitH, { ...pose, energy: 0 });
        }
        if (phase === 'calib') {
          hold = info?.ok ? Math.min(1, hold + dt / 0.9) : Math.max(0, hold - dt * 2);
          if (!L || lost) guides(ts);
          headline(hold > 0 ? t('calibOk') : t('calib'), t('calibSub'), hold > 0 ? C.lime : C.white);
          if (hold > 0) { const w = Math.min(W * 0.6, 380), y = H * 0.9; g.lineCap = 'round'; for (const [lw, col, k] of [[26, C.ink, 1], [14, C.lime, hold]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(W / 2 - w / 2, y); g.lineTo(W / 2 - w / 2 + w * k, y); g.stroke(); } }
          if (hold >= 1) { if (opts.live) phase = 'warm'; else { phase = 'three'; zero = clock + 3000 + total; } audio.play('spray'); }
          if (opts.live && left <= total) start();
        } else if (phase === 'warm') {
          headline(t('warm'), t('warmSub'), C.lime);
          const s = Math.ceil((left - total) / 1000); big(s > 99 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : s, 0, C.yellow, H * 0.86, unit * 0.2);
          if (s <= 3 && s !== lastSec) { lastSec = s; audio.play('tick', s === 0); }
          if (left <= total) start();
        } else if (phase === 'three') {
          const r = left - total, s = Math.ceil(r / 1000);
          if (s !== lastSec) { lastSec = s; audio.play('tick', s <= 0); }
          if (s > 0) big(s, 1 - ((r / 1000) % 1), C.yellow, H * 0.42, unit * 0.5);
          if (r <= 0) start();
        }
        if (phase === 'play') {
          const p = Math.min(1, 1 - left / total), goal = Math.min(1, p * 0.55 + (counter.count / total) * 1000 * 0.3); energy += (goal - energy) * Math.min(1, dt * 3);
          for (let i = splats.length - 1; i >= 0; i--) { const s = splats[i], k = (ts - s.t) / 1300; if (k > 1) { splats.splice(i, 1); continue; } splat(g, s.x, s.y + k * k * 40, s.s * (1 - (1 - Math.min(1, k * 9)) ** 3), s.c, s.k, s.r, 1 - Math.max(0, k - 0.6) / 0.4); }
          const s = Math.ceil(left / 1000), hurry = left < 10000;
          if (hurry) { const k = calm ? 0.4 : 0.35 + 0.3 * (1 - ((left / 1000) % 1)); const gr = g.createRadialGradient(W / 2, H / 2, unit * 0.35, W / 2, H / 2, Math.hypot(W, H) / 2); gr.addColorStop(0, 'transparent'); gr.addColorStop(1, C.pink); g.globalAlpha = k; g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
          handDigits(g, pL, pR, digitH, { ...pose, energy });
          if (hurry) { if (s !== lastSec) { lastSec = s; audio.play('tick', s <= 3); } big(s, 1 - ((left / 1000) % 1), C.white, H * 0.12, unit * 0.24); }
          else { lettering(g, String(s), W / 2, H * 0.11, unit * 0.13, { fill: C.white }); lastSec = s; }
          const pop = Math.max(0, 1 - (ts - swapAt) / 180), combo = ts - lastSwap < 900 ? counter.count - comboStart : 0;
          lettering(g, String(counter.count), W / 2, H * 0.84, unit * 0.27, { fill: [C.yellow, C.orange], halo: C.pink, scale: 1 + pop * 0.2, rot: pop * (counter.count % 2 ? 0.07 : -0.07) });
          if (combo >= 5) lettering(g, t('combo', { n: combo }), W / 2, H * 0.955, unit * 0.055, { fill: C.lime, depth: 0.05 });
          const hk = (ts - hypeAt) / 1500; if (hk < 1 && !hurry) lettering(g, hype, W / 2, H * 0.24, unit * 0.085, { fill: C.cyan, rot: -0.04, scale: hk < 0.1 ? 1 + (0.1 - hk) * 9 : 1, alpha: 1 - Math.max(0, hk - 0.8) / 0.2, max: W * 0.88 });
          const ek = (ts - eggAt) / 1900; if (ek < 1) egg(ek, unit);
          if (left > total - 700) big(t('go'), 1 - (left - total + 700) / 700, C.lime, H * 0.42, unit * 0.36);
          if (lost) headline(t('lost'), t('lostSub'), C.pink);
          rec.tick(-left, { L: info?.ok && info.L, R: info?.ok && info.R, body: info?.body, size: sizeInVideo(digitH), count: counter.count, energy, spin: spin.slice() });
          if (left <= 0) { phase = 'finale'; audio.stopBeat(); audio.playFinale(); $('quit').hidden = true; finaleSt = { L: { ...pL }, R: { ...pR }, size: digitH * 1.14 }; opts.onZero?.(); }
        }
        if (phase === 'finale') {
          const z = -left / 1000; if (info?.ok && L) { const mid = (L.y + R.y) / 2; bobMid = mid; finaleSt.bobL = ((L.y - bobMid) / unit) * 1.6; finaleSt.bobR = ((R.y - bobMid) / unit) * 1.6; }
          finaleBack(g, z, W, H, finaleSt); finaleFront(g, z, W, H, finaleSt);
          if (z < 7.4) rec.tick(-left, { L: info?.ok && info.L, R: info?.ok && info.R, body: info?.body, size: sizeInVideo(digitH), count: counter.count, energy: 1 });
          if (z > F.end) { phase = 'done'; resolve({ count: counter.count, times: times.slice(), frames: rec.frames, seconds: total / 1000, live: !!opts.live }); }
        }
      }
      const sizeInVideo = (px) => { const a = video.videoWidth / video.videoHeight; return px / Math.max(W / a, H); };
      function onSwap(ts, clock, seen) {
        if (ts - lastSwap > 900) comboStart = counter.count - 1;
        lastSwap = swapAt = ts; const combo = counter.count - comboStart, up = seen.l > seen.r; if (counter.count % 4 === 0) spinV[up ? 0 : 1] = 1;
        audio.play('swap', up, combo);
        if (phase !== 'play') return;
        times.push(Math.round(ROUND_MS - (zero - clock)));
        const at = up ? L : R, big10 = counter.count % 10 === 0;
        splats.push({ x: at.x, y: at.y, s: big10 ? 420 : 130, c: COLS[counter.count % 5], k: counter.count, r: ts, t: ts });
        if (counter.count === 67) { eggAt = ts; audio.play('egg'); for (let i = 0; i < 9; i++) splats.push({ x: Math.random() * W, y: Math.random() * H, s: 360, c: C.yellow, k: i, r: i, t: ts + i * 40 }); }
        else if (big10) { audio.play('spray'); const h = t('hype'); hype = h[hypeI++ % h.length]; hypeAt = ts; }
      }
      function headline(a, b, col) { const u = Math.min(W, H); lettering(g, a, W / 2, H * 0.17, u * 0.1, { fill: col, max: W * 0.9 }); lettering(g, b, W / 2, H * 0.17 + u * 0.095, u * 0.05, { fill: C.white, max: W * 0.9, depth: 0.05 }); }
      function big(text, k, col, y, s) { lettering(g, String(text), W / 2, y, s, { fill: col, halo: C.pink, scale: 1 + 0.6 * Math.max(0, 1 - k * 6), max: W * 0.8 }); }
      function egg(k, u) { const s = k < 0.12 ? 3 - k * 16 : 1 + Math.sin(k * 40) * 0.03, a = 1 - Math.max(0, k - 0.8) / 0.2; lettering(g, t('egg'), W / 2, H * 0.42, u * 0.36, { fill: [C.white, C.yellow, C.orange], halo: C.pink, scale: s, alpha: a, rot: -0.06 }); lettering(g, t('eggSub'), W / 2, H * 0.42 + u * 0.25, u * 0.08, { fill: C.white, alpha: a }); }
      function guides(ts) { const u = Math.min(W, H), b = calm ? 0 : Math.sin(ts / 170) * u * 0.05; for (const [s, dy] of [[-1, b], [1, -b]]) { g.save(); g.translate(W / 2 + s * u * 0.27, H * 0.62 + dy); g.setLineDash([14, 14]); g.lineDashOffset = -ts / 30; g.lineWidth = 7; g.strokeStyle = s < 0 ? C.orange : C.cyan; g.beginPath(); g.arc(0, 0, u * 0.13, 0, 7); g.stroke(); g.setLineDash([]); lettering(g, s < 0 ? '6' : '7', 0, 0, u * 0.13, { fill: s < 0 ? C.orange : C.cyan }); g.restore(); } }
      requestAnimationFrame(step);
    });
  }
}
