// The 3D stage: balloon-letter digits, cartoon gloves, a painted wall and a moving camera.
import * as THREE from 'three';
import { C, DRIPS, GOLD, LINES, LOOK, rng, splat, wall } from './art.js';
import { F, calm, ease } from './scene.js';
const { clamp, lerp, seg, outCubic, inCubic, spring } = ease;
THREE.ColorManagement.enabled = false;
const col = (c) => new THREE.Color(c),
  V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const smooth = (k) => k * k * (3 - 2 * k);
const FOV = 38,
  TAN = Math.tan((FOV * Math.PI) / 360),
  TALL = 1.36; // digit height in world units
const GAP = 1.02;

const vert = `varying vec3 vN; varying vec3 vP; varying vec3 vE;
void main(){ vec4 p=vec4(position,1.); vec3 n=normal;
#ifdef USE_INSTANCING
p=instanceMatrix*p; n=mat3(instanceMatrix)*n;
#endif
vP=position; vec4 m=modelViewMatrix*p; vE=-m.xyz; vN=normalMatrix*n; gl_Position=projectionMatrix*m; }`;
const frag = `precision highp float; uniform vec3 a,b,c,rim; uniform float lo,hi,flash; varying vec3 vN; varying vec3 vP; varying vec3 vE;
void main(){ vec3 n=normalize(vN), e=normalize(vE), l=normalize(vec3(-.5,.75,.55)); float k=clamp((vP.y-lo)/(hi-lo),0.,1.);
vec3 base=k<.5?mix(c,b,k*2.):mix(b,a,k*2.-1.); float d=dot(n,l), w=fwidth(d)+.004;
vec3 o=mix(rim,base,smoothstep(-.12-w,-.12+w,d)); o=mix(o,min(vec3(1.),base*1.12+.1),smoothstep(.62-w,.62+w,d));
float s=dot(n,normalize(l+e)), q=fwidth(s)+.002; o=mix(o,vec3(1.),smoothstep(.955-q,.955+q,s));
float r=dot(n,normalize(vec3(.8,-.35,.25))); o=mix(o,mix(base,vec3(1.),.45),smoothstep(.86,.9,r)*.8);
gl_FragColor=vec4(mix(o,vec3(1.),flash),1.); }`;
const toon = ([a, b, c], rim, lo = -0.7, hi = 0.7) =>
  new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      a: { value: col(a) },
      b: { value: col(b) },
      c: { value: col(c) },
      rim: { value: col(rim) },
      lo: { value: lo },
      hi: { value: hi },
      flash: { value: 0 },
    },
  });
// Outline shell. Its depth is pushed back so it can only ever show around the paint, never through it.
const hull = (c, push = 0.3) =>
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { k: { value: col(c) } },
    vertexShader: `void main(){ vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; vec4 q=projectionMatrix*(m-vec4(0.,0.,${push.toFixed(2)},0.)); gl_Position.z=q.z/max(q.w,.0001)*gl_Position.w; }`,
    fragmentShader: 'uniform vec3 k; void main(){ gl_FragColor=vec4(k,1.); }',
  });

