// Keeps small JPEG frames in memory for the story video. Sparse early on, dense near zero.
export const CROP = 1; // width / height of the story window
const H = 640,
  W = Math.round(H * CROP);
export class Recorder {
  constructor(video, playMs) {
    this.video = video;
    this.playMs = playMs;
    this.frames = [];
    this.next = -Infinity;
    this.pending = 0;
    this.c = document.createElement('canvas');
    this.c.width = W;
    this.c.height = H;
    this.g = this.c.getContext('2d', { alpha: false });
    this.center = null;
  }
  /** Crop box in mirrored 0..1 video coordinates, following the player. */
  crop(body) {
    const a = this.video.videoWidth / this.video.videoHeight,
      w = Math.min(1, CROP / a),
      h = Math.min(1, a / CROP);
    const want = body ? { x: body.x, y: body.y + h * 0.12 } : (this.center ?? { x: 0.5, y: 0.5 });
    this.center = this.center ? { x: this.center.x * 0.95 + want.x * 0.05, y: this.center.y * 0.95 + want.y * 0.05 } : want;
    const clamp = (v, s) => Math.min(1 - s, Math.max(0, v - s / 2));
    return { x: clamp(this.center.x, w), y: clamp(this.center.y, h), w, h };
  }
  /** t: ms relative to zero (negative while playing). */
  tick(t, info) {
    if (t < this.next) return;
    const gap = t < -10000 ? Math.max(100, (this.playMs - 10000) / 125) : t < -60 ? 100 : 48;
    if (info.flat) {
      this.next = t + gap;
      this.frames.push({ t, ...info });
      return;
    } // finger mode has no footage
    if (this.pending > 3 || this.video.readyState < 2) return;
    this.next = t + gap;
    const k = this.crop(info.body),
      v = this.video,
      vw = v.videoWidth,
      vh = v.videoHeight,
      g = this.g;
    g.setTransform(-1, 0, 0, 1, W, 0);
    g.drawImage(v, (1 - k.x - k.w) * vw, k.y * vh, k.w * vw, k.h * vh, 0, 0, W, H);
    const rel = (p) => p && { x: (p.x - k.x) / k.w, y: (p.y - k.y) / k.h };
    const f = {
      t,
      L: rel(info.L),
      R: rel(info.R),
      size: info.size / k.h,
      count: info.count,
      energy: info.energy,
      spin: info.spin,
    };
    this.frames.push(f);
    this.pending++;
    this.c.toBlob(
      (b) => {
        f.blob = b;
        this.pending--;
      },
      'image/jpeg',
      0.8,
    );
  }
}
