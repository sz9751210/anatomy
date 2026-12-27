import * as THREE from 'three';
import { h } from './util.js';
import { FLOOR, Z0, matrices, mix, point, solve } from './pose.js';

const DIR = { side: [1, .08, .25], front: [.18, .08, 1], back: [.18, .1, -1], quarter: [.8, .15, .8], rear: [.8, .15, -.8], top: [.35, .75, .7] };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const V = p => new THREE.Vector3(p[0], p[1] + FLOOR, p[2] + Z0);

/** Plays an exercise on the atlas body: poses, equipment and numbered watch points. */
export class Demo {
  constructor(app) {
    this.app = app; this.v = app.viewer; this.speed = 1; this.props = new THREE.Group(); this.v.scene.add(this.props);
    this.v.scene.add(new THREE.AmbientLight(0xffffff, 1.5)); const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(600, 1500, 900); this.v.scene.add(l);
    this.dots = h('div', { id: 'dots' }); this.bar = h('div', { id: 'demobar', hidden: true }); document.querySelector('#stage').append(this.dots, this.bar);
    this.v.onFrame = t => this.frame(t);
  }
  start(x) {
    this.stop(); if (!x.demo || !this.v.canPose()) return false;
    this.x = x; this.d = { ...x.demo, watch: x.watch }; this.t = 0; this.last = 0; this.playing = !REDUCED.matches; this.now = solve(this.d.poses[0]); this.build();
    const n = this.d.poses.length; this.solved = this.d.poses.map(p => solve(p));
    this.dots.replaceChildren(...this.d.watch.map((w, i) => h('i', { textContent: i + 1 })));
    const play = h('button', { onclick: () => { this.playing = !this.playing; label(); this.v.invalidate(); } }), label = () => { play.textContent = this.playing ? '暫停' : '播放'; }; label();
    const speed = h('button', { 'aria-label': '播放速度', textContent: '1×', onclick: () => { this.speed = { 1: .5, .5: 1 }[this.speed]; speed.textContent = this.speed === 1 ? '1×' : '½×'; } }); this.speed = 1;
    const step = h('button', { textContent: '起點/終點', onclick: () => { this.playing = false; label(); this.t = this.t === n - 1 ? 0 : n - 1; this.last = 0; this.apply(); } });
    const xray = h('button', { 'aria-pressed': String(!!this.xray), textContent: '透視', title: '讓其他肌肉變透明', onclick: () => { this.xray = !this.xray; xray.setAttribute('aria-pressed', String(this.xray)); this.app.repaint(); } });
    this.phase = h('span', { class: 'phase', 'aria-live': 'off' });
    this.bar.replaceChildren(play, step, speed, xray, this.phase); this.bar.hidden = false; document.body.classList.add('demo');
    this.apply(); this.look(this.d.view, 500); return true;
  }
  stop() { if (!this.x) return; this.x = null; this.v.setPose(null); this.props.clear(); this.moving = []; this.dots.replaceChildren(); this.bar.hidden = true; document.body.classList.remove('demo'); }
  /** Emphasise one watch point; the same one again clears it. Returns the active index or -1. */
  mark(i) { if (!this.x) return -1; const el = this.dots.children[i], on = !el.classList.contains('hot'); [...this.dots.children].forEach(e => e.classList.remove('hot')); el.classList.toggle('hot', on); return on ? i : -1; }
  /** Frame every pose of the exercise from one direction. */
  look(dir, ms) {
    const P = this.solved.flatMap(s => ['head', 'foot', 'foot.r', 'heel', 'hand', 'hand.r', 'knee', 'knee.r', 'pelvis', 'elbow', 'elbow.r'].map(n => point(s, n))), lo = [0, 1, 2].map(k => Math.min(...P.map(p => p[k]))), hi = [0, 1, 2].map(k => Math.max(...P.map(p => p[k])));
    this.v.flyTo(lo.map((l, k) => (l + hi[k]) / 2), Math.hypot(...lo.map((l, k) => hi[k] - l)) / 2 * .98 + 150, Array.isArray(dir) ? dir : DIR[dir], ms);
  }
  frame(now) {
    if (!this.x) return;
    if (this.playing) {
      const dt = this.last ? Math.min(.1, (now - this.last) / 1000) : 0; this.t = (this.t + dt * this.speed / this.d.sec) % (2 * (this.d.poses.length - 1)); this.apply();
    }
    this.last = now; this.place();
  }
  /** Pose at phase t: whole numbers are key poses, with a short pause at each. */
  apply() {
    // Ease over the whole movement, so in-between poses shape the path without a stop.
    const n = this.d.poses.length - 1, v = (this.t <= n ? this.t : 2 * n - this.t) / n, k = Math.min(1, Math.max(0, (v - .1) / .8)), u = k * k * (3 - 2 * k) * n, i = Math.min(n - 1, Math.floor(u)), e = u - i;
    this.now = solve(mix(this.d.poses[i], this.d.poses[i + 1], e)); this.v.setPose(matrices(this.now)); this.moveProps();
    this.phase.textContent = this.d.hold ? (v > .8 ? '維持,自然呼吸' : '準備') : '';
  }
  place() {
    const W = this.dots.clientWidth, H = this.dots.clientHeight, c = this.v.camera; if (!this.now) return;
    this.d.watch.forEach((w, i) => { const q = new THREE.Vector3(...point(this.now, w.at)).project(c), e = this.dots.children[i]; if (e) e.style.transform = `translate(${((q.x + 1) / 2 * W).toFixed(1)}px,${((1 - q.y) / 2 * H).toFixed(1)}px)`; });
  }