function curveOf(d, closed) {
  // SVG centre line -> 3D curve
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  const L = p.getTotalLength(),
    n = 40,
    pts = [];
  for (let i = 0; i < (closed ? n : n + 1); i++) {
    const q = p.getPointAtLength((L * i) / n);
    pts.push(V((q.x - 50) / 100, (70 - q.y) / 100, 0));
  }
  return { curve: new THREE.CatmullRomCurve3(pts, closed), a: pts[0], b: pts.at(-1) };
}
function digitMesh(ch, look = LOOK[ch]) {
  const closed = ch === '0' || ch === '8',
    { curve, a, b } = curveOf(LINES[ch], closed),
    group = new THREE.Group(),
    paint = toon(look.fill, look.rim);
  for (const [r, mat] of [
    [0.155, paint],
    [0.2, hull(C.ink)],
    [0.245, hull(look.halo, 0.5)],
  ]) {
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 72, r, 18, closed), mat));
    if (!closed)
      for (const p of [a, b]) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat);
        s.position.copy(p);
        group.add(s);
      }
    for (const [x, y, len] of DRIPS[ch]) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.24 + (r > 0.16 ? 0.012 : 0), len / 170, 4, 8), mat);
      m.position.set((x - 50) / 100, (70 - y - len / 3.4) / 100 - 0.09, 0.03);
      group.add(m);
    }
  }
  if (ch === '4') {
    const bar = curveOf('M82 88 L20 88');
    for (const [r, mat] of [
      [0.155, paint],
      [0.2, hull(C.ink)],
      [0.245, hull(look.halo, 0.5)],
    ]) {
      const m = new THREE.Mesh(new THREE.TubeGeometry(bar.curve, 8, r, 14), mat);
      m.position.z = 0.02;
      group.add(m);
    }
  }
  if (ch === '6') {
    group.children.forEach((m) => {
      if (m.geometry.type === 'TubeGeometry') {
        const z = m.geometry.attributes.position,
          n = 73,
          ring = 19;
        for (let i = 0; i < n; i++) {
          const k = Math.max(0, i / 72 - 0.8) / 0.2;
          for (let j = 0; j < ring; j++) z.setZ(i * ring + j, z.getZ(i * ring + j) - k * 0.05);
        }
      }
    });
  }
  const root = new THREE.Group();
  root.add(group);
  root.userData = { paint, ch };
  return root;
}
function gloveMesh() {
  const g = new THREE.Group(),
    skin = toon(['#ffffff', '#ffffff', '#dfe6ff'], '#8f9bd0', -0.3, 0.3);
  const tube = (pts, r) => {
    const c = new THREE.CatmullRomCurve3(pts);
    for (const [o, m] of [
      [0, skin],
      [0.04, hull(C.ink)],
    ]) {
      g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 14, r + o, 12), m));
      for (const p of [pts[0], pts.at(-1)]) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(r + o, 12, 10), m);
        s.position.copy(p);
        g.add(s);
      }
    }
  };
  for (const [o, m] of [
    [0, skin],
    [0.04, hull(C.ink)],
  ]) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m);
    p.scale.set(0.3 + o, 0.13 + o, 0.27 + o);
    g.add(p);
  }
  for (let i = 0; i < 4; i++) {
    const z = 0.2 - i * 0.135;
    tube([V(0.18, 0, z), V(0.36, 0.0, z * 1.1), V(0.48 - Math.abs(i - 1.5) * 0.03, 0.1, z * 1.12)], 0.068);
  }
  tube([V(-0.08, 0.02, 0.2), V(0.0, 0.1, 0.36), V(0.1, 0.2, 0.38)], 0.07);
  const cuff = toon([C.yellow, C.yellow, C.orange], '#b34700', -0.2, 0.2);
  for (const [o, m] of [
    [0, cuff],
    [0.04, hull(C.ink)],
  ]) {
    const c = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.08 + o, 10, 22), m);
    c.rotation.y = Math.PI / 2;
    c.position.x = -0.32;
    g.add(c);
  }
  const root = new THREE.Group();
  root.add(g);
  return root;
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.quality = 1; // lowered when a phone cannot keep up
    const r = (this.r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }));
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.setClearColor(0, 0);
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(FOV, 1, 0.02, 80);
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
    });
    this.d = { six: digitMesh('6'), seven: digitMesh('7'), a: digitMesh('2'), b: digitMesh('0'), c: digitMesh('2') };
    this.year = [this.d.a, this.d.b, this.d.c];
    this.gl = gloveMesh();
    this.gr = gloveMesh();
    this.bits = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.6, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      200,
    );
    this.tint('six');
    this.blobs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 14, 10),
      toon(['#ff7fb7', C.pink, '#e0126c'], '#8a0a48', -1, 1),
      22,
    );
    this.streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 40);
    for (let i = 0; i < 40; i++) this.streaks.setColorAt(i, col([C.yellow, C.white, C.orange, C.cyan][i % 4]));
    for (const m of [this.bits, this.blobs, this.streaks]) m.frustumCulled = false;
    // Flames: fat drops that rise off a digit. One set for the 6, one for the 7.
    this.fires = [0, 1].map(() => {
      const f = new THREE.InstancedMesh(
        new THREE.LatheGeometry(
          [
            [0, -1],
            [0.55, -0.8],
            [0.8, -0.35],
            [0.72, 0.2],
            [0.42, 0.95],
            [0.16, 1.7],
            [0, 2.4],
          ].map(([x, y]) => new THREE.Vector2(x, y)),
          12,
        ),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
        34,
      );
      for (let i = 0; i < 34; i++) f.setColorAt(i, col([C.yellow, C.orange, C.pink][i % 3]));
      f.frustumCulled = false;
      return f;
    });
    this.badge = this.makeGlow([C.pink, C.orange, C.yellow], C.cyan);
    this.scene.add(this.badge, ...this.fires, ...Object.values(this.d), this.gl, this.gr, this.bits, this.blobs, this.streaks);
    this.M = new THREE.Matrix4();
    this.Q = new THREE.Quaternion();
    this.E = new THREE.Euler();
    this.cw = this.ch = 0;
    this.hide();
  }
  /** Confetti takes the attacker's colours. */
  tint(who) {
    if (this.who === who) return;
    this.who = who;
    const cols =
      who === 'six' ? [C.yellow, C.orange, C.white] : who === 'seven' ? [C.cyan, C.white, C.yellow] : [C.pink, C.yellow, C.white];
    for (let i = 0; i < 200; i++) this.bits.setColorAt(i, col(cols[i % 3]));
    this.bits.instanceColor.needsUpdate = true;
  }
  dispose() {
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
    });
    this.r.dispose();
    this.r.forceContextLoss();
  }
  hide() {
    for (const o of this.scene.children) o.visible = false;
  }
  resize(w, h) {
    w = Math.round(w);
    h = Math.round(h);
    if (w !== this.cw || h !== this.ch) {
      this.cw = w;
      this.ch = h;
      this.r.setSize(w, h, false);
    }
  }
  put(o, x, y, z, s = 1, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, flash = 0 } = {}) {
    o.visible = s > 0.001;
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.scale.set(s * sx, s * sy, s * sz);
    const p = o.userData.paint;
    if (p) p.uniforms.flash.value = flash;
  }
  inst(mesh, i, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    this.Q.setFromEuler(this.E.set(rx, ry, rz));
    this.M.compose(V(x, y, z), this.Q, V(sx, sy, sz));
    mesh.setMatrixAt(i, this.M);
  }
  /** Badge behind the king's 67: a fat cartoon burst in flat layers with an ink edge, painted like the digits. */
  makeGlow(cols, halo) {
    const root = new THREE.Group(),
      pl = new THREE.PlaneGeometry(1, 1),
      N = 11,
      R = 236;
    const shape = (g, k, seed) => {
      const r = rng(seed),
        p = [];
      for (let i = 0; i < N * 2; i++) {
        const a = (i / (N * 2)) * 6.2832,
          d = R * k * (i % 2 ? 0.74 : 0.94 + r() * 0.12);
        p.push([Math.cos(a) * d, Math.sin(a) * d]);
      }
      g.beginPath();
      p.forEach((q, i) => {
        const n = p[(i + 1) % p.length],
          m = [(q[0] + n[0]) / 2, (q[1] + n[1]) / 2];
        if (i) g.quadraticCurveTo(q[0], q[1], m[0], m[1]);
        else g.moveTo(m[0], m[1]);
      });
      g.quadraticCurveTo(p[0][0], p[0][1], (p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2);
      g.closePath();
    };
    const pic = (c, edge) => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 576;
      const g = cv.getContext('2d');
      g.translate(288, 288);
      g.lineJoin = 'round';
      shape(g, 1, 5);
      if (edge) {
        g.strokeStyle = halo;
        g.lineWidth = 58;
        g.stroke();
        g.strokeStyle = C.ink;
        g.lineWidth = 32;
        g.stroke();
      }
      g.fillStyle = c;
      g.fill();
      return new THREE.CanvasTexture(cv);
    };
    root.userData.parts = cols.map((c, i) => {
      const o = new THREE.Mesh(pl, new THREE.MeshBasicMaterial({ map: pic(c, !i), transparent: true, depthWrite: false }));
      o.renderOrder = i;
      root.add(o);
      return o;
    });
    return root;
  }
  glow(x, y, s, e, t) {
    const o = this.badge;
    o.visible = true;
    o.position.set(x, y, -0.75);
    o.userData.parts.forEach((m, n) => {
      const on = outCubic(clamp((e - [0.12, 0.36, 0.66][n]) / 0.16)),
        wob = calm ? 0 : Math.sin(t * (6 + n * 2) + n) * 0.02;
      m.visible = on > 0.01;
      m.scale.setScalar(s * on * ([1.95, 1.62, 1.3][n] + e * [0.75, 0.6, 0.45][n]) * (1 + wob));
      m.rotation.z = calm ? 0 : t * 0.35 + n * 0.29;
    });
  }
  flame(x, y, z, s, e, t, who = 0) {
    const f = this.fires[who];
    f.visible = e > 0.03;
    if (!f.visible) return;
    const r = rng(who ? 11 : 6),
      n = Math.round(10 + e * 24);
    for (let i = 0; i < 34; i++) {
      const a = (r() * 2 - 1) * 1.45,
        life = (t * (1.1 + r()) + r()) % 1,
        d = s * (0.5 + r() * 0.14) * (1 - life * 0.45),
        q = i < n ? s * 0.13 * Math.sin(Math.min(1, life * 1.15 + 0.12) * 3.1) * (0.55 + e * 0.6) : 0;
      this.inst(
        f,
        i,
        x + Math.sin(a) * d,
        y - s * 0.5 * Math.cos(a) + life * s * (0.9 + e * 0.5),
        z - s * (0.22 + r() * 0.12),
        q,
        q * 1.5,
        q * 0.6,
        0,
        0,
        -Math.sin(a) * 0.25,
      );
    }
    f.instanceMatrix.needsUpdate = true;
  }
  burst(t, x, y, z, power, seed, who = 'six', count = 90) {
    this.tint(who);
    this.bits.visible = t >= 0 && t < 5;
    if (!this.bits.visible) return;
    const r = rng(seed),
      k = 1 - Math.exp(-t * 2.4);
    this.bits.count = count;
    for (let i = 0; i < count; i++) {
      const a = r() * 6.28,
        b = Math.acos(2 * r() - 1),
        v = power * (0.35 + r()),
        sp = (r() - 0.5) * 18,
        s = 0.05 + r() * 0.08;
      this.inst(
        this.bits,
        i,
        x + Math.sin(b) * Math.cos(a) * v * k,
        y + Math.cos(b) * v * k + 0.5 * k - 0.42 * t * t * (0.6 + r() * 0.6),
        z + Math.sin(b) * Math.sin(a) * v * k,
        s,
        s,
        s,
        sp * t,
        sp * t * 0.7,
        a,
      );
    }
    this.bits.instanceMatrix.needsUpdate = true;
  }
  look({ az = 0, el = 0, dist, x = 0, y = 0, z = 0, roll = 0 }) {
    const c = this.cam;
    c.position.set(x + Math.sin(az) * Math.cos(el) * dist, y + Math.sin(el) * dist, z + Math.cos(az) * Math.cos(el) * dist);
    c.up.set(Math.sin(roll), Math.cos(roll), 0);
    c.lookAt(x, y, z);
  }
  /** W,H: the frame that fov is fitted to. view: a larger rectangle to actually draw, in the same units. */
  frame(W, H, view, res) {
    const v = view ?? { x: 0, y: 0, w: W, h: H },
      dpr = globalThis.devicePixelRatio || 1;
    res ??= view ? Math.min(2, 1500 / Math.max(v.w, v.h)) : Math.min(1.6, 1500 / Math.max(W, H), Math.max(1, Math.min(2, dpr)));
    const k = this.quality * res;
    this.resize(v.w * k, v.h * k);
    const c = this.cam;
    c.aspect = W / H;
    c.setViewOffset(W, H, v.x, v.y, v.w, v.h);
    c.updateProjectionMatrix();
  }
  /** Builds every shader now, so the first flame or burst does not make the round hiccup. */
  warm() {
    if (!this.lost) this.r.compile(this.scene, this.cam);
  }
  render() {
    this.r.render(this.scene, this.cam);
  }
  blit(g, W, H, view) {
    const v = view ?? { x: 0, y: 0, w: W, h: H };
    g.drawImage(this.canvas, v.x, v.y, v.w, v.h);
  }

  // ---- play: digits ride the hands
  base(W, H) {
    return Math.max(4.95 / (2 * TAN * (W / H)), 3.3 / (2 * TAN));
  }
  world(p, W, H, B) {
    const k = (2 * TAN * B) / H;
    return { x: (p.x - W / 2) * k, y: (H / 2 - p.y) * k, k };
  }
  hands(L, R, size, W, H, { energy, t, pulse, spin, view }) {
    this.hide();
    this.frame(W, H, view);
    const B = this.base(W, H);
    this.look({ dist: B });
    const a = this.world({ x: L.x, y: L.y - size * 0.55 }, W, H, B),
      b = this.world({ x: R.x, y: R.y - size * 0.55 }, W, H, B),
      s = (size * a.k) / TALL,
      j = !calm && energy > 0.7 ? Math.sin(t * 70) * 0.02 * s : 0,
      k = s * (1 + pulse * 0.14);
    this.put(this.d.six, a.x + j, a.y, 0, k * (1 + energy * 0.08), { ry: 0.25 + spin[0], rz: 0.06, rx: 0.08 });
    this.put(this.d.seven, b.x - j, b.y, 0, k * (1 + energy * 0.08), { ry: -0.25 + spin[1], rz: -0.06, rx: 0.08 });
    this.flame(a.x, a.y, 0, s, energy, t, 0);
    this.flame(b.x, b.y, 0, s, energy, t, 1);
    this.render();
  }

  // ---- finale: a fighting-game super with a real camera
  finale(t, W, H, st) {
    this.hide();
    this.frame(W, H, st.view);
    const B = this.base(W, H),
      d = this.d,
      s0 = st.size,
      m = (p) => this.world({ x: p.x, y: p.y - s0 * 0.55 }, W, H, B);
    const L = m(st.L),
      R = m(st.R),
      h0 = (s0 * L.k) / TALL,
      dir = Math.sign(R.x - L.x) || 1,
      slot = (i) => (i - 1.5) * GAP - 0.03;
    const back = V(L.x - dir * 0.45, L.y - 0.1, 0.1),
      hit = V(R.x - dir * 0.62, R.y, 0.05),
      s3 = slot(3),
      sky = V(dir * 2.2, 3.4, -5);
    // camera track: [time, az, el, dist, x, y, z, roll]
    const cx = (hit.x + R.x) / 2,
      K = [
        [0, 0, 0, 1, 0, 0, 0, 0],
        [0.42, -0.62 * dir, 0.1, 0.62, L.x * 0.75, L.y, 0, -0.1],
        [F.dash, -0.66 * dir, 0.08, 0.58, L.x * 0.7, L.y, 0, -0.11],
        [F.hit1, -0.35 * dir, -0.02, 0.5, cx, R.y, 0, 0.04],
        [F.go1 - 0.03, 0.85 * dir, -0.2, 0.46, cx, R.y, 0, 0.14],
        [F.go1 + 0.3, 0.5 * dir, -0.42, 0.74, cx * 0.6, R.y * 0.5 + 0.7, -0.6, 0.06],
        [F.d1, -0.55, -0.3, 0.7, slot(0) * 0.6, 0, 0, -0.08],
        [F.land, 0.42, -0.24, 0.84, 0.5, 0.05, 0, 0.05],
        [F.glint, 0.06, 0.04, 1.02, 0, 0, 0, 0],
        [F.comet, 0, 0.06, 1.05, 0.1, 0.05, 0, 0.02],
        [F.hit2, 0.2, 0.02, 0.66, s3 * 0.7, 0, 0, -0.05],
        [F.go2 - 0.03, 0.78, 0.14, 0.52, s3, 0.02, 0, -0.16],
        [F.go2 + 0.3, 0.3, 0.05, 1.22, 0.1, 0, 0, 0.05],
        [F.go2 + 0.75, 0, 0, 1, 0, 0, 0, 0],
      ];
    let c;
    if (t >= K.at(-1)[0]) {
      const u = t - K.at(-1)[0];
      c = [
        0,
        calm ? 0 : Math.sin(u * 0.9) * 0.3,
        Math.sin(u * 0.7) * 0.06,
        1 - Math.min(0.03, u * 0.01),
        0,
        0,
        0,
        Math.sin(u * 0.9) * 0.025,
      ];
    } else {
      let i = 0;
      while (K[i + 1][0] <= t) i++;
      const q = smooth((t - K[i][0]) / (K[i + 1][0] - K[i][0]));
      c = K[i].map((v, n) => lerp(v, K[i + 1][n], q));
    }
    if (calm) c = [0, 0, 0, 1, 0, 0, 0, 0];
    this.look({ az: c[1], el: c[2], dist: c[3] * B, x: c[4], y: c[5], z: c[6], roll: c[7] });

    if (t < F.hit1) {
      const w = outCubic(seg(t, 0, 0.42)),
        S = lerp(h0, 1, w);
      this.put(d.seven, R.x, R.y, 0, S * 0.95, { ry: -0.25 * (1 - w), rz: -0.06 + (calm ? 0 : Math.sin(t * 60) * 0.04 * w) });
      if (t < F.dash) {
        const x = lerp(L.x, back.x, w) + (calm ? 0 : Math.sin(t * 90) * 0.03 * w),
          y = lerp(L.y, back.y, w);
        this.put(d.six, x, y, 0.1 * w, S, {
          ry: 0.25 * (1 - w) + w * 0.5 * dir,
          rz: 0.06 + 0.35 * dir * w,
          sx: 1 + w * 0.14,
          sy: 1 - w * 0.14,
          flash: t > 0.4 ? 0.65 : 0,
        });
        this.flame(x, y, 0, S * 1.15, 1, t);
      } else {
        const q = inCubic(seg(t, F.dash, F.hit1));
        this.put(d.six, lerp(back.x, hit.x, q), lerp(back.y, hit.y, q), 0.08, 1.05, { rz: -0.35 * dir, sx: 1.5, sy: 0.74 });
      }
      this.speed(t, L, dir, seg(t, 0.3, F.dash));
    } else if (t < F.go1) {
      // bullet time
      const j = calm ? 0 : Math.sin(t * 160) * 0.03 * (1 - seg(t, F.hit1, F.go1)),
        u = t - F.hit1;
      this.put(d.seven, R.x + dir * (0.12 + u * 0.12) + j, R.y + u * 0.08, 0, 0.96, {
        rz: -0.35 * dir - u * 0.2,
        ry: 0.3 * dir,
        sx: 0.74,
        sy: 1.12,
        flash: 0.75 * (1 - seg(t, F.hit1, F.hit1 + 0.14)),
      });
      this.put(d.six, hit.x, hit.y, 0.05, 1.1, { rz: -0.18 * dir, ry: 0.35 * dir, sx: 1.06 });
      this.speed(t, L, dir, 1 - seg(t, F.hit1, F.hit1 + 0.4));
    } else if (t < F.hit2) {
      const u = t - F.go1,
        k = seg(t, F.go1, F.d1);
      if (k < 1) {
        const e = outCubic(k);
        this.put(d.seven, lerp(R.x, sky.x, e), lerp(R.y, sky.y, e), lerp(0, sky.z, e), 0.95 * (1 - k * 0.5), {
          rz: -u * 17 * dir,
          ry: u * 9,
        });
      }
      this.burst(u, cx, R.y, 0, 2.6, 61);
      [F.d1, F.d2, F.d3].forEach((at, i) => {
        const f = seg(t, at - 0.16, at);
        if (f <= 0) return;
        const q = f === 1 ? spring(t - at) * 0.2 : -0.15;
        this.put(this.year[i], slot(i), lerp(4, 0, inCubic(f)) - Math.max(0, q) * 0.5, 0, 1, {
          sx: 1 + q,
          sy: 1 - q,
          rx: (1 - f) * 1.2,
        });
      });
      const hop = seg(t, F.d3 - 0.25, F.land),
        q = t >= F.land ? spring(t - F.land) * 0.24 : 0,
        wary = seg(t, F.glint, F.glint + 0.14);
      this.put(
        d.six,
        lerp(hit.x, s3, smooth(hop)),
        lerp(hit.y, 0, hop) + Math.sin(hop * Math.PI) * 1.5 - q * 0.3,
        0.05,
        lerp(1.1, 1, hop),
        { rz: -hop * 6.283 * dir + wary * 0.16, ry: wary * -0.4, sx: 1 + q, sy: 1 - q },
      );
      if (hop < 1) this.flame(lerp(hit.x, s3, smooth(hop)), lerp(hit.y, 0, hop) + Math.sin(hop * Math.PI) * 1.5, 0, 1, 0.7, t);
      if (t > F.comet) {
        const f = seg(t, F.comet, F.hit2),
          e = f * f,
          p = V(1.1, 0.9, 0.35).applyMatrix4(this.cam.matrixWorld);
        this.cam.updateMatrixWorld();
        this.put(d.seven, lerp(p.x, s3 + 0.35, e), lerp(p.y, 0.3, e), lerp(p.z, 0.35, e), 1.12, {
          rx: -0.9 * (1 - e),
          rz: -0.5,
          ry: (1 - f) * 7,
          sy: 1.15,
        });
      } // comes from behind the camera
    } else {
      const froze = t < F.go2,
        u = t - F.go2,
        v = t - F.hit2;
      this.year.forEach((o, i) => {
        const q = froze ? 0 : spring(u - (2 - i) * 0.05, 20, 5) * 0.2,
          bob = (i < 2 ? st.bobL : st.bobR) ?? 0;
        this.put(o, slot(i), q - clamp(bob * 1.4, -0.4, 0.4), 0, 1, {
          rz: froze ? 0.05 : -q * 0.4,
          sy: 1 + q,
          ry: froze ? 0.1 : calm ? 0 : Math.sin(u * 2.2 - i * 0.6) * 0.16 * seg(u, 0.6, 1),
        });
      });
      if (froze) {
        const j = calm ? 0 : Math.sin(t * 170) * 0.03 * (1 - seg(t, F.hit2, F.go2)),
          sl = v * 0.16;
        this.put(d.six, s3 - 0.12 - sl + j, -0.2 - sl * 0.4, 0.05 + sl, 1, {
          rz: 0.45,
          sx: 1.22,
          sy: 0.72,
          flash: 0.75 * (1 - seg(t, F.hit2, F.hit2 + 0.14)),
        });
        this.put(d.seven, s3 + 0.36 - sl * 0.4, 0.36 - sl * 0.4, 0.4 - sl * 0.4, 1.12, { rz: -0.45, rx: -0.2 });
      } else {
        const q = spring(u, 18, 4.5) * 0.35,
          back2 = outCubic(seg(u, 0, 0.16));
        this.put(
          d.seven,
          lerp(s3 + 0.3, s3 + 0.1, back2),
          lerp(0.3, 0, back2) - clamp((st.bobR ?? 0) * 1.4, -0.4, 0.4),
          lerp(0.36, 0.12, back2),
          1.2 + q * 0.7,
          {
            rz: -0.45 * (1 - back2),
            ry: calm ? 0 : (1 - outCubic(seg(u, 0, 0.7))) * 6.283 + Math.sin(u * 2.2 - 1.8) * 0.16 * seg(u, 0.7, 1.1),
            sx: 1 + q * 0.4,
            sy: 1 - q * 0.4,
          },
        );
        const f = seg(u, 0, 0.7);
        if (f < 1) {
          const p = V(-0.75, -0.55, 0.6).applyMatrix4(this.cam.matrixWorld);
          this.put(d.six, lerp(s3 - 0.2, p.x, f), lerp(-0.2, p.y, f) + Math.sin(f * Math.PI) * 1.1, lerp(0.1, p.z, f * f), 1, {
            rz: u * 13,
            rx: u * 7,
          });
        } // tumbles past the lens
        this.burst(u, s3, 0, 0.1, 4.2, 67, 'seven', 110);
      }
    }
    this.render();
  }
  speed(t, L, dir, a) {
    this.streaks.visible = a > 0.02 && !calm;
    if (!this.streaks.visible) return;
    const r = rng(12);
    for (let i = 0; i < 40; i++) {
      const ang = r() * 6.28,
        d = 0.9 + r() * 1.8,
        k = (t * (2 + r() * 2) + r()) % 1,
        w = 0.012 + r() * 0.02;
      this.inst(this.streaks, i, L.x + dir * (k * 9 - 3.5), L.y + Math.sin(ang) * d, Math.cos(ang) * d, (0.6 + r()) * a, w, w);
    }
    this.streaks.instanceMatrix.needsUpdate = true;
  }

  // ---- home: pull back through the hole of the 6, then hang out with the juggling 67
  initHome() {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 1024;
    const g = c.getContext('2d');
    wall(g, 2048, 1024, 11, true);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
    tex.repeat.set(5, 5);
    tex.offset.set(0, 0);
    tex.anisotropy = 4;
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(70, 35), new THREE.MeshBasicMaterial({ map: tex }));
    const b = document.createElement('canvas');
    b.width = b.height = 1024;
    splat(b.getContext('2d'), 512, 512, 1024, '#6a22f0', 2, 0.4);
    const bt = new THREE.CanvasTexture(b);
    const blot = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), new THREE.MeshBasicMaterial({ map: bt, transparent: true }));
    blot.position.set(0, 0, 0.02);
    this.wall.add(blot);
    this.scene.add(this.wall);
  }
  /** a: seconds since entry; scroll: pages scrolled; px,py: pointer -1..1; dive: 0..1 leaving; rect: where the 67 sits. */
  home(a, t, { W, H, rect, scroll, px, py, dive, poke, beat, throne, slide = 0, nudge = 9 }) {
    if (!this.wall) this.initHome();
    this.hide();
    this.wall.visible = true;
    this.wall.position.set(0, 0, -1.7);
    const s1 = smooth(clamp(scroll)),
      s2 = smooth(clamp(scroll - 1)),
      s3 = smooth(clamp(scroll - 2)),
      s4 = smooth(clamp(scroll - 3)); // four shots down the page
    const v = { x: lerp(W / 2 - (rect.x ?? W / 2), 0, s1), y: H / 2 - lerp(rect.y, H * 0.42, s1) + slide, w: W, h: H },
      res = Math.min(1.75, globalThis.devicePixelRatio || 1, 1900 / Math.max(W, H));
    this.frame(W, H, v, res);
    const wide = W > H,
      D = Math.max(2.75 / (2 * TAN * (rect.h / H)), 3.05 / (2 * TAN * (Math.min(rect.w ?? W, W, H * 1.5) / H)));
    const S = [
      [0, 0.03, 1, 0, 0, 0],
      [-0.62, 0.62, wide ? 1 : 0.84, 0, -0.1, -0.1],
      [0.7, -0.14, 0.9, 0, 0, 0.09],
      [-0.42, -0.06, 1, 0.15, 0.2, -0.05],
      [0, 0.1, 1.1, 0, 7, 0],
    ];
    let q0 = S[0];
    [s1, s2, s3, s4].forEach((k, i) => {
      q0 = q0.map((n, m) => lerp(n, S[i + 1][m], k));
    });
    this.dark(lerp(1, 0.55, s4));
    const turn = q0[0] * 0.75; // digits turn with the lens, so 6 and 7 always read as 6 and 7
    const amp = 1 + (s2 - s3) * 1.1,
      swing = (calm ? 0.35 : Math.sin(t * beat)) * amp * (1 - s3),
      y6 = -swing * 0.22,
      y7 = swing * 0.22,
      X = 0.6,
      hop = poke * Math.sin(poke * Math.PI);
    const spin6 = poke < 1 ? outCubic(poke) * 6.283 : 0,
      lift = (s1 - s2) * (wide ? 0.45 : 0.8),
      small = 1.12 - (s1 - s2) * 0.3;
    // shot 4 is scrubbed by the scroll itself: charge, hit, launch
    const hitK = clamp((scroll - 2.55) / 0.6),
      charge = clamp(hitK / 0.45),
      lunge = inCubic(clamp((hitK - 0.45) / 0.12)),
      fly = clamp((hitK - 0.55) / 0.45),
      sink = s3 * 5;
    if (s4 < 0.6)
      this.put(
        this.d.six,
        -X - charge * 0.45 * (1 - lunge) + lunge * 0.7,
        0.32 + y6 + hop * 0.6 + lift,
        0.02 + lunge * 0.1,
        small,
        {
          ry: turn + 0.2 + spin6 + swing * 0.12,
          rz: 0.06 + swing * 0.07 + charge * (1 - lunge) * 0.3 - lunge * 0.25 * (1 - fly),
          sx: 1 + lunge * (1 - fly) * 0.25,
        },
      );
    if (fly < 1 && s4 < 0.6)
      this.put(this.d.seven, X + fly * 3.2, 0.32 + y7 + hop * 0.6 + lift + fly * 2.6, fly * 1.5, small, {
        ry: turn - 0.2 - spin6 + swing * 0.12 + fly * 7,
        rz: -0.06 + swing * 0.07 - fly * 11,
      });
    if (s4 < 0.6)
      this.flame(-X - charge * 0.45 * (1 - lunge) + lunge * 0.7, 0.32, 0, 1.12, s3 > 0.5 ? charge * (1 - fly * 0.6) : 0, t);
    if (fly > 0 && s4 < 0.6) this.burst(fly * 0.9, 0.3, 0.4, 0.1, 2.4, 61);
    if (sink < 4.9) {
      this.put(this.gl, -X, -0.72 + y6 * 1.25 - sink, 0.05, 1.12, { ry: 0.25, rx: 0.25 });
      this.put(this.gr, X, -0.72 + y7 * 1.25 - sink, 0.05, 1.12, { ry: Math.PI - 0.25, rx: -0.25 });
    }
    if (throne && s4 > 0.3) {
      this.bust(throne, 0, wide ? 6.72 : throne === 'king' ? 6.74 : 6.6, wide ? 0.72 : throne === 'king' ? 0.94 : 0.9, t, nudge);
    }
    this.drift(a, t, 1 - s4);
    // Camera
    const hole = V(-X + 0.02, 0.32 + y6 - 0.22, 0);
    let c;
    const rest = {
      az: q0[0] + px * 0.24 + (calm ? 0 : Math.sin(t * 0.5) * 0.09),
      el: q0[1] - py * 0.12,
      dist: D * q0[2],
      x: q0[3],
      y: q0[4],
      z: 0,
      roll: q0[5],
    };
    const T1 = 0.7,
      T2 = 2.0;
    if (calm || a >= T2) c = rest;
    else if (a < T1) {
      const k = a / T1,
        q = k * k;
      c = { az: 0, el: 0, dist: lerp(0.35, 1.9, q), x: hole.x, y: hole.y, z: -1.25, roll: lerp(-1.7, -0.5, q) };
    } else {
      const q = outCubic((a - T1) / (T2 - T1)),
        q2 = smooth((a - T1) / (T2 - T1));
      c = {
        az: lerp(0, rest.az, q2) + Math.sin(q2 * Math.PI) * 0.95,
        el: lerp(0, rest.el, q2) + Math.sin(q2 * Math.PI) * -0.22,
        dist: lerp(1.9, rest.dist, q),
        x: lerp(hole.x, rest.x, q2),
        y: lerp(hole.y, rest.y, q2),
        z: lerp(-1.25, 0, q2),
        roll: lerp(-0.5, rest.roll, q),
      };
    }
    if (dive > 0) {
      const q = dive ** 3;
      c = { ...c, dist: lerp(c.dist, 0.25, q), x: lerp(c.x, X * 0.1, q), roll: c.roll + q * 1.6 };
    }
    this.look(c);
    this.render();
  }
  dark(k) {
    this.wall.material.color.setScalar(k);
    this.wall.children[0].material.color.setScalar(k);
  }
  drift(a, t, k = 1) {
    // a few paint drops, kept off the middle
    this.blobs.visible = k > 0.05;
    const r = rng(5),
      out = (1 - Math.exp(-Math.max(0, a - 0.9) * 3)) * k;
    this.blobs.count = 9;
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? 1 : -1,
        x = side * (1.75 + r() * 2.4),
        y = (r() - 0.5) * 3.4,
        z = -1.2 + r() * 2.6,
        s = (0.04 + r() * r() * 0.13) * out;
      this.inst(this.blobs, i, x * out, y * out + (calm ? 0 : Math.sin(t * (0.5 + r()) + i) * 0.12), z, s, s, s);
    }
    this.blobs.instanceMatrix.needsUpdate = true;
  }
  /** Nobody yet: a balloon question mark. Same tube, paint and outlines as the digits. */
  addNobody() {
    const look = { fill: ['#e9d8ff', '#a06bff', '#5a22e0'], rim: '#32109a', halo: C.lime },
      g = digitMesh('?', look);
    for (const [r, m] of [
      [0.16, toon(look.fill, look.rim)],
      [0.205, hull(C.ink)],
      [0.25, hull(look.halo, 0.5)],
    ]) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), m);
      d.position.set(0, -0.6, 0.02);
      g.add(d);
    }
    this.scene.add(g);
    return g;
  }
  bust(kind, x, y, k, t, nudge = 9) {
    const beat = calm ? 0 : Math.sin(t * 5.2),
      sway = calm ? 0 : Math.sin(t * 1.4);
    this.crown ??= this.addCrown();
    if (kind === 'king') {
      // the crown sits on 67 itself, held up by the winner's hands
      const a = beat * 0.07 * k;
      this.put(this.d.six, x - 0.47 * k, y - 0.02 * k + a, 0, k, { ry: 0.22 + sway * 0.12, rz: 0.1 });
      this.put(this.d.seven, x + 0.5 * k, y - 0.02 * k - a, 0, k, { ry: -0.22 + sway * 0.12, rz: -0.1 });
      this.put(this.gl, x - 0.62 * k, y - 0.98 * k + a * 1.2, 0.05, k, { ry: 0.25, rx: 0.25 });
      this.put(this.gr, x + 0.62 * k, y - 0.98 * k - a * 1.2, 0.05, k, { ry: Math.PI - 0.25, rx: -0.25 });
      this.put(this.crown, x, y + 0.84 * k + Math.abs(beat) * 0.05 * k, 0.1, 1.5 * k, {
        ry: sway * 0.5,
        rz: sway * 0.05,
        rx: 0.12,
      });
      this.glow(x, y + 0.05 * k, 1.3 * k, 0.5, t);
      return;
    }
    const n = nudge / 1.9,
      sw = n > 0 && n < 1 ? Math.sin(n * Math.PI * 4) * Math.sin(n * Math.PI) ** 0.6 * (calm ? 0.4 : 1) : 0,
      d = sw * 0.17 * k; // a tap: two easy 67 swings, then still
    const b = (this.nobody ??= this.addNobody()),
      hup = beat * 0.03 * k; // both hands level, pointing outward and about 18 degrees toward the viewer
    this.put(b, x, y + 0.08 * k + hup, 0, 1.12 * k, { ry: sway * 0.22, rz: -sway * 0.05 + sw * 0.13 });
    this.put(this.gl, x - 0.86 * k, y - 0.5 * k + hup + d, 0.05, 0.95 * k, { ry: Math.PI + 0.32, rx: 0.3 });
    this.put(this.gr, x + 0.86 * k, y - 0.5 * k + hup - d, 0.05, 0.95 * k, { ry: -0.32, rx: 0.3, sz: -1 });
    this.put(this.crown, x - sw * 0.14 * k, y + 1.05 * k + sway * 0.05, 0, 1.05 * k, { ry: t * 0.9, rz: sway * 0.1 + sw * 0.16 });
  }
  addCrown() {
    const g = new THREE.Group(),
      gold = toon(GOLD.fill, GOLD.rim, -0.15, 0.45);
    for (const [o, m] of [
      [0, gold],
      [0.035, hull(C.ink)],
      [0.07, hull(C.pink, 0.5)],
    ]) {
      const b = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07 + o, 10, 28), m);
      b.rotation.x = Math.PI / 2;
      g.add(b);
      for (let i = 0; i < 5; i++) {
        const an = (i / 5) * 6.283,
          c = new THREE.Mesh(new THREE.ConeGeometry(0.13 + o * 1.3, 0.36 + o * 2, 12), m);
        c.position.set(Math.cos(an) * 0.29, 0.2, Math.sin(an) * 0.29);
        g.add(c);
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.055 + o, 10, 8), m);
        p.position.set(Math.cos(an) * 0.29, 0.4, Math.sin(an) * 0.29);
        g.add(p);
      }
    }
    this.scene.add(g);
    return g;
  }
  /** Result, making and share screens: same wall, one camera pose each. */
  room(kind, a, t, { W, H, rect, n = 0, p = 0, px = 0, py = 0 }) {
    if (!this.wall) this.initHome();
    this.hide();
    this.wall.visible = true;
    this.wall.position.set(0, 0, -1.7);
    this.dark(0.8);
    this.wall.children[0].visible = kind !== 'ready';
    const res = Math.min(kind === 'making' ? 1 : 1.75, globalThis.devicePixelRatio || 1, 1900 / Math.max(W, H));
    this.frame(W, H, { x: 0, y: H / 2 - (rect?.y ?? H / 2), w: W, h: H }, res);
    const str = String(n),
      gap = 0.98,
      tall = rect ? rect.h / H : 1,
      need = kind === 'making' ? 1.55 : Math.max(2.1, (str.length * gap + 0.5) / (Math.min(W, 620) / rect?.h || 1)),
      D = kind === 'ready' ? 6 : need / (2 * TAN * tall);
    const POSE = { result: [0.16, -0.1, 0.02], making: [-0.12, 0.05, 0.05], ready: [0, 0.05, 0] }[kind],
      k = outCubic(clamp(a / 0.9)),
      sway = calm ? 0 : Math.sin(t * 0.6) * 0.08;
    if (kind === 'result') {
      this.nums ??= {};
      const used = {};
      [...str].forEach((ch, i) => {
        const at = 0.35 + i * 0.16,
          f = clamp((a - at) / 0.22);
        if (f <= 0) return;
        const idx = (used[ch] = (used[ch] ?? -1) + 1),
          key = ch + idx;
        if (!this.nums[key]) {
          this.nums[key] = digitMesh(ch, GOLD);
          this.scene.add(this.nums[key]);
        }
        const q = f >= 1 ? spring(a - at - 0.22) * 0.25 : -0.12;
        this.put(
          this.nums[key],
          (i - (str.length - 1) / 2) * gap,
          lerp(3.6, 0, inCubic(f)) + (calm ? 0 : Math.sin(t * 2.6 - i * 0.7) * 0.05 * f),
          0.1,
          1.05,
          { ry: (1 - f) * 5 + POSE[0] * 0.6 + (calm ? 0 : Math.sin(t * 1.5 - i * 0.5) * 0.2), sx: 1 + q, sy: 1 - q },
        );
      });
      const land = 0.57 + (str.length - 1) * 0.16;
      if (a > land) this.burst(a - land, 0, 0, 0, 3.4, 27, 'score', 110);
    }
    if (kind === 'making') {
      const s = lerp(0.62, 1.12, p) * (1 + (calm ? 0 : Math.sin(t * 9) * 0.03 * (0.4 + p)));
      this.put(this.d.six, calm ? 0 : Math.sin(t * 60) * 0.02 * p, 0, 0.2, s, {
        ry: -0.3 + (calm ? 0 : Math.sin(t * 2) * 0.35),
        rz: calm ? 0 : Math.sin(t * 4) * 0.12,
      });
      this.flame(0, 0, 0.2, s, 0.15 + p * 0.85, t);
    }
    this.drift(a + 0.9, t);
    this.look({
      az: lerp(POSE[0] + 1.1, POSE[0], k) + px * 0.16 + sway,
      el: lerp(-0.5, POSE[1], k) - py * 0.08,
      dist: D * lerp(0.55, 1, k),
      roll: lerp(0.4, POSE[2], k),
    });
    this.render();
  }
}
let one;
export function getStage() {
  if (one !== undefined) return one;
  try {
    const c = document.getElementById('three');
    one = new Stage(c);
  } catch (e) {
    console.warn('3D unavailable, using flat art', e);
    one = null;
  }
  return one;
}
