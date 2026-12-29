// Renders the 1080x1920 Instagram Story video on the device.
import { C, FONT, court, crown, grade, lettering, splat, wall } from './art.js';
import { F, finaleBack, finaleFront, handDigits, useStage } from './scene.js';
import { Stage } from './stage3d.js';
import { BPM, bar, endSound, finaleSound, sfx } from './audio.js';
import { CROP } from './recorder.js';

const W = 1080,
  H = 1920,
  FPS = 30;
const WIN = { x: 90, y: 330, w: 900, h: Math.round(900 / CROP) };
const FIN = 7.2,
  OUT = 3,
  SCORE = 5.5; // SCORE: when the count slams in after zero
const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

export function wrap(g, text, max, lines) {
  const out = [];
  let line = '';
  const hang = /^[，。、！？；：）」』…,.!?;:)]$/u; // never starts a line
  for (const tok of text.replace(/\s+/g, ' ').match(/[\u2e80-\uffef]|[^\s\u2e80-\uffef]+|\s/gu) ?? []) {
    const parts = g.measureText(tok).width > max ? [...tok] : [tok];
    for (const p of parts) {
      if (line && !hang.test(p) && g.measureText(line + p).width > max) {
        out.push(line.trim());
        line = p.trimStart();
      } else line += p;
    }
  }
  if (line.trim()) out.push(line.trim());
  if (out.length > lines) {
    out.length = lines;
    out[lines - 1] = out[lines - 1].replace(/.$/u, '…');
  }
  return out;
}

/** Fetch the encoder early, so a flaky network or a new release at midnight cannot break the export. */
export const warmUp = () => {
  import('mediabunny').catch(() => {});
  if (typeof AudioEncoder === 'undefined') import('@mediabunny/aac-encoder').catch(() => {});
};

/** d.kind: 'live' (default), 'king' (crown template), 'practice' (no New Year, no finale, own background).
 *  d: { frames, count, tier:{name,color}, wish, quote, site, playMs } */
