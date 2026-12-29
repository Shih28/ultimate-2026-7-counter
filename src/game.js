// One round: camera check, name, wait, 67 seconds, finale. Practice is camera check, 3-2-1, round, bell.
import { C, COLS, lettering, splat, wall } from './art.js';
import { F, calm, finaleBack, finaleFront, handDigits } from './scene.js';
import { SwingCounter } from './swing.js';
import { CameraError, askCamera, closeCamera, detect, openCamera, preload, rebuild, unplugged } from './detector.js';
import { Recorder } from './recorder.js';
import { getStage } from './stage3d.js';
import * as audio from './audio.js';
import { PULL_MS, ROUND_MS, freezeClock, now } from './clock.js';
import { t } from './i18n.js';
import { $ } from './state.js';

const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s > 59 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s);
};

/**
 * opts: { mode, live, target, playMs, camera, resume, name, onName, onSwap, onZero, nextLive }
 * camera: a promise from askCamera(), asked for inside the tap. resume: { count, times } of a live round that was cut off.
 * onName(raw) returns an error text or ''. nextLive: midnight that a practice round must make way for.
 * mode 'camera' counts hands, 'tap' counts alternating taps on the 6 and 7, 'watch' only plays the finale.
 * Resolves with the result, null if the player quits, or { pulled: true } when practice makes way for the live round.
 */
