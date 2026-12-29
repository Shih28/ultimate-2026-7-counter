import * as audio from './audio.js';
import { C, lettering, splat, wall } from './art.js';
import { calm, demoHands, useStage } from './scene.js';
import { getStage } from './stage3d.js';
import { wipeTo } from './fx.js';
import { $, S } from './state.js';

export const show = (name) =>
  wipeTo(() => {
    for (const s of ['home', 'game', 'result', 'story']) $(s).hidden = s !== name;
    S.screen = name;
    $('bar').hidden = name === 'game';
    $('three').hidden = name === 'game';
    $('three').style.opacity = '';
    shownAt = performance.now();
    S.diveAt = 0;
    document.body.classList.remove('entering');
    scrollTo(0, 0);
    window.dispatchEvent(new Event('resize'));
  });

// ------------------------------------------------------------ canvases that redraw while visible
export function fit(c) {
  const d = Math.min(2, devicePixelRatio || 1),
    w = c.clientWidth,
    h = c.clientHeight;
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
    c.width = Math.round(w * d);
    c.height = Math.round(h * d);
  }
  const g = c.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  return [g, w, h];
}
let wallKey = '';
export function paintWall() {
  const k = `${innerWidth}x${Math.round(innerHeight / 120)}`;
  if (k === wallKey) return;
  wallKey = k;
  const c = $('wall'),
    d = Math.min(1.5, devicePixelRatio || 1);
  c.width = innerWidth * d;
  c.height = Math.max(innerHeight, 400) * d;
  const g = c.getContext('2d');
  g.scale(d, d);
  wall(g, innerWidth, Math.max(innerHeight, 400));
}
addEventListener('resize', paintWall);
const inView = (e) => {
  const r = e.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight && r.width > 0;
};
let resAt = 0;

export const stage = getStage();
useStage(stage);
const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
let shownAt = 0;
addEventListener('pointermove', (e) => {
  ptr.x = (e.clientX / innerWidth) * 2 - 1;
  ptr.y = (e.clientY / innerHeight) * 2 - 1;
});
addEventListener('deviceorientation', (e) => {
  if (e.gamma == null) return;
  ptr.x = Math.max(-1, Math.min(1, e.gamma / 25));
  ptr.y = Math.max(-1, Math.min(1, (e.beta - 45) / 25));
});
function hero3d(ts) {
  const r = $('juggle').getBoundingClientRect(),
    k = 0.07,
    top = $('board').offsetTop,
    p = scrollY / (top / 2);
  ptr.sx += (ptr.x - ptr.sx) * k;
  ptr.sy += (ptr.y - ptr.sy) * k;
  const scroll = p < 1 ? p * 3 : 3 + Math.min(1, p - 1); // one wordless flight, then the board
  stage.home((ts - S.born) / 1000, ts / 1000, {
    W: innerWidth,
    H: innerHeight,
    rect: {
      x: r.left + r.width / 2,
      y: r.top + scrollY + r.height / 2,
      h: r.height,
      w: innerWidth > innerHeight * 1.4 && innerHeight < 480 ? r.width : innerWidth,
    },
    scroll,
    px: ptr.sx,
    py: ptr.sy,
    dive: S.diveAt ? Math.min(1, (ts - S.diveAt) / 420) : 0,
    poke: Math.min(1, Math.max(0, (ts - S.poke) / 700)),
    beat: 5.2,
    throne: S.bust,
    nudge: (ts - S.nudge) / 1000,
    slide: Math.max(0, scrollY - top),
  });
  document.body.classList.toggle('entering', ts - S.born < 1500 && !calm);
}
export function hero(ts) {
  if (stage && !stage.lost) return hero3d(ts);
  const c = $('juggle');
  if (!inView(c)) return;
  const [g, W, H] = fit(c),
    tt = (ts - S.born) / 1000,
    S = Math.min(H * 1.25, W * 1.02);
  const inn = calm ? 1 : Math.min(1, tt / 0.5),
    beat = calm ? 0 : Math.abs(Math.sin(tt * 6.2)) * 0.03,
    hit = Math.max(0, 1 - (ts - S.poke) / 400);
  splat(
    g,
    W / 2,
    H * 0.52,
    S * (1 - (1 - inn) ** 3) * (1 + beat + hit * 0.12),
    C.pink,
    2,
    0.5 + (calm ? 0 : Math.sin(tt * 0.5) * 0.05),
  );
  g.save();
  if (inn < 1) g.translate(0, -((1 - inn) ** 2) * H);
  demoHands(g, W, H, tt);
  g.restore();
}
export function room(kind, ts, box) {
  if (!stage || stage.lost) return false;
  ptr.sx += (ptr.x - ptr.sx) * 0.07;
  ptr.sy += (ptr.y - ptr.sy) * 0.07;
  const r = box?.getBoundingClientRect();
  stage.room(kind, (ts - shownAt) / 1000, ts / 1000, {
    W: innerWidth,
    H: innerHeight,
    rect: r && { y: r.top + r.height / 2, h: r.height },
    n: S.last?.count,
    p: S.makeP,
    px: ptr.sx,
    py: ptr.sy,
  });
  return true;
}
export function resultNumber(ts) {
  const c = $('resCount');
  if (!S.last) return;
  if (room('result', ts, c)) return;
  if (!inView(c)) return;
  const [g, W, H] = fit(c),
    k = Math.min(1, (ts - resAt) / 900),
    n = Math.round(S.last.count * (1 - (1 - k) ** 3)),
    col = tierOf().color === '#ffffff' ? C.yellow : tierOf().color;
  if (k < 1 && n !== resultNumber.n) {
    resultNumber.n = n;
    if (n % 3 === 0) audio.play('tick', false);
  }
  const slam = Math.max(0, 1 - Math.abs(ts - resAt - 950) / 160);
  splat(
    g,
    W / 2,
    H / 2,
    Math.min(W * 1.05, H * 1.75) * (0.75 + 0.25 * k + slam * 0.08),
    col === C.pink ? C.cyan : C.pink,
    1,
    0.3,
  );
  lettering(g, String(n), W / 2, H * 0.5, H * 0.72, {
    fill: col === C.pink ? C.yellow : col,
    scale: 1 + slam * 0.25,
    rot: -0.03,
    max: W * 0.8,
  });
}

// ------------------------------------------------------------ playing
const tierOf = () => S.last.tier;
