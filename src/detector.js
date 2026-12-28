// Camera + on-device body tracking. Nothing leaves the browser.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
const abs = (p) => new URL(p, document.baseURI).href;
let landmarker = null, loading = null, cpuOnly = false;

async function load() {
  const files = await FilesetResolver.forVisionTasks(abs('mediapipe').replace(/\/$/, ''));
  const make = (delegate) => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: abs('mediapipe/pose_landmarker_lite.task'), delegate },
    runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  if (cpuOnly) { landmarker = await make('CPU'); return; }
  try { landmarker = await make('GPU'); } catch (e) { console.warn('GPU tracking unavailable, using CPU', e); landmarker = await make('CPU'); }
}
export function preload() { loading ??= load().catch((e) => { loading = null; throw e; }); return loading; }

/** Tracking crashed mid-round: start over on the CPU while the game keeps going. */
export function rebuild() { try { landmarker?.close(); } catch { /* already gone */ } landmarker = null; loading = null; cpuOnly = true; return preload(); }

export class CameraError extends Error { constructor(kind) { super(kind); this.kind = kind; } }
export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }); }
  catch (e) { throw new CameraError(e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'missing' : e.name === 'NotReadableError' ? 'busy' : 'denied'); }
  video.srcObject = stream;
  await video.play();
  return stream;
}
export function closeCamera(video) { video.srcObject?.getTracks().forEach((t) => t.stop()); video.srcObject = null; }

let lastTime = -1, lastTs = 0, scale = 0;
/** Returns null when there is no new frame; otherwise { ok, L, R, l, r, body } with mirrored 0..1 coordinates. */
export function detect(video, ts) {
  if (!landmarker || video.readyState < 2 || video.currentTime === lastTime) return null;
  lastTime = video.currentTime; ts = Math.max(lastTs + 1, Math.round(ts)); lastTs = ts;
  const p = landmarker.detectForVideo(video, ts).landmarks[0];
  if (!p) return { ok: false };
  const vw = video.videoWidth, vh = video.videoHeight, vis = (i) => p[i].visibility ?? 1;
  const width = Math.hypot((p[11].x - p[12].x) * vw, (p[11].y - p[12].y) * vh);
  const head = Math.hypot((p[7].x - p[8].x) * vw, (p[7].y - p[8].y) * vh) * 1.9; // guards against a sideways stance
  const s = Math.max(width, head, vh * 0.06); scale = scale ? scale * 0.9 + s * 0.1 : s;
  const hand = (w, i) => ({ x: 1 - (p[w].x * 0.5 + p[i].x * 0.5), y: p[w].y * 0.5 + p[i].y * 0.5 });
  const inside = (q) => q.x > -0.02 && q.x < 1.02 && q.y > -0.02 && q.y < 1.02;
  const L = hand(15, 19), R = hand(16, 20); // the player's left hand is on the left of a mirrored picture
  const ok = vis(15) > 0.4 && vis(16) > 0.4 && inside(L) && inside(R);
  return { ok, L, R, l: (-L.y * vh) / scale, r: (-R.y * vh) / scale, body: { x: 1 - (p[11].x + p[12].x) / 2, y: (p[11].y + p[12].y) / 2, w: scale / vw } };
}
