import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SEGMENTS } from './pose.js';
import { boneSamples, skinChunk } from './skin.js';
import { splitSide } from '../scripts/lib.mjs';
import { MeshoptDecoder } from 'meshoptimizer/decoder';

// All structures of a file share one geometry. A small texture holds colour + alpha per structure,
// so hiding, ghosting and highlighting never touch the geometry (about 13 draw calls in total).
const VERT = `
  attribute vec4 p; attribute vec4 n; attribute vec4 si; attribute vec4 sw;
  uniform bool posed; uniform mat4 bones[${SEGMENTS.length}];
  uniform sampler2D table; uniform vec3 origin; uniform float q; uniform int pass;
  varying vec3 vN, vW, vV; varying vec4 vC; flat varying int vId;
  void main() {
    vId = int(p.w + .5);
    vC = texelFetch(table, ivec2(vId % 64, vId / 64), 0);
    bool solid = vC.a > .99;
    if (vC.a < .004 || (pass == 0 && !solid) || (pass == 1 && solid)) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vW = origin + p.xyz * q; vec3 N = n.xyz;
    if (posed) { mat4 B = bones[int(si.x)] * sw.x + bones[int(si.y)] * sw.y + bones[int(si.z)] * sw.z + bones[int(si.w)] * sw.w; vW = (B * vec4(vW, 1.)).xyz; N = mat3(B) * N; }
    vec4 mv = viewMatrix * vec4(vW, 1.);
    vV = mv.xyz; vN = mat3(viewMatrix) * N;
    gl_Position = projectionMatrix * mv;
  }`;
const CLIP = `if (dot(vW, clip.xyz) > clip.w) discard;`;
const FRAG = `
  uniform vec4 clip; varying vec3 vN, vW, vV; varying vec4 vC; flat varying int vId;
  void main() {
    ${CLIP}
    vec3 N = normalize(vN), V = normalize(-vV);
    float inside = gl_FrontFacing ? 1. : .55;
    if (dot(N, V) < 0.) N = -N;
    float key = max(dot(N, normalize(vec3(.35, .55, .75))), 0.), head = max(dot(N, V), 0.);
    float spec = pow(max(dot(N, normalize(V + vec3(.35, .55, .75))), 0.), 28.) * .13;
    vec3 c = pow(vC.rgb, vec3(2.2)) * (.2 + .62 * key + .36 * head) * inside + spec;
    float a = vC.a > .99 ? 1. : vC.a * (1.6 - head);
    gl_FragColor = vec4(pow(c, vec3(1. / 2.2)), a);
  }`;
const PICK = `
  uniform vec4 clip; varying vec3 vN, vW, vV; varying vec4 vC; flat varying int vId;
  void main() { ${CLIP} int i = vId + 1; gl_FragColor = vec4(float(i & 255) / 255., float(i >> 8) / 255., 0., 1.); }`;