  /* ---------- equipment ---------- */
  build() {
    this.props.clear(); this.moving = [];
    const mat = (hex, o) => new THREE.MeshLambertMaterial({ color: new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace), ...o }), steel = mat(0x9aa7ad), dark = mat(0x39464e), wood = mat(0x71828b), red = mat(0xd9583f), band = mat(0xe8c33a);
    const add = (g, m) => { const o = new THREE.Mesh(g, m); this.props.add(o); return o; }, cyl = (r, l) => new THREE.CylinderGeometry(r, r, l, 20);
    const mid = (a, b) => a.clone().add(b).multiplyScalar(.5), P = n => new THREE.Vector3(...point(this.now, n));
    const rod = (o, a, b) => { const d = b.clone().sub(a), l = d.length() || 1; o.position.copy(mid(a, b)); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l)); o.scale.set(1, l, 1); };
    const grip = s => { const f = this.now.seg['hand.' + s], c = new THREE.Vector3(...this.now.at('hand.' + s, [s === 'r' ? -262 : 262, 712, 165])), ax = new THREE.Vector3(f.R[0][0], f.R[1][0], f.R[2][0]); return [c, ax]; };
    const floor = add(new THREE.CircleGeometry(1100, 48).rotateX(-Math.PI / 2), mat(0x2b3a43)); floor.position.set(0, FLOOR - 4, Z0);
    for (const t of this.d.props) {
      const [name, arg = ''] = t.split('='), a = arg.split(',').map(Number), s = name.split('.')[1];
      const kind = name.split(/[.:]/)[0];
      if (kind === 'box') { const o = add(new THREE.BoxGeometry(a[3], a[4], a[5]), a[6] ? mat(0x9fb2bb, { transparent: true, opacity: .35, depthWrite: false }) : wood); o.position.copy(V([a[0], a[1] - a[4] / 2, a[2]])); o.rotation.x = (a[7] || 0) * Math.PI / 180; }
      else if (kind === 'db') for (const k of s ? [s] : ['l', 'r']) { const g = new THREE.Group(); g.add(new THREE.Mesh(cyl(14, 150), steel)); for (const y of [-70, 70]) { const w = new THREE.Mesh(cyl(52, 55), dark); w.position.y = y; g.add(w); } this.props.add(g); this.moving.push(() => { const [c, ax] = grip(k); g.position.copy(c); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax); }); }
      else if (kind === 'kb' || kind === 'goblet') { const g = new THREE.Group(), up = name.includes('up') ? 1 : -1; const b = new THREE.Mesh(new THREE.SphereGeometry(88, 24, 16), dark); b.position.y = up * 125; const r = new THREE.Mesh(new THREE.TorusGeometry(48, 13, 10, 24), steel); r.position.y = up * 38; g.add(b, r); this.props.add(g); this.moving.push(() => g.position.copy(kind === 'goblet' ? mid(P('hand.l'), P('hand.r')).add(new THREE.Vector3(0, 40, 25)) : grip(s || 'l')[0])); }
      else if (kind === 'kbup') { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 16), dark); b.position.y = 130; const r = new THREE.Mesh(new THREE.TorusGeometry(46, 13, 10, 24), steel); r.position.y = 42; g.add(b, r); this.props.add(g); this.moving.push(() => g.position.copy(grip(s || 'l')[0])); }
      else if (kind === 'bar' || kind === 'backbar') { const g = new THREE.Group(); const b = new THREE.Mesh(cyl(14, 1700), steel); b.rotation.z = Math.PI / 2; g.add(b); if (a[0] !== 0) for (const x of [-700, 700]) { const w = new THREE.Mesh(cyl(kind === 'bar' && a[0] ? a[0] : 200, 45), dark); w.rotation.z = Math.PI / 2; w.position.x = x; g.add(w); } this.props.add(g); this.moving.push(() => g.position.copy(kind === 'bar' ? mid(grip('l')[0], grip('r')[0]) : new THREE.Vector3(...this.now.at('thorax', [0, 1345, -45])))); }
      else if (kind === 'hipbar') { const g = new THREE.Group(), b = new THREE.Mesh(cyl(14, 1700), steel); b.rotation.z = Math.PI / 2; g.add(b); for (const x of [-700, 700]) { const w = new THREE.Mesh(cyl(200, 45), dark); w.rotation.z = Math.PI / 2; w.position.x = x; g.add(w); } this.props.add(g); this.moving.push(() => g.position.set(...this.now.at('pelvis', [0, 850, 185]))); }
      else if (kind === 'fixbar') { const o = add(cyl(15, 1300), steel); o.rotation.z = Math.PI / 2; o.position.copy(V([0, a[0], a[1]])); }
      else if (kind === 'band') { const from = name.split(':')[1] || 'hands', o = add(cyl(6, 1), band), end = V(a); const o2 = from === 'hands2' ? add(cyl(6, 1), band) : null; this.moving.push(() => { if (o2) { rod(o, grip('l')[0], end); rod(o2, grip('r')[0], end); } else rod(o, from === 'hands' ? mid(grip('l')[0], grip('r')[0]) : /^hand/.test(from) ? grip(from.split('.')[1] || 'l')[0] : P(from), end); }); }
      else if (kind === 'loop') { const j = arg, r = { knee: 75, foot: 45, ankle: 48, hand: 40 }[j] || 60, os = [add(cyl(9, 1), band), add(cyl(9, 1), band)]; this.moving.push(() => { const l = P(j + '.l'), q = P(j + '.r'); os.forEach((o, i) => { const off = new THREE.Vector3(0, j === 'knee' ? 60 : 0, i ? r : -r); rod(o, l.clone().add(off), q.clone().add(off)); }); }); }
      else if (kind === 'ball') { const o = add(new THREE.SphereGeometry(a[0] || 110, 28, 18), red); this.moving.push(() => o.position.copy(s === 'knee' ? mid(P('knee.l'), P('knee.r')) : mid(grip('l')[0], grip('r')[0]))); }
      else if (kind === 'wheel') { const o = add(cyl(85, 50), dark); o.rotation.z = Math.PI / 2; const b = add(cyl(13, 300), steel); b.rotation.z = Math.PI / 2; this.moving.push(() => { const c = mid(grip('l')[0], grip('r')[0]); o.position.copy(c); b.position.copy(c); }); }
    }
  }
  moveProps() { this.moving.forEach(f => f()); }
}
