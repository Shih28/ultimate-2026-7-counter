// Camera + on-device body tracking. Nothing leaves the browser.
import { mobile } from './state.js';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
const abs = (p) => new URL(p, document.baseURI).href;
export class CameraError extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}
let lastTime = -1,
  lastTs = 0,
  scale = 0,
  sure = false;
let landmarker = null,
  loading = null,
  cpuOnly = false;

/** The first look for hands compiles the tracker and stalls the page. Do it on an empty picture while the visitor is still at the shutter. */
function rehearse() {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 240;
  c.getContext('2d').fillRect(0, 0, 320, 240);
  try {
    landmarker.detectForVideo(c, ++lastTs);
  } catch {
    /* the real camera decides */
  }
}
async function load() {
  const files = await FilesetResolver.forVisionTasks(abs('mediapipe').replace(/\/$/, ''));
  const make = (delegate) =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: abs('mediapipe/pose_landmarker_lite.task'), delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  if (cpuOnly) {
    landmarker = await make('CPU');
    return;
  }
  try {
    landmarker = await make('GPU');
  } catch (e) {
    console.warn('GPU tracking unavailable, using CPU', e);
    landmarker = await make('CPU');
  }
}
export function preload() {
  loading ??= load()
    .then(rehearse)
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

/** Tracking crashed mid-round: start over on the CPU while the game keeps going. */
let rebuilt = 0;
export function rebuild() {
  if (++rebuilt > 3) return Promise.reject(new CameraError('gl'));
  try {
    landmarker?.close();
  } catch {
    /* already gone */
  }
  landmarker = null;
  loading = null;
  cpuOnly = true;
  return preload();
}

// Ask for the shape the lens really has. A 4:3 request makes a Mac cut the sides off its 16:9 picture, which looks zoomed in.
const WISHES = [
  {
    facingMode: 'user',
    width: { ideal: mobile ? 960 : 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 30 },
    ...(mobile ? {} : { resizeMode: 'none' }),
  },
  { facingMode: 'user' },
  true, // plainer requests for cameras that refuse the first one
];
/** Asks for the camera. Call it straight from a tap: phones are strict about that. */
export async function askCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported');
  if (!document.createElement('canvas').getContext('webgl2')) throw new CameraError('gl'); // hand tracking cannot run without it
  let why;
  for (const video of WISHES) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: false, video });
    } catch (e) {
      why = e;
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') break;
    }
  }
  console.warn('camera', why?.name, why?.message);
  throw new CameraError(
    { NotFoundError: 'missing', OverconstrainedError: 'missing', NotReadableError: 'busy', AbortError: 'busy' }[why?.name] ??
      'denied',
  );
}
export async function openCamera(video, asked = askCamera()) {
  const stream = await asked,
    track = stream.getVideoTracks()[0];
  try {
    const z = track.getCapabilities?.().zoom;
    if (z && track.getSettings().zoom > z.min)
      await track.applyConstraints({ advanced: [{ zoom: Math.max(z.min, Math.min(1, z.max)) }] });
  } catch {
    /* not every camera has a zoom */
  }
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  if (video.readyState < 1)
    await new Promise((ok) => {
      const id = setTimeout(ok, 4000);
      video.addEventListener(
        'loadedmetadata',
        () => {
          clearTimeout(id);
          ok();
        },
        { once: true },
      );
    });
  try {
    await video.play();
  } catch (e) {
    if (video.srcObject !== stream) return stream;
    await new Promise((ok) => setTimeout(ok, 250));
    await video.play().catch(() => {
      throw new CameraError('busy');
    });
  }
  return stream;
}
/** The cable came out, or the system took the camera away. */
export const unplugged = (video) => video.srcObject?.getVideoTracks()[0]?.readyState === 'ended';
export function closeCamera(video) {
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}

/** Returns null when there is no new frame; otherwise { ok, L, R, l, r, body } with mirrored 0..1 coordinates. */
export function detect(video, ts) {
  if (!landmarker || video.readyState < 2 || video.currentTime === lastTime) return null;
  lastTime = video.currentTime;
  ts = Math.max(lastTs + 1, Math.round(ts));
  lastTs = ts;
  const p = landmarker.detectForVideo(video, ts).landmarks[0];
  if (!p) {
    sure = false;
    return { ok: false };
  }
  const vw = video.videoWidth,
    vh = video.videoHeight,
    vis = (i) => p[i].visibility ?? 1;
  const width = Math.hypot((p[11].x - p[12].x) * vw, (p[11].y - p[12].y) * vh);
  const head = Math.hypot((p[7].x - p[8].x) * vw, (p[7].y - p[8].y) * vh) * 1.9; // guards against a sideways stance
  const s = Math.max(width, head, vh * 0.06);
  scale = scale ? scale * 0.9 + s * 0.1 : s;
  const hand = (w, i) => ({ x: 1 - (p[w].x * 0.5 + p[i].x * 0.5), y: p[w].y * 0.5 + p[i].y * 0.5 });
  const inside = (q) => q.x > -0.02 && q.x < 1.02 && q.y > -0.02 && q.y < 1.02;
  const L = hand(15, 19),
    R = hand(16, 20); // the player's left hand is on the left of a mirrored picture
  // Fast hands are blurry hands: once they have been seen, a weaker sighting still counts.
  const need = sure ? 0.2 : 0.4,
    ok = vis(15) > need && vis(16) > need && inside(L) && inside(R);
  sure = ok;
  return {
    ok,
    L,
    R,
    l: (-L.y * vh) / scale,
    r: (-R.y * vh) / scale,
    body: { x: 1 - (p[11].x + p[12].x) / 2, y: (p[11].y + p[12].y) / 2, w: scale / vw },
  };
}
