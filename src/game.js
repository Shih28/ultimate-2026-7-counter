// One round: camera check, wait, 67 seconds, finale.
import { C, lettering, splat, wall } from './art.js';
import { F, calm, finaleBack, finaleFront, handDigits } from './scene.js';
import { SwingCounter } from './swing.js';
import { CameraError, closeCamera, detect, openCamera, preload, rebuild } from './detector.js';
import { Recorder } from './recorder.js';
import { getStage } from './stage3d.js';
import * as audio from './audio.js';
import { ROUND_MS, freezeClock, now } from './clock.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const COLS = [C.pink, C.cyan, C.yellow, C.lime, C.orange];

/**
 * opts: { mode, live, target, playMs }
 * mode 'camera' counts hands, 'tap' counts alternating taps on the 6 and 7, 'watch' only plays the finale.
 * Resolves with the result, or null if the player quits.
 */
export async function playRound(opts) {
  const mode = opts.mode ?? 'camera', video = $('cam'), cv = $('stage'), g = cv.getContext('2d'), stage = getStage();
  let quit = false, asked = 0, W = 0, H = 0, dpr = 1, cap = 2, lock = null, backdrop = null;
  const size = () => {
    dpr = Math.min(cap, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr;
    if (mode !== 'camera') { backdrop = document.createElement('canvas'); backdrop.width = W; backdrop.height = H; wall(backdrop.getContext('2d'), W, H, 7, true); }
  };
  size(); addEventListener('resize', size);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
  const stay = () => { navigator.wakeLock?.request('screen').then((l) => { lock = l; }, () => {}); };
  const wake = () => { if (!document.hidden) { audio.unlock(); stay(); } };
  document.addEventListener('visibilitychange', wake);
  $('quit').hidden = mode === 'watch'; $('quit').textContent = t('quit');
  $('quit').onclick = () => { // one stray tap must not wipe a New Year score
    if (opts.live && performance.now() - asked > 2500) { asked = performance.now(); $('quit').textContent = t('quitSure'); setTimeout(() => { $('quit').textContent = t('quit'); }, 2500); } else quit = true;
  };
  video.hidden = mode !== 'camera';
  const lines = t('loading'); let li = 0, spin = 0, onTap = null, onKey = null;
  try {
    if (mode === 'camera') {
      $('loadingText').textContent = lines[0]; $('loading').hidden = false;
      spin = setInterval(() => { $('loadingText').textContent = lines[++li % lines.length]; }, 900);
      const ready = preload().catch((e) => { console.error(e); throw new CameraError('load'); }); ready.catch(() => {});
      await openCamera(video); await ready;
      clearInterval(spin); $('loading').hidden = true;
    }
    stay(); if (quit) return null;
    freezeClock(true);
    return await loop();
  } finally {
    clearInterval(spin); freezeClock(false); $('loading').hidden = true; removeEventListener('resize', size); document.removeEventListener('visibilitychange', wake);
    if (onTap) { cv.removeEventListener('pointerdown', onTap); removeEventListener('keydown', onKey); }
    audio.stopBeat(); closeCamera(video); lock?.release().catch(() => {}); if (stage) stage.quality = 1;
  }

  function loop() {
    return new Promise((resolve) => {
      const counter = new SwingCounter(), splats = [], times = [], total = opts.playMs, warmLines = t('warmLines'), beats = t('beats');
      let rec = null, phase = 'calib', zero = opts.target ?? 0, hold = 0, lostAt = 0, last = performance.now(), info = null, frameAt = last, reopenAt = 0, broken = false;
      let L = null, R = null, swapAt = -1e9, comboStart = 0, lastSwap = -1e9, energy = 0, finaleSt = null, lastSec = 999, eggAt = -1e9, late = 0, slow = 0, skip = 0;
      let line = '', lineAt = -1e9, lineSize = 0.085, hypeI = Math.floor(Math.random() * 10), side = 0, warmCount = 0, fast = false;
      const spin = [0, 0], spinV = [0, 0], tapY = [0, 0];
      const say = (text, s = 0.085) => { line = text; lineAt = performance.now(); lineSize = s; };
      const toScreen = (p) => { const a = video.videoWidth / video.videoHeight, k = Math.max(W / a, H), w = k * a; return { x: p.x * w - (w - W) / 2, y: p.y * k - (k - H) / 2 }; };

      if (mode === 'watch') { phase = 'finale'; finaleSt = { L: { x: W * 0.3, y: H * 0.6 }, R: { x: W * 0.7, y: H * 0.6 }, size: Math.min(W, H) * 0.34 }; audio.playFinale(); zero = now(); }
      if (mode === 'tap') {
        phase = 'three'; if (!opts.live) zero = now() + 3000 + total;
        const hit = (s) => { if (s === side) return; side = s; const ts = performance.now(); tapY[s > 0 ? 1 : 0] = 1; tapY[s > 0 ? 0 : 1] = 0; if (phase === 'play') { counter.count++; counter.times.push(ts); onSwap(ts, now(), s < 0); } else audio.play('swap', s < 0, 0); };
        onTap = (e) => { audio.unlock(); hit(e.clientX < W / 2 ? -1 : 1); };
        onKey = (e) => { if (e.repeat) return; if (e.key === 'ArrowLeft' || e.key === 'f' || e.key === '6') hit(-1); if (e.key === 'ArrowRight' || e.key === 'j' || e.key === '7') hit(1); };
        cv.addEventListener('pointerdown', onTap); addEventListener('keydown', onKey);
      } else { onTap = () => audio.unlock(); onKey = () => {}; cv.addEventListener('pointerdown', onTap); }

      const start = () => {
        phase = 'play'; counter.count = 0; counter.times = []; comboStart = 0; lastSwap = swapAt = -1e9; lastSec = 999; // the swing in progress carries over
        if (stage) stage.quality = slow > 40 ? 0.7 : 1;
        rec = new Recorder(video, total); audio.play('chord', 0.5); audio.startBeat(() => (fast || zero - now() < 10000 ? 1 : energy * 0.95));
      };
      const done = () => { phase = 'done'; resolve({ count: counter.count, times, frames: rec?.frames ?? [], seconds: total / 1000, live: !!opts.live, mode }); };
      let draws = 0;
      const step = (ts) => {
        if (quit) return resolve(null);
        try { frame(ts); draws = 0; } catch (e) { // never lose a score to a drawing error
          console.error(e); if (++draws > 30) { if (counter.count) return done(); return resolve(null); }
        }
        if (phase !== 'done') requestAnimationFrame(step);
      };

      function track(ts, clock) {
        if (mode !== 'camera' || broken) return;
        let seen = null;
        try { seen = detect(video, ts); } catch (e) { console.warn('tracking restarted', e); broken = true; info = null; rebuild().then(() => { broken = false; }, () => {}); return; }
        if (seen) {
          info = seen; frameAt = ts;
          if (seen.ok) {
            const a = toScreen(seen.L), b = toScreen(seen.R), k = 0.7;
            L = L ? { x: L.x + (a.x - L.x) * k, y: L.y + (a.y - L.y) * k } : a; R = R ? { x: R.x + (b.x - R.x) * k, y: R.y + (b.y - R.y) * k } : b; lostAt = 0;
            if (phase !== 'finale' && counter.push(seen.l, seen.r, ts)) onSwap(ts, clock, seen.l > seen.r);
          } else { lostAt ||= ts; if (ts - lostAt > 400) counter.reset(); }
        } else if (ts - frameAt > 700) { // the picture froze: a call came in, a cable came out
          info = null; lostAt ||= ts;
          if (ts - frameAt > 2000 && ts - reopenAt > 4000) { reopenAt = ts; closeCamera(video); openCamera(video).catch(() => {}); }
        }
      }

      function frame(ts) {
        const clock = now(), left = zero - clock, early = opts.live && phase === 'warm' && left - total > 90000;
        if (early && ts - skip < 30) return; skip = ts; // long wait: keep the phone cool
        const dt = Math.min(0.1, (ts - last) / 1000); slow += ((ts - last) - slow) * 0.03; last = ts;
        if (slow > 42 && cap > 1 && phase === 'play') { cap = 1; size(); if (stage) stage.quality = 0.7; }
        const unit = Math.min(W, H), tall = H >= W, digitH = Math.min(270, Math.max(130, unit * 0.36));
        if (!early || ts - frameAt > 170) track(ts, clock);
        const lost = mode === 'camera' && lostAt && ts - lostAt > 700;
        if (mode === 'tap') { const y = H * 0.6, up = unit * 0.16; L = { x: W * 0.28, y: (L?.y ?? y) + (y - tapY[0] * up - (L?.y ?? y)) * Math.min(1, dt * 22) }; R = { x: W * 0.72, y: (R?.y ?? y) + (y - tapY[1] * up - (R?.y ?? y)) * Math.min(1, dt * 22) }; }
        const keep = (p) => ({ x: Math.min(W - digitH * 0.45, Math.max(digitH * 0.45, p.x)), y: Math.min(H, Math.max(digitH * 1.2, p.y)) });
        const pL = keep(L ?? { x: W * 0.3, y: H * 0.62 }), pR = keep(R ?? { x: W * 0.7, y: H * 0.62 }), clockT = ts / 1000;
        for (const i of [0, 1]) if (spinV[i] > 0) { spinV[i] = Math.max(0, spinV[i] - dt / 0.38); spin[i] = calm ? 0 : ((i ? -1 : 1) * 6.283 * (1 - spinV[i]) ** 0.6) % 6.283; } else spin[i] = 0;
        const pose = { W, H, spin, t: clockT, pulse: Math.max(0, 1 - (ts - swapAt) / 160) };
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
        if (backdrop) g.drawImage(backdrop, 0, 0, W, H); else if (phase !== 'finale') { g.fillStyle = 'rgba(30,14,84,.34)'; g.fillRect(0, 0, W, H); }

        if (phase === 'calib') {
          hold = info?.ok ? Math.min(1, hold + dt / 0.9) : Math.max(0, hold - dt * 2);
          if (!L || lost) guides(ts); else handDigits(g, pL, pR, digitH, { ...pose, energy: 0 });
          headline(hold > 0 ? t('calibOk') : t('calib'), t('calibSub'), hold > 0 ? C.lime : C.white);
          if (hold > 0) { const w = Math.min(W * 0.6, 380), y = H * 0.92; g.lineCap = 'round'; for (const [lw, col, k] of [[26, C.ink, 1], [14, C.lime, hold]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(W / 2 - w / 2, y); g.lineTo(W / 2 - w / 2 + w * k, y); g.stroke(); } }
          if (hold >= 1) { if (opts.live) phase = 'warm'; else { phase = 'three'; zero = clock + 3000 + total; } audio.play('spray'); }
          if (opts.live && left <= total) start();
        } else if (phase === 'warm') {
          handDigits(g, pL, pR, digitH, { ...pose, energy: 0 }); arrows(pL, pR, digitH, ts);
          const s = Math.ceil((left - total) / 1000), joke = warmLines[Math.floor(clockT / 7) % warmLines.length];
          headline(lost ? t('lost') : t('warm'), lost ? t('lostSub') : joke, lost ? C.pink : C.lime);
          lettering(g, t('warmSub'), W / 2, H * 0.94, unit * 0.045, { max: W * 0.9, depth: 0.05 });
          lettering(g, s > 99 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s), W / 2, H * 0.85, unit * 0.17, { fill: C.yellow });
          if (warmCount) lettering(g, String(warmCount), W - unit * 0.14, unit * 0.13, unit * 0.12, { fill: C.cyan });
          if (s <= 3 && s !== lastSec) { lastSec = s; audio.play('tick', s === 0); }
          if (left <= total) start();
        } else if (phase === 'three') {
          handDigits(g, pL, pR, digitH, { ...pose, energy: 0 }); arrows(pL, pR, digitH, ts);
          const r = left - total, s = Math.ceil(r / 1000);
          lettering(g, t(mode === 'tap' ? 'tapMove' : 'move'), W / 2, H * 0.88, unit * 0.1, { fill: C.lime, max: W * 0.9 });
          if (s !== lastSec && s <= 3) { lastSec = s; audio.play('tick', s <= 0); }
          if (s > 0) big(s > 99 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : s, 1 - ((r / 1000) % 1), C.yellow, H * 0.2, unit * 0.32);
          if (r <= 0) start();
        }
        if (phase === 'play') {
          const p = Math.min(1, 1 - left / total), goal = Math.min(1, p * 0.55 + (counter.count / total) * 1000 * 0.3); energy += (goal - energy) * Math.min(1, dt * 3);
          for (let i = splats.length - 1; i >= 0; i--) { const s = splats[i], k = (ts - s.t) / 1300; if (k > 1) { splats.splice(i, 1); continue; } if (k < 0) continue; splat(g, s.x, s.y + k * k * 40, s.s * (1 - (1 - Math.min(1, k * 9)) ** 3), s.c, s.k, s.r, 1 - Math.max(0, k - 0.6) / 0.4); }
          const s = Math.ceil(left / 1000), hurry = left < 10000, beat = 1 - ((left / 1000) % 1);
          if (s !== lastSec) { // the round has its own story, whatever the score
            lastSec = s;
            if (total > 60000 && beats[s]) { say(beats[s], 0.1); audio.play(s === 20 ? 'chord' : 'spray', 0.4); }
            fast = total > 60000 && s <= 40 && s > 35;
            if (s === 10) { say(t('timeUp'), 0.13); if (total > 10000) audio.play('hit', 0.7); }
            if (hurry && s > 0) audio.play('tick', s <= 3);
          }
          if (hurry) { const k = calm ? 0.4 : 0.3 + 0.3 * beat, gr = g.createRadialGradient(W / 2, H / 2, unit * 0.35, W / 2, H / 2, Math.hypot(W, H) / 2); gr.addColorStop(0, 'transparent'); gr.addColorStop(1, C.pink); g.globalAlpha = k; g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
          handDigits(g, pL, pR, digitH, { ...pose, energy });
          lettering(g, String(Math.max(0, s)), W - unit * (hurry ? 0.15 : 0.12), unit * (hurry ? 0.16 : 0.12), unit * (hurry ? 0.2 : 0.1), { fill: hurry ? C.yellow : C.white, scale: hurry ? 1 + 0.35 * Math.max(0, 1 - beat * 5) : 1 });
          const pop = Math.max(0, 1 - (ts - swapAt) / 180), combo = ts - lastSwap < 900 ? counter.count - comboStart : 0, cx = tall ? W / 2 : W * 0.86, cy = tall ? H * 0.905 : H * 0.84;
          lettering(g, String(counter.count), cx, cy, unit * 0.21, { fill: [C.yellow, C.orange], halo: C.pink, scale: 1 + pop * 0.22, rot: pop * (counter.count % 2 ? 0.07 : -0.07) });
          const idle = ts - Math.max(lastSwap, 0) > 3000;
          if (lost) headline(t('lost'), t('lostSub'), C.pink);
          else if (counter.count < 3 || idle) { arrows(pL, pR, digitH, ts); if (ts - lineAt > 1500) headline(t(mode === 'tap' ? 'tapMove' : counter.pending && idle ? 'both' : 'move'), '', C.lime); }
          else if (combo >= 5) lettering(g, t('combo', { n: combo }), cx, cy - unit * 0.18, unit * 0.055, { fill: C.lime, depth: 0.05 });
          const lk = (ts - lineAt) / 1500; if (lk < 1 && !lost) lettering(g, line, W / 2, H * 0.22, unit * lineSize, { fill: C.cyan, rot: -0.04, scale: lk < 0.1 ? 1 + (0.1 - lk) * 9 : 1, alpha: 1 - Math.max(0, lk - 0.8) / 0.2, max: W * 0.88 });
          const ek = (ts - eggAt) / 1900; if (ek < 1) egg(ek, unit);
          keepFrame(-left, digitH, energy);
          if (left <= 0) { phase = 'finale'; audio.stopBeat(); audio.unlock(); $('quit').hidden = true; late = -left > 400 ? -left : 0; audio.playFinale(); finaleSt = { L: { ...pL }, R: { ...pR }, size: digitH * 1.14 }; }
        }
        if (phase === 'finale') {
          const z = Math.max(0, (-left - late) / 1000); // coming back late still shows the whole thing
          if (L && (info?.ok || mode === 'tap')) { const mid = (L.y + R.y) / 2; finaleSt.bobL = ((L.y - mid) / unit) * 1.6; finaleSt.bobR = ((R.y - mid) / unit) * 1.6; }
          if (backdrop === null) { const k = 1 - Math.min(1, Math.max(0, (z - F.go2) / 0.8)); if (k > 0) { g.fillStyle = `rgba(30,14,84,${0.34 * k})`; g.fillRect(0, 0, W, H); } video.classList.toggle('full', z > F.go2); }
          finaleBack(g, z, W, H, finaleSt); finaleFront(g, z, W, H, finaleSt);
          if (z < 7.4) keepFrame(z * 1000, digitH, 1);
          if (z > F.end) { video.classList.remove('full'); if (mode === 'watch') { phase = 'done'; resolve({ watched: true }); } else done(); }
        }
        function keepFrame(at, h, e) {
          if (!rec) return; const base = { count: counter.count, energy: e, spin: spin.slice() };
          if (mode === 'tap') { const q = Math.min(W, H * 0.8), rel = (p2) => ({ x: (p2.x - (W - q) / 2) / q, y: p2.y / H }); rec.tick(at, { ...base, flat: true, L: rel(pL), R: rel(pR), size: h / H }); }
          else rec.tick(at, { ...base, L: info?.ok && info.L, R: info?.ok && info.R, body: info?.body, size: h / Math.max(W / (video.videoWidth / video.videoHeight), H) });
        }
      }
      function onSwap(ts, clock, up) {
        if (ts - lastSwap > 900) comboStart = counter.count - 1;
        lastSwap = swapAt = ts; const combo = Math.max(0, counter.count - comboStart), n = counter.count;
        audio.play('swap', up, phase === 'play' ? combo : 0); if (n % 4 === 0) spinV[up ? 0 : 1] = 1;
        if (phase !== 'play') { warmCount++; return; }
        times.push(Math.round(ROUND_MS - (zero - clock)));
        const at = (up ? L : R) ?? { x: W / 2, y: H / 2 }, big10 = n % 10 === 0;
        splats.push({ x: at.x, y: at.y, s: big10 ? 420 : 130, c: COLS[n % 5], k: n, r: ts, t: ts });
        if (n === 67) { eggAt = ts; audio.play('egg'); for (let i = 0; i < 9; i++) splats.push({ x: Math.random() * W, y: Math.random() * H, s: 360, c: C.yellow, k: i, r: i, t: ts + i * 40 }); }
        else if (n === 60 || n === 64) { say(t('near', { n: 67 - n })); audio.play('spray'); }
        else if (big10) { audio.play('spray'); if (ts - lineAt > 1600) { const h = t('hype'); say(h[hypeI++ % h.length]); } }
      }
      function headline(a, b, col) { const u = Math.min(W, H); lettering(g, a, W / 2, H * 0.17, u * 0.1, { fill: col, max: W * 0.9 }); if (b) lettering(g, b, W / 2, H * 0.17 + u * 0.095, u * 0.05, { fill: C.white, max: W * 0.9, depth: 0.05 }); }
      function big(text, k, col, y, s) { lettering(g, String(text), W / 2, y, s, { fill: col, halo: C.pink, scale: 1 + 0.6 * Math.max(0, 1 - k * 6), max: W * 0.8 }); }
      function egg(k, u) { const s = k < 0.12 ? 3 - k * 16 : 1 + Math.sin(k * 40) * 0.03, a = 1 - Math.max(0, k - 0.8) / 0.2; lettering(g, t('egg'), W / 2, H * 0.42, u * 0.36, { fill: [C.white, C.yellow, C.orange], halo: C.pink, scale: s, alpha: a, rot: -0.06 }); lettering(g, t('eggSub'), W / 2, H * 0.42 + u * 0.25, u * 0.08, { fill: C.white, alpha: a }); }
      function arrows(a, b, h, ts) { // up and down, swapping places
        const flip = Math.floor(ts / 420) % 2 ? 1 : -1, q = calm ? 0.5 : (ts % 420) / 420;
        for (const [p, d, col] of [[a, flip, C.orange], [b, -flip, C.cyan]]) { const y = p.y - h * 0.55 - d * h * (0.72 + q * 0.18), s = h * 0.17; g.save(); g.translate(p.x, y); g.scale(1, d); g.globalAlpha = 1 - q * 0.6; g.beginPath(); g.moveTo(0, -s); g.lineTo(s, s * 0.3); g.lineTo(-s, s * 0.3); g.closePath(); g.lineJoin = 'round'; g.lineWidth = s * 0.7; g.strokeStyle = C.ink; g.stroke(); g.lineWidth = s * 0.25; g.strokeStyle = g.fillStyle = col; g.stroke(); g.fill(); g.restore(); }
      }
      function guides(ts) { const u = Math.min(W, H), b = calm ? 0 : Math.sin(ts / 170) * u * 0.05; for (const [s, dy] of [[-1, b], [1, -b]]) { const col = s < 0 ? C.orange : C.cyan; g.save(); g.translate(W / 2 + s * u * 0.27, H * 0.62 + dy); g.setLineDash([14, 14]); g.lineDashOffset = -ts / 30; g.lineWidth = 7; g.strokeStyle = col; g.beginPath(); g.arc(0, 0, u * 0.13, 0, 7); g.stroke(); g.setLineDash([]); lettering(g, s < 0 ? '6' : '7', 0, 0, u * 0.13, { fill: col }); g.restore(); } }
      requestAnimationFrame(step);
    });
  }
}