export async function playRound(opts) {
  const mode = opts.mode ?? 'camera',
    video = $('cam'),
    cv = $('stage'),
    g = cv.getContext('2d'),
    stage = getStage();
  let quit = false,
    over = false,
    asked = 0,
    pulled = false,
    bail = () => {},
    W = 0,
    H = 0,
    dpr = 1,
    cap = 2,
    lock = null,
    backdrop = null;
  const size = () => {
    W = $('game').clientWidth;
    H = $('game').clientHeight;
    dpr = Math.min(cap, devicePixelRatio || 1, Math.max(1, Math.sqrt(2.4e6 / (W * H)))); // big Retina screens: smooth beats sharp
    cv.width = W * dpr;
    cv.height = H * dpr;
    if (mode !== 'camera') {
      backdrop = document.createElement('canvas');
      backdrop.width = W;
      backdrop.height = H;
      wall(backdrop.getContext('2d'), W, H, 7, true);
    }
  };
  size();
  addEventListener('resize', size);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  const stay = () => {
    navigator.wakeLock?.request('screen').then(
      (l) => {
        lock = l;
      },
      () => {},
    );
  };
  const wake = () => {
    if (!document.hidden) {
      audio.unlock();
      stay();
    }
  };
  document.addEventListener('visibilitychange', wake);
  $('quit').hidden = mode === 'watch';
  $('quit').textContent = t('quit');
  $('quit').onclick = () => {
    // one stray tap must not wipe a New Year score
    if (opts.live && performance.now() - asked > 2500) {
      asked = performance.now();
      $('quit').textContent = t('quitSure');
      setTimeout(() => {
        $('quit').textContent = t('quit');
      }, 2500);
    } else {
      quit = true;
      bail();
    }
  };
  video.hidden = mode !== 'camera';
  const lines = t('loading');
  let li = 0,
    spin = 0,
    onTap = null,
    onKey = null;
  try {
    if (mode === 'camera') {
      $('loadingText').textContent = lines[0];
      $('loading').hidden = false;
      spin = setInterval(() => {
        $('loadingText').textContent = lines[++li % lines.length];
      }, 900);
      const ready = preload().catch((e) => {
        console.error(e);
        throw new CameraError('load');
      });
      ready.catch(() => {});
      const given = opts.camera ?? askCamera(),
        stop = new Promise((r) => {
          bail = r;
        }),
        late = [];
      late.push(setTimeout(() => bail('slow'), 45000));
      if (opts.target)
        late.push(
          setTimeout(
            () => {
              quit = true;
              bail();
            },
            Math.max(0, opts.target - now() - 1700),
          ),
        ); // never sit on "loading" through midnight
      try {
        if ((await Promise.race([openCamera(video, given).then(() => ready), stop])) === 'slow') throw new CameraError('load');
      } finally {
        late.forEach(clearTimeout);
      }
      if (quit) {
        given.then(
          (s) => s.getTracks().forEach((x) => x.stop()),
          () => {},
        );
        return null;
      }
      await settle();
      if (quit) return null;
      clearInterval(spin);
      $('loading').hidden = true;
      video.classList.add('on');
    }
    stay();
    if (quit) return null;
    freezeClock(true);
    return await loop();
  } finally {
    over = true;
    clearInterval(spin);
    freezeClock(false);
    $('loading').hidden = true;
    for (const id of ['steps', 'nameCard', 'pullCard']) $(id).hidden = true;
    $('game').classList.remove('steps-on');
    removeEventListener('resize', size);
    document.removeEventListener('visibilitychange', wake);
    if (onTap) {
      cv.removeEventListener('pointerdown', onTap);
      removeEventListener('keydown', onKey);
    }
    audio.stopBeat();
    video.classList.remove('on');
    closeCamera(video);
    lock?.release().catch(() => {});
    if (stage) stage.quality = 1;
  }

  /** Phones first send a sideways picture, then turn it, and the first look for hands stalls the page. Let all of that pass behind the loading text. */
  async function settle() {
    const until = performance.now() + 2500;
    let shape = '',
      same = 0,
      looks = 0;
    stage?.warm();
    while (!quit && performance.now() < until && (same < 10 || looks < 2)) {
      await new Promise(requestAnimationFrame);
      if (video.readyState < 2) continue;
      const now = `${video.videoWidth}x${video.videoHeight}`;
      same = now === shape ? same + 1 : 0;
      shape = now;
      if (same > 3 && looks < 2) {
        try {
          if (detect(video, performance.now())) looks++;
        } catch {
          looks = 2;
        }
      } // the round itself deals with a broken tracker
    }
  }
  function loop() {
    return new Promise((resolve, fail) => {
      const counter = new SwingCounter(),
        splats = [],
        times = [],
        total = opts.playMs,
        waitLines = t('waitLines'),
        beats = t('beats');
      let rec = null,
        phase = 'calib',
        zero = opts.target ?? 0,
        hold = 0,
        lostAt = 0,
        last = performance.now(),
        info = null,
        frameAt = last,
        reopenAt = 0,
        broken = false;
      let L = null,
        R = null,
        seenL = null,
        seenR = null,
        nick = opts.name ?? '',
        saved = 0,
        zeroSaid = false,
        swapAt = -1e9,
        comboStart = 0,
        lastSwap = -1e9,
        energy = 0,
        finaleSt = null,
        lastSec = 999,
        eggAt = -1e9,
        late = 0,
        slow = 0,
        skip = 0;
      let line = '',
        lineAt = -1e9,
        lineSize = 0.085,
        hypeI = Math.floor(Math.random() * 10),
        side = 0,
        fast = false;
      const spin = [0, 0],
        spinV = [0, 0],
        tapY = [0, 0];
      const say = (text, s = 0.085) => {
        line = text;
        lineAt = performance.now();
        lineSize = s;
      };
      const toScreen = (p) => {
        const a = video.videoWidth / video.videoHeight,
          k = Math.max(W / a, H),
          w = k * a;
        return { x: p.x * w - (w - W) / 2, y: p.y * k - (k - H) / 2 };
      };

      const step3 = (n) => {
        $('steps').hidden = !n || !opts.live;
        $('game').classList.toggle('steps-on', !$('steps').hidden);
        [...$('steps').children].forEach((e, i) => e.classList.toggle('on', i === n - 1));
      };
      const toName = () => {
        phase = 'name';
        step3(2);
        $('nickMsg').textContent = '';
        $('nameCard').hidden = false;
        $('nick').focus({ preventScroll: true });
        $('nameCard').onsubmit = (e) => {
          e.preventDefault();
          const why = opts.onName($('nick').value);
          $('nickMsg').textContent = why;
          if (why) return;
          nick = opts.nick();
          $('nick').blur();
          $('nameCard').hidden = true;
          phase = 'wait';
          step3(3);
          audio.play('egg');
        };
      };
      if (mode === 'camera') step3(1);
      if (mode === 'watch') {
        phase = 'finale';
        finaleSt = { L: { x: W * 0.3, y: H * 0.6 }, R: { x: W * 0.7, y: H * 0.6 }, size: Math.min(W, H) * 0.34 };
        audio.playFinale();
        zero = now();
      }
      if (mode === 'tap') {
        phase = 'three';
        if (!opts.live) zero = now() + 3000 + total;
        const hit = (s) => {
          if (s === side) return;
          side = s;
          const ts = performance.now();
          tapY[s > 0 ? 1 : 0] = 1;
          tapY[s > 0 ? 0 : 1] = 0;
          if (phase === 'play') {
            counter.count++;
            counter.times.push(ts);
            onSwap(ts, now(), s < 0);
          } else audio.play('swap', s < 0, 0);
        };
        onTap = (e) => {
          audio.unlock();
          hit(e.clientX < W / 2 ? -1 : 1);
        };
        onKey = (e) => {
          if (e.repeat) return;
          if (e.key === 'ArrowLeft' || e.key === 'f' || e.key === '6') hit(-1);
          if (e.key === 'ArrowRight' || e.key === 'j' || e.key === '7') hit(1);
        };
        cv.addEventListener('pointerdown', onTap);
        addEventListener('keydown', onKey);
      } else {
        onTap = () => audio.unlock();
        onKey = () => {};
        cv.addEventListener('pointerdown', onTap);
      }

      const start = () => {
        step3(0);
        if (phase === 'name') {
          opts.onDraft?.($('nick').value);
          $('nick').blur();
          $('nameCard').hidden = true;
        } // the clock waits for nobody
        phase = 'play';
        counter.count = opts.resume?.count ?? 0;
        times.push(...(opts.resume?.times ?? []));
        counter.times = [];
        comboStart = 0;
        lastSwap = swapAt = -1e9;
        lastSec = 999; // the swing in progress carries over
        if (stage) stage.quality = slow > 40 ? 0.7 : 1;
        rec = new Recorder(video, total);
        audio.play('chord', 0.5);
        audio.startBeat(() => (fast || zero - now() < 10000 ? 1 : energy * 0.95));
      };
      const zeroOnce = () => {
        if (!zeroSaid) {
          zeroSaid = true;
          opts.onZero?.(result());
        }
      };
      if (opts.live && mode !== 'watch')
        setTimeout(
          () => {
            if (!over && phase === 'play') zeroOnce();
          },
          Math.max(0, opts.target - now() + 400),
        ); // even if the screen is asleep
      const result = () => ({ count: counter.count, times, seconds: total / 1000, live: !!opts.live, mode });
      const done = () => {
        phase = 'done';
        resolve({ ...result(), frames: rec?.frames ?? [] });
      };
      $('pullCard').onsubmit = (e) => {
        e.preventDefault();
        pulled = true;
      };
      let draws = 0;
      const step = (ts) => {
        if (quit) return resolve(null);
        if (pulled) return resolve({ pulled: true });
        try {
          frame(ts);
          draws = 0;
        } catch (e) {
          // never lose a score to a drawing error
          console.error(e);
          if (++draws > 30) {
            if (counter.count) return done();
            return resolve(null);
          }
        }
        if (phase !== 'done' && !over) requestAnimationFrame(step);
      };

      // The picture is always a little late, so the digits are drawn where a moving hand will be by now, not where it was seen.
      function follow(h, p, ts) {
        if (!h || ts - h.t > 250) return { p, v: { x: 0, y: 0 }, t: ts };
        const dt = Math.max(8, ts - h.t),
          q = 0.65,
          v = { x: (p.x - h.p.x) / dt, y: (p.y - h.p.y) / dt };
        return { p, v: { x: h.v.x + (v.x - h.v.x) * q, y: h.v.y + (v.y - h.v.y) * q }, t: ts };
      }
      function ahead(h, cur, ts, dt) {
        if (!h) return cur;
        const age = Math.min(90, ts - h.t + 28),
          lead = age * (1 - age / 260),
          k = 1 - Math.exp(-dt * 48),
          to = { x: h.p.x + h.v.x * lead * 0.5, y: h.p.y + h.v.y * lead };
        return cur ? { x: cur.x + (to.x - cur.x) * k, y: cur.y + (to.y - cur.y) * k } : to;
      }
      function track(ts, clock) {
        if (mode !== 'camera' || broken) return;
        let seen;
        try {
          seen = unplugged(video) ? null : detect(video, ts);
        } catch (e) {
          console.warn('tracking restarted', e);
          broken = true;
          info = null;
          rebuild().then(
            () => {
              broken = false;
            },
            (why) => {
              if (phase === 'calib') fail(why);
            },
          );
          return;
        }
        if (seen) {
          info = seen;
          frameAt = ts;
          if (seen.ok) {
            seenL = follow(seenL, toScreen(seen.L), ts);
            seenR = follow(seenR, toScreen(seen.R), ts);
            lostAt = 0;
            if (phase !== 'finale' && counter.push(seen.l, seen.r, ts)) onSwap(ts, clock, seen.l > seen.r);
          } else {
            lostAt ||= ts;
            if (ts - lostAt > 400) {
              counter.reset();
              seenL = seenR = null;
            }
          }
        } else if (ts - frameAt > 700) {
          // the picture froze: a call came in, a cable came out
          info = null;
          lostAt ||= ts;
          if (ts - frameAt > 1500 && ts - reopenAt > 3500) {
            reopenAt = ts;
            closeCamera(video);
            openCamera(video)
              .catch(() => {})
              .then(() => {
                if (over) closeCamera(video);
              });
          }
        }
      }

      function frame(ts) {
        const clock = now(),
          left = zero - clock,
          early = opts.live && (phase === 'wait' || phase === 'name') && left - total > 90000;
        if (early && ts - skip < 30) return;
        skip = ts; // long wait: keep the phone cool
        const dt = Math.min(0.1, (ts - last) / 1000);
        slow += (ts - last - slow) * 0.03;
        last = ts;
        if (slow > 42 && cap > 1 && phase === 'play') {
          cap = 1;
          size();
          if (stage) stage.quality = 0.7;
        }
        const unit = Math.min(W, H),
          tall = H >= W,
          digitH = Math.min(270, Math.max(130, unit * 0.36));
        if (!early || ts - frameAt > 170) track(ts, clock);
        if (mode === 'camera') {
          L = ahead(seenL, L, ts, dt);
          R = ahead(seenR, R, ts, dt);
        }
        const lost = mode === 'camera' && lostAt && ts - lostAt > 700,
          gone = mode === 'camera' && phase === 'play' && ts - frameAt > 1200;
        if (opts.nextLive && !['pull', 'end', 'finale'].includes(phase) && opts.nextLive - clock < PULL_MS) {
          phase = 'pull';
          audio.stopBeat();
          audio.play('egg');
          $('pullCard').hidden = false;
          $('quit').hidden = false;
        }
        if (mode === 'tap') {
          const y = H * 0.6,
            up = unit * 0.16;
          L = { x: W * 0.28, y: (L?.y ?? y) + (y - tapY[0] * up - (L?.y ?? y)) * Math.min(1, dt * 22) };
          R = { x: W * 0.72, y: (R?.y ?? y) + (y - tapY[1] * up - (R?.y ?? y)) * Math.min(1, dt * 22) };
        }
        const keep = (p) => ({
          x: Math.min(W - digitH * 0.45, Math.max(digitH * 0.45, p.x)),
          y: Math.min(H, Math.max(digitH * 1.2, p.y)),
        });
        const pL = keep(L ?? { x: W * 0.3, y: H * 0.62 }),
          pR = keep(R ?? { x: W * 0.7, y: H * 0.62 }),
          clockT = ts / 1000;
        for (const i of [0, 1])
          if (spinV[i] > 0) {
            spinV[i] = Math.max(0, spinV[i] - dt / 0.38);
            spin[i] = calm ? 0 : ((i ? -1 : 1) * 6.283 * (1 - spinV[i]) ** 0.6) % 6.283;
          } else spin[i] = 0;
        const pose = { W, H, spin, t: clockT, pulse: Math.max(0, 1 - (ts - swapAt) / 160) };
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, W, H);
        if (backdrop) g.drawImage(backdrop, 0, 0, W, H);
        else if (phase !== 'finale') {
          g.fillStyle = 'rgba(30,14,84,.34)';
          g.fillRect(0, 0, W, H);
        }

        if (phase === 'pull') {
          g.fillStyle = 'rgba(11,9,18,.72)';
          g.fillRect(0, 0, W, H);
          const r = opts.nextLive - ROUND_MS - clock,
            m = t('pullMsg', { t: mmss(Math.max(0, r)) });
          if ($('pullMsg').textContent !== m) $('pullMsg').textContent = m;
          if (opts.nextLive - clock < 3500) pulled = true;
          return;
        }
        if (phase === 'name') {
          g.fillStyle = 'rgba(11,9,18,.66)';
          g.fillRect(0, 0, W, H);
          if (left <= total) start();
        }
        if (phase === 'calib') {
          hold = info?.ok ? Math.min(1, hold + dt / 0.9) : Math.max(0, hold - dt * 2);
          if (!L || lost || (!info?.ok && hold <= 0)) guides(ts);
          else handDigits(g, pL, pR, digitH, { ...pose, energy: 0 });
          headline(hold > 0 ? t('calibOk') : t('calib'), hold > 0 ? t('calibOkSub') : t('calibSub'), hold > 0 ? C.lime : C.white);
          if (hold > 0) {
            const w = Math.min(W * 0.6, 380),
              y = H * 0.92;
            g.lineCap = 'round';
            for (const [lw, col, k] of [
              [28, C.ink, 1],
              [16, C.lime, hold],
            ]) {
              g.strokeStyle = col;
              g.lineWidth = lw;
              g.beginPath();
              g.moveTo(W / 2 - w / 2, y);
              g.lineTo(W / 2 - w / 2 + w * k, y);
              g.stroke();
            }
          }
          if (hold >= 1) {
            if (!opts.live) {
              phase = 'three';
              zero = clock + 3000 + total;
            } else if (left > total && !nick) toName();
            else if (left > total) {
              phase = 'wait';
              step3(3);
            }
            audio.play('spray');
          }
          if (opts.live && left <= total) start();
        } else if (phase === 'wait') {
          handDigits(g, pL, pR, digitH, { ...pose, energy: 0.12 });
          const r = left - total,
            s = Math.ceil(r / 1000),
            beat = 1 - ((r / 1000) % 1),
            x = tall ? W / 2 : W * 0.87,
            y = tall ? H * 0.15 : H * 0.36,
            size = unit * (tall ? 0.28 : 0.15);
          if (lost) headline(t('lost'), t('lostSub'), C.pink);
          else {
            lettering(g, t('waitTitle'), x, y, unit * 0.06, { fill: C.cyan, depth: 0.05, max: W * (tall ? 0.8 : 0.24) });
            lettering(g, mmss(r), x, y + size * 0.72, size, {
              fill: [C.yellow, C.orange],
              halo: C.pink,
              scale: 1 + 0.06 * Math.max(0, 1 - beat * 6),
              max: W * (tall ? 0.8 : 0.2),
            });
          }
          lettering(g, waitLines[Math.floor(clockT / 5) % waitLines.length], W / 2, H * 0.87, unit * 0.062, {
            fill: C.lime,
            max: W * 0.9,
            depth: 0.05,
          });
          lettering(g, t('waitFoot', { name: nick }), W / 2, H * 0.94, unit * 0.052, { max: W * 0.9, depth: 0.05 });
          if (s <= 3 && s !== lastSec) {
            lastSec = s;
            audio.play('tick', s === 0);
          }
          if (left <= total) start();
        } else if (phase === 'three') {
          handDigits(g, pL, pR, digitH, { ...pose, energy: 0 });
          const r = left - total,
            s = Math.ceil(r / 1000);
          if (mode === 'tap') lettering(g, t('tapMove'), W / 2, H * 0.88, unit * 0.1, { fill: C.lime, max: W * 0.9 });
          if (s !== lastSec && s <= 3) {
            lastSec = s;
            audio.play('tick', s <= 0);
          }
          if (s > 0) big(s > 99 ? mmss(r) : s, 1 - ((r / 1000) % 1), C.yellow, H * 0.2, unit * 0.32);
          if (r <= 0) start();
        }
        if (phase === 'play') {
          const p = Math.min(1, 1 - left / total),
            goal = Math.min(1, p * 0.55 + (counter.count / total) * 1000 * 0.3);
          energy += (goal - energy) * Math.min(1, dt * 3);
          for (let i = splats.length - 1; i >= 0; i--) {
            const s = splats[i],
              k = (ts - s.t) / 1300;
            if (k > 1) {
              splats.splice(i, 1);
              continue;
            }
            if (k < 0) continue;
            splat(
              g,
              s.x,
              s.y + k * k * 40,
              s.s * (1 - (1 - Math.min(1, k * 9)) ** 3),
              s.c,
              s.k,
              s.r,
              1 - Math.max(0, k - 0.6) / 0.4,
            );
          }
          const s = Math.ceil(left / 1000),
            hurry = left < 10000,
            beat = 1 - ((left / 1000) % 1);
          if (s !== lastSec) {
            // the round has its own story, whatever the score
            lastSec = s;
            if (total > 60000 && beats[s]) {
              say(beats[s], 0.1);
              audio.play(s === 20 ? 'chord' : 'spray', 0.4);
            }
            fast = total > 60000 && s <= 40 && s > 35;
            if (s === 10) {
              say(t('timeUp'), 0.13);
              if (total > 10000) audio.play('hit', 0.7);
            }
            if (hurry && s > 0) audio.play('tick', s <= 3);
          }
          if (hurry) {
            const k = calm ? 0.4 : 0.3 + 0.3 * beat,
              gr = g.createRadialGradient(W / 2, H / 2, unit * 0.35, W / 2, H / 2, Math.hypot(W, H) / 2);
            gr.addColorStop(0, 'transparent');
            gr.addColorStop(1, C.pink);
            g.globalAlpha = k;
            g.fillStyle = gr;
            g.fillRect(0, 0, W, H);
            g.globalAlpha = 1;
          }
          handDigits(g, pL, pR, digitH, { ...pose, energy });
          lettering(
            g,
            String(Math.max(0, s)),
            W - unit * (hurry ? 0.15 : 0.12),
            unit * (hurry ? 0.16 : 0.12),
            unit * (hurry ? 0.2 : 0.1),
            { fill: hurry ? C.yellow : C.white, scale: hurry ? 1 + 0.35 * Math.max(0, 1 - beat * 5) : 1 },
          );
          const pop = Math.max(0, 1 - (ts - swapAt) / 180),
            combo = ts - lastSwap < 900 ? counter.count - comboStart : 0,
            cx = tall ? W / 2 : W * 0.86,
            cy = tall ? H * 0.905 : H * 0.84;
          lettering(g, String(counter.count), cx, cy, unit * 0.21, {
            fill: [C.yellow, C.orange],
            halo: C.pink,
            scale: 1 + pop * 0.22,
            rot: pop * (counter.count % 2 ? 0.07 : -0.07),
          });
          const idle = ts - Math.max(lastSwap, 0) > 3000;
          if (gone) headline(t('camGone'), t('camGoneSub'), C.pink);
          else if (mode === 'camera' && !seenL && !counter.count) {
            guides(ts);
            headline(t('calib'), t('calibSub'), C.white);
          } else if (lost) headline(t('lost'), t('lostSub'), C.pink);
          else if (mode === 'tap' && idle && ts - lineAt > 1500) headline(t('tapMove'), '', C.lime);
          else if (combo >= 5)
            lettering(g, t('combo', { n: combo }), cx, cy - unit * 0.18, unit * 0.055, { fill: C.lime, depth: 0.05 });
          const lk = (ts - lineAt) / 1500;
          if (lk < 1 && !lost)
            lettering(g, line, W / 2, H * 0.22, unit * lineSize, {
              fill: C.cyan,
              rot: -0.04,
              scale: lk < 0.1 ? 1 + (0.1 - lk) * 9 : 1,
              alpha: 1 - Math.max(0, lk - 0.8) / 0.2,
              max: W * 0.88,
            });
          const ek = (ts - eggAt) / 1900;
          if (ek < 1) egg(ek, unit);
          keepFrame(-left, digitH, energy);
          if (opts.live && ts - saved > 300) {
            saved = ts;
            opts.onSwap?.(result());
          }
          if (left <= 0) {
            zeroOnce();
            if (!opts.live) {
              phase = 'end';
              audio.stopBeat();
              audio.unlock();
              audio.playEnd();
              $('quit').hidden = true;
              return;
            }
            phase = 'finale';
            audio.stopBeat();
            audio.unlock();
            $('quit').hidden = true;
            late = -left > 400 ? -left : 0;
            audio.playFinale();
            finaleSt = { L: { ...pL }, R: { ...pR }, size: digitH * 1.14 };
          }
        }
        if (phase === 'end') {
          // practice: a bell, no New Year
          const z = -left / 1000,
            k = Math.min(1, z / 0.16);
          handDigits(g, pL, pR, digitH, { ...pose, energy });
          lettering(g, t('timesUp'), W / 2, H * 0.4, unit * 0.2, {
            fill: [C.white, C.yellow, C.orange],
            halo: C.pink,
            rot: -0.05,
            scale: 2.4 - 1.4 * k,
            alpha: k,
            max: W * 0.9,
          });
          if (z < 0.95) keepFrame(z * 1000, digitH, energy);
          if (z > 1.5) done();
          return;
        }
        if (phase === 'finale') {
          const z = Math.max(0, (-left - late) / 1000); // coming back late still shows the whole thing
          if (L && (info?.ok || mode === 'tap')) {
            const mid = (L.y + R.y) / 2;
            finaleSt.bobL = ((L.y - mid) / unit) * 1.6;
            finaleSt.bobR = ((R.y - mid) / unit) * 1.6;
          }
          if (backdrop === null) {
            const k = 1 - Math.min(1, Math.max(0, (z - F.go2) / 0.8));
            if (k > 0) {
              g.fillStyle = `rgba(30,14,84,${0.34 * k})`;
              g.fillRect(0, 0, W, H);
            }
            video.classList.toggle('full', z > F.go2);
          }
          finaleBack(g, z, W, H, finaleSt);
          finaleFront(g, z, W, H, finaleSt);
          if (z < 7.4) keepFrame(z * 1000, digitH, 1);
          if (z > F.end) {
            video.classList.remove('full');
            if (mode === 'watch') {
              phase = 'done';
              resolve({ watched: true });
            } else done();
          }
        }
        function keepFrame(at, h, e) {
          if (!rec) return;
          const base = { count: counter.count, energy: e, spin: spin.slice() };
          if (mode === 'tap') {
            const q = Math.min(W, H * 0.8),
              rel = (p2) => ({ x: (p2.x - (W - q) / 2) / q, y: p2.y / H });
            rec.tick(at, { ...base, flat: true, L: rel(pL), R: rel(pR), size: h / H });
          } else
            rec.tick(at, {
              ...base,
              L: info?.ok && info.L,
              R: info?.ok && info.R,
              body: info?.body,
              size: h / Math.max(W / (video.videoWidth / video.videoHeight), H),
            });
        }
      }
      function onSwap(ts, clock, up) {
        if (ts - lastSwap > 900) comboStart = counter.count - 1;
        lastSwap = swapAt = ts;
        const combo = Math.max(0, counter.count - comboStart),
          n = counter.count;
        audio.play('swap', up, phase === 'play' ? combo : 0);
        if (n % 4 === 0) spinV[up ? 0 : 1] = 1;
        if (phase !== 'play') return;
        times.push(Math.round(ROUND_MS - (zero - clock)));
        const at = (up ? L : R) ?? { x: W / 2, y: H / 2 },
          big10 = n % 10 === 0;
        splats.push({ x: at.x, y: at.y, s: big10 ? 420 : 130, c: COLS[n % 5], k: n, r: ts, t: ts });
        if (n === 67) {
          eggAt = ts;
          audio.play('egg');
          for (let i = 0; i < 9; i++)
            splats.push({ x: Math.random() * W, y: Math.random() * H, s: 360, c: C.yellow, k: i, r: i, t: ts + i * 40 });
        } else if (n === 60 || n === 64) {
          say(t('near', { n: 67 - n }));
          audio.play('spray');
        } else if (big10) {
          audio.play('spray');
          if (ts - lineAt > 1600) {
            const h = t('hype');
            say(h[hypeI++ % h.length]);
          }
        }
      }
      function headline(a, b, col) {
        const u = Math.min(W, H);
        lettering(g, a, W / 2, H * 0.17, u * 0.12, { fill: col, max: W * 0.9 });
        if (b) lettering(g, b, W / 2, H * 0.17 + u * 0.11, u * 0.052, { fill: C.white, max: W * 0.9, depth: 0.05 });
      }
      function big(text, k, col, y, s) {
        lettering(g, String(text), W / 2, y, s, {
          fill: col,
          halo: C.pink,
          scale: 1 + 0.6 * Math.max(0, 1 - k * 6),
          max: W * 0.8,
        });
      }
      function egg(k, u) {
        const s = k < 0.12 ? 3 - k * 16 : 1 + Math.sin(k * 40) * 0.03,
          a = 1 - Math.max(0, k - 0.8) / 0.2;
        lettering(g, t('egg'), W / 2, H * 0.42, u * 0.36, {
          fill: [C.white, C.yellow, C.orange],
          halo: C.pink,
          scale: s,
          alpha: a,
          rot: -0.06,
        });
        lettering(g, t('eggSub'), W / 2, H * 0.42 + u * 0.25, u * 0.08, { fill: C.white, alpha: a });
      }
      function guides(ts) {
        const u = Math.min(W, H),
          b = calm ? 0 : Math.sin(ts / 170) * u * 0.05;
        for (const [s, dy] of [
          [-1, b],
          [1, -b],
        ]) {
          const col = s < 0 ? C.orange : C.cyan;
          g.save();
          g.translate(W / 2 + s * u * 0.27, H * 0.62 + dy);
          g.setLineDash([14, 14]);
          g.lineDashOffset = -ts / 30;
          g.lineWidth = 7;
          g.strokeStyle = col;
          g.beginPath();
          g.arc(0, 0, u * 0.13, 0, 7);
          g.stroke();
          g.setLineDash([]);
          lettering(g, s < 0 ? '6' : '7', 0, 0, u * 0.13, { fill: col });
          g.restore();
        }
      }
      requestAnimationFrame(step);
    });
  }
}