export class Story {
  constructor(d) {
    this.d = d;
    this.lang = d.lang;
    const shot = d.frames.filter((f) => f.blob || f.flat);
    this.a = shot.filter((f) => f.t < -10000);
    this.b = shot.filter((f) => f.t >= -10000 && f.t < 0);
    this.f = shot.filter((f) => f.t >= 0);
    this.ta = Math.min(5, this.a.length / 14);
    this.tb = this.b.length ? Math.max(1.5, Math.min(4.2, this.b.length / 18)) : 0;
    this.zero = this.ta + this.tb;
    this.kind = d.kind ?? 'live';
    this.fin = this.kind === 'practice' ? 0.9 : FIN;
    this.score = this.kind === 'practice' ? 0.35 : SCORE;
    this.duration = this.zero + this.fin + OUT;
    this.images = new Map();
  }
  async prepare() {
    const text = [this.d.wish, this.d.quote, this.d.tier.name, this.d.nick, this.d.place?.region].join('') + '「」敬上第名';
    await Promise.allSettled([
      document.fonts.load(`40px 'Titan One'`),
      document.fonts.load(`900 40px 'Chiron GoRound TC'`, text),
    ]);
    const bg = (this.bg = canvas(W, H)),
      g = bg.getContext('2d'),
      kind = this.kind,
      zh = this.d.lang !== 'en';
    if (kind === 'practice') {
      court(g, W, H);
      lettering(g, zh ? '手速特訓中' : 'HAND SPEED TRAINING', W / 2, 262, zh ? 92 : 70, {
        fill: C.lime,
        rot: -0.02,
        depth: 0.06,
      });
    } else if (kind === 'king') {
      wall(g, W, H, 2036, true);
      this.rays(g);
    } else {
      wall(g, W, H, 2027);
      lettering(g, 'ULTIMATE 2026/7', W / 2, 270, 74, { fill: C.white, rot: -0.02, depth: 0.05 });
    }
    const edge = g.createLinearGradient(0, WIN.y, 0, WIN.y + WIN.h);
    if (kind === 'king')
      [
        ['#fff6b0', 0],
        [C.yellow, 0.35],
        [C.orange, 0.7],
        ['#fff6b0', 1],
      ].forEach(([k, at]) => edge.addColorStop(at, k));
    const b = kind === 'king' ? 34 : 20;
    g.fillStyle = kind === 'king' ? edge : kind === 'practice' ? C.cyan : C.yellow;
    g.save();
    g.translate(W / 2, WIN.y + WIN.h / 2);
    g.rotate(kind === 'king' ? 0 : 0.012);
    g.beginPath();
    g.roundRect(-WIN.w / 2 - b, -WIN.h / 2 - b, WIN.w + b * 2, WIN.h + b * 2, 34);
    g.fill();
    g.restore();
    g.fillStyle = C.ink;
    g.beginPath();
    g.roundRect(WIN.x - 12, WIN.y - 12, WIN.w + 24, WIN.h + 24, 26);
    g.fill();
    this.wishArt = this.makeWish();
    try {
      this.stage = new Stage(canvas(16, 16));
    } catch {
      this.stage = null;
    } // its own renderer, so the page keeps moving
  }
  rays(g) {
    // gold light behind the champion
    g.save();
    g.translate(W / 2, WIN.y + WIN.h / 2);
    const q = g.createRadialGradient(0, 0, 300, 0, 0, 1250);
    q.addColorStop(0, C.yellow);
    q.addColorStop(0.55, C.orange);
    q.addColorStop(1, 'rgba(255,45,135,0)');
    g.fillStyle = q;
    g.globalAlpha = 0.62;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * 6.2832;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a - 0.085) * 1500, Math.sin(a - 0.085) * 1500);
      g.lineTo(Math.cos(a + 0.085) * 1500, Math.sin(a + 0.085) * 1500);
      g.fill();
    }
    g.restore();
  }
  makeWish() {
    const c = canvas(W, 260),
      g = c.getContext('2d'),
      text =
        this.d.wish && this.kind !== 'practice'
          ? this.d.lang === 'en'
            ? `“${this.d.wish}”`
            : `「${this.d.wish}」`
          : this.d.quote;
    let size = 72,
      rows;
    for (; size > 38; size -= 4) {
      g.font = `900 ${size}px ${FONT}`;
      rows = wrap(g, text, 880, 9);
      if (rows.length * size * 1.25 <= 190) break;
    }
    rows = wrap(g, text, 880, Math.max(1, Math.floor(200 / (size * 1.25))));
    const y0 = 105 - ((rows.length - 1) * size * 1.25) / 2;
    g.font = `900 ${size}px ${FONT}`;
    rows.forEach((r, i) => lettering(g, r, W / 2, y0 + i * size * 1.25, size, { fill: C.white, depth: 0.05 }));
    if (this.d.wish && this.d.nick && this.kind !== 'practice') {
      const end = Math.min(W - 90, W / 2 + Math.max(...rows.map((q) => g.measureText(q).width)) / 2);
      lettering(
        g,
        this.d.by ? `by ${this.d.nick}` : this.d.lang === 'en' ? `From ${this.d.nick}` : `${this.d.nick} 敬上`,
        end,
        y0 + (rows.length - 1) * size * 1.25 + size * 0.62 + 34,
        42,
        { fill: C.yellow, align: 'right', depth: 0.05 },
      );
    }
    return c;
  }
  frameAt(t) {
    // which stored frame belongs to story time t
    const pick = (list, k) => list[Math.min(list.length - 1, Math.max(0, Math.floor(k * list.length)))];
    if (t < this.ta) return pick(this.a, t / this.ta);
    if (t < this.zero) return pick(this.b, (t - this.ta) / this.tb);
    const ms = (t - this.zero) * 1000;
    let hit = this.f[0] ?? this.b.at(-1) ?? this.a.at(-1);
    for (const f of this.f) {
      if (f.t > ms) break;
      hit = f;
    }
    return hit;
  }
  async image(f) {
    if (!f?.blob) return null;
    if (!this.images.has(f)) {
      if (this.images.size > 4) {
        const [k, v] = this.images.entries().next().value;
        v?.close?.();
        this.images.delete(k);
      }
      this.images.set(f, await createImageBitmap(f.blob).catch(() => null));
    }
    return this.images.get(f);
  }
  async draw(g, t) {
    const { count, tier } = this.d,
      f = this.frameAt(t),
      img = await this.image(f),
      z = t - this.zero,
      before = useStage(this.stage),
      drill = this.kind === 'practice',
      king = this.kind === 'king';
    try {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.drawImage(this.bg, 0, 0);
      const pt = (p, dx) =>
        p
          ? { x: Math.min(0.94, Math.max(0.06, p.x)) * WIN.w, y: Math.min(0.98, Math.max(0.2, p.y)) * WIN.h }
          : { x: WIN.w * dx, y: WIN.h * 0.62 };
      const size = Math.min(WIN.w * 0.3, Math.max(WIN.w * 0.17, (f?.size ?? 0.2) * WIN.h));
      g.save();
      g.beginPath();
      g.roundRect(WIN.x, WIN.y, WIN.w, WIN.h, 18);
      g.clip();
      g.fillStyle = C.wall;
      g.fillRect(WIN.x, WIN.y, WIN.w, WIN.h);
      if (img) {
        g.drawImage(img, WIN.x, WIN.y, WIN.w, WIN.h);
        grade(g, WIN.x, WIN.y, WIN.w, WIN.h, 1 - Math.min(1, Math.max(0, (z - (drill ? 0 : F.go2)) / 0.8)));
      } // full colour is the reward for making it to 2027
      g.translate(WIN.x, WIN.y);
      const ref = this.f[0] ?? f,
        st = { L: pt(ref?.L, 0.3), R: pt(ref?.R, 0.7), size };
      if (f && ref && f.L && ref.L) {
        const mid = (f.L.y + f.R.y) / 2;
        st.bobL = (f.L.y - mid) * 1.6;
        st.bobR = (f.R.y - mid) * 1.6;
      }
      const ft = Math.min(z, FIN + OUT);
      if (z >= 0 && !drill) finaleBack(g, ft, WIN.w, WIN.h, st);
      else if (z < this.score || !drill)
        handDigits(g, pt(f?.L, 0.3), pt(f?.R, 0.7), size, {
          W: WIN.w,
          H: WIN.h,
          spin: f?.spin ?? [0, 0],
          energy: f?.energy ?? 0,
          t,
          pulse: f && f.count !== this.lastCount ? 1 : 0,
        });
      g.restore();
      if (z >= 0 && !drill) {
        // the finale is allowed to burst out of the frame
        const s = W / WIN.w;
        g.save();
        g.translate(0, WIN.y - (WIN.h * (s - 1)) / 2);
        g.scale(s, s);
        const wide = (p) => ({ x: (p.x + WIN.x) / s, y: (p.y + (WIN.h * (s - 1)) / 2) / s });
        finaleFront(g, ft, WIN.w, WIN.h, {
          ...st,
          words: z < SCORE,
          L: wide(st.L),
          R: wide(st.R),
          size: size / s,
          view: { x: 0, y: -(WIN.y - (WIN.h * (s - 1)) / 2) / s, w: W / s, h: H / s },
        });
        g.restore();
      }
      const n = z >= 0 ? count : (f?.count ?? 0),
        pop = n !== this.lastCount ? 1.12 : 1;
      this.lastCount = n;
      if (z < 0 && f)
        lettering(g, String(Math.max(0, Math.ceil(-f.t / 1000))), W - 180, WIN.y + 90, 110, {
          fill: f.t > -10000 ? C.pink : C.white,
          depth: 0.06,
        });
      if (z < 0) this.plate(g, n, tier, pop);
      else if (z > this.score) {
        const k = Math.min(1, (z - this.score) / 0.18),
          q = z - this.score - 0.18,
          hit = (1.7 - 0.7 * k) * 1.25 + (q > 0 ? Math.sin(q * 26) * Math.exp(-q * 7) * 0.2 : 0),
          seen = Math.min(1, Math.max(0, q / 0.2));
        if (drill) {
          splat(g, W / 2, WIN.y + WIN.h * 0.46, 900 * k, C.pink, 1, 0.3);
          lettering(g, String(n), W / 2, WIN.y + WIN.h * 0.46, 380, {
            fill: ['#fff6b0', C.yellow, C.orange],
            halo: C.ink,
            scale: hit / 1.25,
            alpha: k,
            max: 800,
          });
        } else this.plate(g, n, tier, hit, k);
        lettering(
          g,
          king ? (this.d.lang === 'en' ? '67 KING OF A GENERATION' : '這個世代的 67 王') : tier.name,
          W / 2,
          WIN.y + WIN.h + (king ? 176 : drill ? 104 : 146),
          king ? 84 : drill ? 120 : 54,
          { fill: king ? ['#fff6b0', C.yellow, C.orange] : tier.color, depth: 0.05, max: 920, alpha: seen },
        );
      }
      if (this.d.place && z > this.score + 0.4) this.badge(g, z - this.score - 0.4);
      if (king) {
        const sway = Math.sin(t * 2.4) * 0.03;
        crown(g, W / 2, WIN.y + 34, 300, sway);
      }
      g.drawImage(this.wishArt, 0, king ? 1476 : drill ? 1440 : 1408);
      lettering(g, this.d.site, W / 2, 1840, 40, { fill: C.cyan, depth: 0.05 });
    } finally {
      useStage(before);
    }
  }
  /** The final place, slapped onto the corner of the picture like a sticker. */
  badge(g, t) {
    const { region, n } = this.d.place,
      en = this.d.lang === 'en',
      big = en ? `No. ${n}` : `第 ${n} 名`,
      k = Math.min(1, t / 0.14);
    g.save();
    g.translate(WIN.x + 14, WIN.y + 36);
    g.rotate(-0.07);
    g.font = `900 100px ${FONT}`;
    const wide = Math.max(250, Math.min(560, g.measureText(big).width));
    g.translate(wide * (this.d.kind === 'king' ? 0.35 : 0.42) + 40, 78);
    const size = (this.d.kind === 'king' ? 0.7 : 0.84) * (2.2 - 1.2 * k);
    g.scale(size, size); // small enough to leave the title and the year in the clear
    g.globalAlpha = k;
    for (const [o, c] of [
      [20, C.lime],
      [12, C.ink],
      [0, C.lime],
    ]) {
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(-wide / 2 - 34 - o, -92 - o, wide + 68 + o * 2, 184 + o * 2, 26 + o);
      g.fill();
    }
    g.fillStyle = C.ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(big, 0, 28, wide);
    g.font = `900 46px ${FONT}`;
    g.fillText(region, 0, -54, wide);
    g.restore();
  }
  dispose() {
    this.stage?.dispose();
    this.stage = null;
  }
  plate(g, n, tier, scale, alpha = 1) {
    // reads "67 x 142"
    g.save();
    g.globalAlpha = alpha;
    g.translate(W / 2, WIN.y + WIN.h);
    g.scale(scale, scale);
    g.rotate(-0.025);
    g.font = `900 190px ${FONT}`;
    const wide = g.measureText(String(n)).width,
      x = 125 - wide / 2;
    lettering(g, '67 ×', x - 26, 20, 92, { fill: C.white, align: 'right', depth: 0.06 });
    lettering(g, String(n), x, 0, 190, {
      fill: tier.color === '#ffffff' ? C.yellow : tier.color,
      halo: C.pink,
      align: 'left',
      depth: 0.06,
    });
    g.restore();
  }
  async sound(rate = 44100) {
    const ac = new OfflineAudioContext(2, Math.ceil(this.duration * rate), rate),
      m = ac.createGain(),
      c = ac.createDynamicsCompressor();
    m.gain.value = 0.75;
    m.connect(c);
    c.connect(ac.destination);
    const len = 240 / BPM; // bars end exactly on zero
    for (let i = 0, t = this.zero - len; t > -len; t -= len, i++)
      if (t >= 0) bar(ac, m, t, BPM, i, i === 0 ? 1 : 0.5);
      else if (this.zero > 1)
        for (let b = 0; b < 4; b++) {
          const k = t + (b * len) / 4;
          if (k >= 0) sfx.kick(ac, m, k, 0.7);
        }
    [3, 2, 1].forEach((s) => {
      const t = this.zero - s * 0.42;
      if (t > 0) sfx.tick(ac, m, t, s === 1);
    });
    if (this.kind === 'practice') {
      endSound(ac, m, this.zero);
      sfx.hit(ac, m, this.zero + this.score + 0.16, 0.9);
      for (let i = 0; i < 2; i++) bar(ac, m, this.zero + len / 4 + i * len, BPM, i, 1);
    } else {
      finaleSound(ac, m, this.zero);
      sfx.hit(ac, m, this.zero + SCORE + 0.16, 0.9);
      sfx.egg(ac, m, this.zero + SCORE + 0.3);
      for (let i = 2; i < 4; i++) bar(ac, m, this.zero + 3.3 + i * len, BPM, i, 1);
    }
    m.gain.setValueAtTime(0.75, this.duration - 0.8);
    m.gain.linearRampToValueAtTime(0, this.duration - 0.02);
    return ac.startRendering();
  }
  async poster(type = 'image/jpeg') {
    const c = canvas(W, H);
    await this.draw(c.getContext('2d'), this.zero + this.fin + 1);
    return new Promise((r) => c.toBlob(r, type, 0.92));
  }

  /** Returns a Blob. Throws 'novideo' when this browser cannot encode. */
  async export(onProgress = () => {}, signal) {
    const c = canvas(W, H),
      g = c.getContext('2d', { alpha: false });
    const audio = await this.sound().catch(() => null);
    if (typeof VideoEncoder !== 'undefined') {
      try {
        return await this.encode(c, g, audio, onProgress, signal);
      } catch (e) {
        if (signal?.aborted) throw e;
        console.warn('fast encode failed', e);
      }
    }
    return this.record(c, g, audio, onProgress, signal);
  }
  async encode(c, g, audio, onProgress, signal) {
    const mb = await import('mediabunny');
    if (!(await mb.canEncodeVideo('avc', { width: W, height: H, bitrate: 8e6 }))) throw new Error('no avc');
    let withAudio = !!audio;
    if (
      audio &&
      !(await mb.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 44100, bitrate: 128000 }).catch(() => false))
    ) {
      try {
        globalThis[Symbol.for('@mediabunny/aac-encoder:workerUrl')] = new URL('aac-worker.js', document.baseURI).href;
        (await import('@mediabunny/aac-encoder')).registerAacEncoder();
      } catch {
        withAudio = false;
      }
    }
    const out = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() });
    const video = new mb.CanvasSource(c, { codec: 'avc', bitrate: 8e6, keyFrameInterval: 2 });
    out.addVideoTrack(video, { frameRate: FPS });
    const sound = withAudio && new mb.AudioBufferSource({ codec: 'aac', bitrate: 128000 });
    if (sound) out.addAudioTrack(sound);
    await out.start();
    if (sound) {
      await sound.add(audio);
      sound.close();
    }
    const total = Math.round(this.duration * FPS);
    for (let i = 0; i < total; i++) {
      if (signal?.aborted) {
        await out.cancel();
        throw new Error('aborted');
      }
      await this.draw(g, i / FPS);
      await video.add(i / FPS, 1 / FPS);
      if (i % 5 === 0) {
        onProgress(i / total);
        await new Promise((r) => setTimeout(r));
      }
    }
    video.close();
    await out.finalize();
    onProgress(1);
    return new Blob([out.target.buffer], { type: 'video/mp4' });
  }
  async record(c, g, audio, onProgress, signal) {
    // real-time fallback
    const type = ['video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) =>
      globalThis.MediaRecorder?.isTypeSupported(t),
    );
    if (!type || !c.captureStream) throw new Error('novideo');
    await this.draw(g, 0);
    const stream = c.captureStream(FPS);
    let ac;
    if (audio) {
      ac = new AudioContext();
      const d = ac.createMediaStreamDestination(),
        s = ac.createBufferSource();
      s.buffer = audio;
      s.connect(d);
      d.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      s.start();
    }
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 }),
      parts = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    rec.start(500);
    const t0 = performance.now();
    for (let t = 0; t < this.duration; t = (performance.now() - t0) / 1000) {
      if (signal?.aborted) break;
      await this.draw(g, t);
      onProgress(t / this.duration);
      await new Promise(requestAnimationFrame);
    }
    rec.stop();
    await done;
    ac?.close();
    if (signal?.aborted) throw new Error('aborted');
    onProgress(1);
    return new Blob(parts, { type: type.split(';')[0] });
  }
}
