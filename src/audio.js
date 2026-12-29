// Original beat and effects, synthesised. Works on a live or an offline audio context.
import { F } from './scene.js';
export const BPM = 100;
const noiseBuf = new WeakMap();
function noise(ac) {
  if (!noiseBuf.has(ac)) {
    const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseBuf.set(ac, b);
  }
  const n = ac.createBufferSource();
  n.buffer = noiseBuf.get(ac);
  n.loop = true;
  return n;
}
function env(ac, out, t, peak, len, attack = 0.003) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
  g.connect(out);
  return g;
}
function tone(ac, out, t, { f, to = f, len, peak = 0.3, type = 'sine', attack }) {
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(to, t + len);
  o.connect(env(ac, out, t, peak, len, attack));
  o.start(t);
  o.stop(t + len + 0.1);
}
function hiss(ac, out, t, { f, to = f, len, peak = 0.3, type = 'bandpass', q = 1, attack }) {
  const n = noise(ac),
    b = ac.createBiquadFilter();
  b.type = type;
  b.Q.value = q;
  b.frequency.setValueAtTime(f, t);
  b.frequency.exponentialRampToValueAtTime(to, t + len);
  n.connect(b);
  b.connect(env(ac, out, t, peak, len, attack));
  n.start(t, Math.random());
  n.stop(t + len + 0.1);
}

export const sfx = {
  kick: (ac, o, t, v = 1) => tone(ac, o, t, { f: 150, to: 42, len: 0.28, peak: 0.85 * v }),
  snare: (ac, o, t, v = 1) => {
    hiss(ac, o, t, { f: 1900, len: 0.17, peak: 0.42 * v, q: 0.6 });
    tone(ac, o, t, { f: 210, to: 140, len: 0.09, peak: 0.25 * v, type: 'triangle' });
  },
  hat: (ac, o, t, v = 1) => hiss(ac, o, t, { f: 9000, len: 0.045, peak: 0.13 * v, type: 'highpass' }),
  swap: (ac, o, t, up, combo = 0) => {
    const f = (up ? 523 : 392) * 2 ** (Math.min(12, Math.floor(combo / 5)) / 12);
    tone(ac, o, t, { f, to: f * 1.5, len: 0.09, peak: 0.16, type: 'square' });
  },
  spray: (ac, o, t) => hiss(ac, o, t, { f: 5200, to: 3600, len: 0.42, peak: 0.3, q: 0.9, attack: 0.03 }),
  tick: (ac, o, t, hi) => tone(ac, o, t, { f: hi ? 1320 : 880, len: 0.11, peak: 0.24, type: 'square' }),
  chord: (ac, o, t, len = 0.9) =>
    [220, 277.2, 329.6, 440].forEach((f) => tone(ac, o, t, { f, len, peak: 0.1, type: 'sawtooth', attack: 0.01 })),
  egg: (ac, o, t) => {
    [659, 784, 988, 1319, 1568].forEach((f, i) => tone(ac, o, t + i * 0.07, { f, len: 0.22, peak: 0.16, type: 'square' }));
    sfx.spray(ac, o, t + 0.1);
  },
  hit: (ac, o, t, v = 1) => {
    tone(ac, o, t, { f: 190, to: 28, len: 0.55, peak: 0.95 * v });
    hiss(ac, o, t, { f: 2600, to: 240, len: 0.32, peak: 0.75 * v, q: 0.4 });
    hiss(ac, o, t, { f: 6000, len: 0.05, peak: 0.5 * v, type: 'highpass' });
  },
  whoosh: (ac, o, t, len = 0.3) => hiss(ac, o, t, { f: 400, to: 4200, len, peak: 0.35, q: 1.4, attack: len * 0.6 }),
};
/** One bar of boom-bap from t. heat 0..1 thickens it. */
export function bar(ac, o, t, bpm, n, heat = 0) {
  const s = 60 / bpm / 4,
    sw = (i) => t + i * s + (i % 2 ? s * 0.22 : 0);
  [0, 7, 10].forEach((i) => sfx.kick(ac, o, sw(i), 0.8));
  if (n % 2) sfx.kick(ac, o, sw(14), 0.6);
  [4, 12].forEach((i) => sfx.snare(ac, o, sw(i), 0.8));
  if (heat > 0.6 && n % 2) [13, 15].forEach((i) => sfx.snare(ac, o, sw(i), 0.4));
  for (let i = 0; i < 16; i += heat > 0.4 ? 1 : 2) sfx.hat(ac, o, sw(i), i % 4 ? 0.7 : 1);
  const root = [55, 55, 65.4, 49][n % 4];
  [
    [0, 3],
    [3, 1.6],
    [7, 2.4],
    [10, 2],
  ].forEach(([i, l]) => tone(ac, o, sw(i), { f: root * (i === 3 ? 1.5 : 1), len: s * l, peak: 0.36, type: 'triangle' }));
  if (n % 2 === 0)
    [440, 523.3, 659.3].forEach((f) => tone(ac, o, sw(6), { f: (f * root) / 55, len: 0.16, peak: 0.05, type: 'sawtooth' }));
}
export function finaleSound(ac, o, t0) {
  tone(ac, o, t0, { f: 90, to: 900, len: F.dash, peak: 0.16, type: 'sawtooth', attack: 0.3 });
  sfx.whoosh(ac, o, t0 + F.dash - 0.1, 0.2);
  sfx.hit(ac, o, t0 + F.hit1);
  sfx.whoosh(ac, o, t0 + F.go1, 0.6);
  [F.d1, F.d2, F.d3].forEach((d) => sfx.kick(ac, o, t0 + d, 1));
  sfx.hit(ac, o, t0 + F.land, 0.55);
  tone(ac, o, t0 + F.glint, { f: 2100, to: 2900, len: 0.22, peak: 0.14 });
  tone(ac, o, t0 + F.glint + 0.12, { f: 2100, to: 620, len: F.hit2 - F.glint - 0.12, peak: 0.12 });
  sfx.hit(ac, o, t0 + F.hit2, 1.15);
  sfx.chord(ac, o, t0 + F.go2, 1.6);
  sfx.spray(ac, o, t0 + F.go2 + 0.1);
  sfx.spray(ac, o, t0 + F.go2 + 0.45);
  for (let i = 0; i < 2; i++) bar(ac, o, t0 + F.go2 + (i * 240) / BPM, BPM, i, 1);
}