export class Viewer {
  constructor(canvas, manifest) {
    this.m = manifest;
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; // the shader already writes display colours
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 10, 12000);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: .12, minDistance: 25, maxDistance: 6000, zoomToCursor: true });
    this.controls.addEventListener('change', () => this.invalidate());
    const rows = Math.ceil(manifest.structures.length / 64);
    this.table = new THREE.DataTexture(new Uint8Array(64 * rows * 4), 64, rows);
    const uniforms = { table: { value: this.table }, origin: { value: new THREE.Vector3(...manifest.origin) }, q: { value: manifest.q }, clip: { value: new THREE.Vector4(0, 0, 0, 1) } };
    uniforms.posed = { value: false }; uniforms.bones = { value: new Float32Array(16 * SEGMENTS.length) }; this.u = uniforms; this.chunks = {};
    this.clip = uniforms.clip.value;
    const mat = (pass, fragmentShader, o) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: { ...uniforms, pass: { value: pass } }, side: THREE.DoubleSide, ...o });
    this.solid = mat(0, FRAG); this.ghost = mat(1, FRAG, { transparent: true });
    this.pickSolid = mat(0, PICK, { blending: THREE.NoBlending }); this.pickGhost = mat(1, PICK, { blending: THREE.NoBlending });
    this.solids = new THREE.Group(); this.ghosts = new THREE.Group(); this.scene.add(this.solids, this.ghosts);
    this.onIdle = () => {};
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize(); this.view('front', null, 0);
    const loop = t => { requestAnimationFrame(loop); this.tick(t); };
    requestAnimationFrame(loop);
  }

  async loadChunk(s, base = 'data/') {
    const res = await fetch(base + s.file);
    if (!res.ok) throw new Error(`${s.file}: HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    await MeshoptDecoder.ready;
    let o = 0;
    const dec = (count, stride, mode, k) => { const out = new Uint8Array(count * stride); MeshoptDecoder.decodeGltfBuffer(out, count, stride, buf.subarray(o, o += s.bytes[k]), mode); return out.buffer; };
    const g = new THREE.BufferGeometry();
    g.setAttribute('p', new THREE.BufferAttribute(new Uint16Array(dec(s.nv, 8, 'ATTRIBUTES', 0)), 4));
    g.setAttribute('n', new THREE.BufferAttribute(new Int8Array(dec(s.nv, 4, 'ATTRIBUTES', 1)), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(dec(s.ni, 4, 'TRIANGLES', 2)), 1));
    for (const [group, material] of [[this.solids, this.solid], [this.ghosts, this.ghost]]) {
      const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; group.add(mesh);
    }
    this.chunks[s.sys] = { g, nv: s.nv }; this.invalidate();
  }

  /** Posing needs the bones and muscles, weighted once on first use. */
  canPose() {
    if (!['skeletal', 'joints', 'muscular', 'zanatomy'].every(k => this.chunks[k])) return false;
    if (!this.skinned) {
      const bases = this.m.structures.map(s => splitSide(s.en).base), arg = k => ({ p: this.chunks[k].g.attributes.p.array, nv: this.chunks[k].nv, m: this.m, bases }), samples = boneSamples(arg('skeletal'));
      for (const k of ['skeletal', 'joints', 'muscular', 'zanatomy']) { const { si, sw } = skinChunk({ ...arg(k), samples }), g = this.chunks[k].g; g.setAttribute('si', new THREE.BufferAttribute(si, 4)); g.setAttribute('sw', new THREE.BufferAttribute(sw, 4, true)); }
      this.skinned = true;
    }
    return true;
  }
  setPose(m) { this.u.posed.value = !!m; if (m) this.u.bones.value.set(m); this.invalidate(); }

  /** paint(id) -> [r, g, b, a] in 0..255; a = 0 hidden, 255 solid, anything between is a ghost. */
  paint(fn) {
    const d = this.table.image.data;
    for (let i = 0; i < this.m.structures.length; i++) d.set(fn(i), i * 4);
    this.table.needsUpdate = true; this.invalidate();
  }

  setClip(axis, t) { // t: 0..1 through the body; axis null = off
    if (!axis) this.clip.set(0, 0, 0, 1);
    else {
      const k = { x: 0, y: 1, z: 2 }[axis], ext = { x: 520, y: 1720, z: 340 }[axis], mid = [0, 860, 95][k];
      this.clip.set(+(k === 0), +(k === 1), +(k === 2), mid + (t - .5) * ext);
    }
    this.invalidate();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.invalidate();
  }
  invalidate() { this.dirty = true; this.idleAt = performance.now() + 180; }

  tick(now) {
    if (this.fly) {
      const k = Math.min(1, (now - this.fly.t0) / this.fly.ms), e = 1 - (1 - k) ** 3;
      this.controls.target.lerpVectors(this.fly.a, this.fly.b, e); 
      this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(
        this.fly.s.radius + (this.fly.e.radius - this.fly.s.radius) * e, this.fly.s.phi + (this.fly.e.phi - this.fly.s.phi) * e, this.fly.s.theta + this.fly.dt * e)));
      if (k === 1) this.fly = null;
      this.invalidate();
    }
    this.controls.update(); this.onFrame?.(now);
    if (this.dirty) { this.dirty = false; this.renderer.render(this.scene, this.camera); }
    if (this.idleAt && now > this.idleAt && !this.fly) { this.idleAt = 0; this.onIdle(); }
  }

  flyTo(center, radius, dir, ms = 650) {
    const cur = this.camera.position.clone().sub(this.controls.target);
    const s = new THREE.Spherical().setFromVector3(cur), d = dir ? new THREE.Vector3(...dir).normalize() : cur.normalize();
    const fit = radius / Math.sin(THREE.MathUtils.degToRad(15)) / Math.min(1, this.camera.aspect);
    const e = new THREE.Spherical().setFromVector3(d.multiplyScalar(Math.max(60, fit))).makeSafe();
    let dt = e.theta - s.theta; dt -= Math.round(dt / (2 * Math.PI)) * 2 * Math.PI;
    this.fly = { t0: performance.now(), ms: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.max(1, ms), a: this.controls.target.clone(), b: new THREE.Vector3(...center), s, e, dt };
    this.invalidate();
  }
  /** Bounding sphere (loose) of several structures. */
  bounds(ids) {
    const S = ids.map(i => this.m.structures[i]), lo = [0, 1, 2].map(k => Math.min(...S.map(s => s.c[k] - s.r))), hi = [0, 1, 2].map(k => Math.max(...S.map(s => s.c[k] + s.r)));
    return { c: lo.map((l, k) => (l + hi[k]) / 2), r: S.length === 1 ? S[0].r : Math.min(Math.hypot(...lo.map((l, k) => hi[k] - l)) / 2 * .8, 900) };
  }
  focus(ids, { dir, pad = 1.25, min = 0 } = {}) { if (ids.length) { const { c, r } = this.bounds(ids); this.flyTo(c, Math.max(min, r * pad), dir); } }
  view(name, ids, ms) {
    const dir = { front: [0, 0, 1], back: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0], top: [0, 1, .01], bottom: [0, -1, .01] }[name];
    const { c, r } = ids?.length ? this.bounds(ids) : { c: [0, 775, 95], r: 960 };
    this.flyTo(c, r * 1.05, dir, ms);
  }

  renderIds(target, withGhosts) {
    const r = this.renderer, swap = (g, m) => g.children.forEach(c => (c.material = m));
    swap(this.solids, this.pickSolid); swap(this.ghosts, this.pickGhost); this.ghosts.visible = withGhosts;
    r.setRenderTarget(target); r.setClearColor(0, 0); r.clear(); r.render(this.scene, this.camera);
    const px = new Uint8Array(target.width * target.height * 4);
    r.readRenderTargetPixels(target, 0, 0, target.width, target.height, px);
    r.setRenderTarget(null); swap(this.solids, this.solid); swap(this.ghosts, this.ghost); this.ghosts.visible = true;
    this.dirty = true;
    return px;
  }
  /** Structure id under a client point, preferring solid structures over ghosts; -1 for none. */
  pick(clientX, clientY) {
    const b = this.canvas.getBoundingClientRect();
    this.one ||= new THREE.WebGLRenderTarget(1, 1);
    this.camera.setViewOffset(b.width, b.height, clientX - b.left, clientY - b.top, 1, 1);
    let id = -1;
    for (const g of [false, true]) { const p = this.renderIds(this.one, g); id = p[0] + p[1] * 256 - 1; if (id >= 0) break; }
    this.camera.clearViewOffset();
    return id;
  }
  /** Solid structures actually visible on screen, largest first, with an on-surface anchor in 0..1. */
  visible() {
    const w = 200, h = Math.max(1, Math.round(w / this.camera.aspect));
    if (this.map?.height !== h) { this.map?.dispose(); this.map = new THREE.WebGLRenderTarget(w, h); }
    const px = this.renderIds(this.map, false), acc = new Map();
    for (let i = 0; i < w * h; i++) {
      const id = px[i * 4] + px[i * 4 + 1] * 256 - 1; if (id < 0) continue;
      let a = acc.get(id); if (!a) acc.set(id, a = { id, n: 0, x: 0, y: 0, pts: [] });
      const x = i % w, y = Math.floor(i / w); a.n++; a.x += x; a.y += y; a.pts.push([x, y]);
    }
    return [...acc.values()].sort((a, b) => b.n - a.n).map(a => {
      const cx = a.x / a.n, cy = a.y / a.n; let best = a.pts[0], bd = Infinity;
      for (const p of a.pts) { const d = (p[0] - cx) ** 2 + (p[1] - cy) ** 2; if (d < bd) { bd = d; best = p; } }
      return { id: a.id, n: a.n, x: (best[0] + .5) / w, y: 1 - (best[1] + .5) / h };
    });
  }
}