/** Practice ends with a bell, not with New Year. */
export function endSound(ac, o, t0) {
  sfx.hit(ac, o, t0, 0.7);
  [880, 1174.7, 1760].forEach((f, i) => tone(ac, o, t0 + 0.05 + i * 0.09, { f, len: 0.3, peak: 0.14, type: 'square' }));
  sfx.spray(ac, o, t0 + 0.3);
}

let ac = null,
  master = null,
  timer = 0,
  next = 0,
  n = 0,
  heatFn = null;
let pulse = { wall: 0, clock: -1 }; // when the sound clock was last seen moving
export let muted = false;
function open() {
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain();
  master.gain.value = muted ? 0 : 0.75;
  const c = ac.createDynamicsCompressor();
  master.connect(c);
  c.connect(ac.destination);
  next = 0;
  pulse = { wall: performance.now(), clock: -1 };
}
/** An iPhone treats page sound as ringing, so the silent switch would mute it. A game that was let in "with sound" is playback. */
function session() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = muted ? 'ambient' : 'playback';
  } catch {
    /* older iPhone */
  }
}
/** Opening the camera, a call or a locked phone can stop the sound, or leave it "running" with a dead clock. Returns true when it can play. */
function awake() {
  if (!ac) return false;
  if (ac.state !== 'running') {
    ac.resume().catch(() => {});
    return false;
  }
  const wall = performance.now();
  if (ac.currentTime !== pulse.clock) pulse = { wall, clock: ac.currentTime };
  else if (wall - pulse.wall > 1000) {
    ac.close().catch(() => {});
    open();
    return ac.state === 'running';
  }
  return true;
}
/** Call from a tap: browsers only start sound then. */
export function unlock() {
  try {
    session();
    if (!ac) open();
    awake();
  } catch (e) {
    console.warn('no sound', e);
    ac = null;
  }
}
export function setMuted(m) {
  muted = m;
  session();
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.75, ac.currentTime, 0.02);
}
/** Plays now, or a moment later if the sound was still waking up. */
function sound(make) {
  if (awake()) return make(ac, master, ac.currentTime + 0.005);
  const at = performance.now();
  ac?.resume().then(
    () => {
      if (performance.now() - at < 400) make(ac, master, ac.currentTime + 0.005);
    },
    () => {},
  );
}
export const play = (name, ...a) => sound((c, o, t) => sfx[name](c, o, t, ...a));
export const playEnd = () => sound(endSound);
export const playFinale = () => sound(finaleSound);
export function startBeat(getHeat) {
  stopBeat();
  if (!ac) return;
  heatFn = getHeat;
  n = 0;
  next = ac.currentTime + 0.05;
  const run = () => {
    if (!awake()) return;
    if (next < ac.currentTime) next = ac.currentTime + 0.05;
    while (next < ac.currentTime + 0.35) {
      const h = heatFn(),
        b = BPM * (h >= 1 ? 1.3 : 1);
      bar(ac, master, next, b, n++, h);
      next += 240 / b;
    }
  };
  run();
  timer = setInterval(run, 100);
}
export function stopBeat() {
  clearInterval(timer);
  timer = 0;
}
