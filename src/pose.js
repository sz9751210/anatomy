// Poses the atlas body: joint angles or hand/foot targets in, one rigid transform per body segment out.
// Pose units: degrees and millimetres. World: x = body's left, y = height above the floor, z = forward, origin under the hips.
const D = Math.PI / 180;
export const FLOOR = -70, Z0 = 78; // model coordinates of the world origin
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), unit = a => mul(a, 1 / (len(a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rot = (R, v) => [dot(R[0], v), dot(R[1], v), dot(R[2], v)];
const T = R => [0, 1, 2].map(i => [R[0][i], R[1][i], R[2][i]]);
const mm = (...Ms) => Ms.reduce((A, B) => { const C = T(B); return A.map(r => C.map(c => dot(r, c))); });
const X = d => { const c = Math.cos(d * D), s = Math.sin(d * D); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
const Y = d => { const c = Math.cos(d * D), s = Math.sin(d * D); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
const Z = d => { const c = Math.cos(d * D), s = Math.sin(d * D); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };

// Joint centres measured on the BodyParts3D bones (left side; right is mirrored).
const J = { hipmid: [0, 814, 78], l5: [0, 905, 50], t12: [0, 1060, 60], c7: [0, 1365, 55], skull: [0, 1468, 64], sc: [20, 1318, 105], shoulder: [160, 1313, 72], elbow: [215, 1035, 70], wrist: [252, 808, 117], mcp: [266, 722, 136], hip: [89, 814, 78], knee: [75, 378, 78], ankle: [70, -5, 70], mtp: [105, -60, 165] };
export const SEGMENTS = ['pelvis', 'lumbar', 'thorax', 'neck', 'head', ...['l', 'r'].flatMap(s => ['girdle', 'upperarm', 'forearm', 'hand', 'fingers', 'thigh', 'shank', 'foot', 'toes'].map(n => n + '.' + s))];
const PIVOT = { pelvis: 'hipmid', lumbar: 'l5', thorax: 't12', neck: 'c7', head: 'skull', girdle: 'sc', upperarm: 'shoulder', forearm: 'elbow', hand: 'wrist', fingers: 'mcp', thigh: 'hip', shank: 'knee', foot: 'ankle', toes: 'mtp' };
const side = (n, s) => (s === 'r' ? [-J[n][0], J[n][1], J[n][2]] : J[n]);
export const pivot = seg => { const [n, s] = seg.split('.'); return side(PIVOT[n], s); };

const DEFAULTS = { p: [0, 880, 0], rp: 0, rr: 0, ry: 0, lf: 0, lr: 0, ls: 0, nf: 0, nr: 0, nb: 0, F: [105, 0, -8], he: 0, to: 8, kn: 8, hf: null, ha: 0, hr: 0, kf: 0, af: null, sf: 5, sa: 2, sh: 0, sr: 0, ef: 12, pr: 60, wf: 0, H: null, eb: [.35, -.5, -1], gs: 0, gp: 0, fi: 20 };
const SIDED = new Set(['F', 'he', 'to', 'kn', 'hf', 'ha', 'hr', 'kf', 'af', 'sf', 'sa', 'sh', 'sr', 'ef', 'pr', 'wf', 'H', 'eb', 'gs', 'gp', 'fi']);

/** "SQUAT hf=90 F.l=100,0,300" -> { key: value }; macros expand first, later keys win. */
export function parsePose(text, macros = {}, base = {}) {
  const o = { ...base };
  for (const w of text.trim().split(/\s+/).filter(Boolean)) {
    if (macros[w]) { Object.assign(o, macros[w]); continue; }
    const m = w.match(/^([a-zA-Z]+)(\.[lr])?=(-?[\d.]+(?:,-?[\d.]+)*|off)$/);
    if (!m || !(m[1] in DEFAULTS)) throw new Error(`看不懂的姿勢參數「${w}」`);
    const v = m[3] === 'off' ? null : m[3].split(',').map(Number), val = v && (Array.isArray(DEFAULTS[m[1]]) || m[1] === 'H' ? v : v[0]);
    if (Array.isArray(val) && val.length !== 3) throw new Error(`「${w}」需要三個數字`);
    if (SIDED.has(m[1])) for (const s of m[2] ? [m[2][1]] : ['l', 'r']) o[m[1] + '.' + s] = Array.isArray(val) && !m[2] && s === 'r' ? [-val[0], val[1], val[2]] : val;
    else o[m[1]] = val;
  }
  return o;
}
const get = (o, k, s) => { const key = s ? k + '.' + s : k; if (key in o) return o[key]; const d = DEFAULTS[k]; return s === 'r' && Array.isArray(d) ? [-d[0], d[1], d[2]] : d; };
/** Blend two parsed poses. A target present in only one of them is used as it is. */
export function mix(a, b, t) {
  const o = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const [k, s] = key.split('.'), x = get(a, k, s), y = get(b, k, s);
    o[key] = x == null || y == null ? (t < .5 ? x : y) : Array.isArray(x) ? x.map((v, i) => v + (y[i] - v) * t) : x + (y - x) * t;
  }
  return o;
}

/** If only some poses pin a foot, use joint angles for all. If only some pin a hand, pin it in the others where it already is, so blending never jumps. */
export function align(poses) {
  for (const s of ['l', 'r']) {
    if (new Set(poses.map(p => get(p, 'hf', s) == null)).size > 1) for (const p of poses) if (get(p, 'hf', s) == null) { // planted foot -> the joint angles it implies
      const v = solve(p), k = s === 'r' ? -1 : 1, H = v.at('thigh.' + s, side('hip', s)), K = v.at('shank.' + s, side('knee', s)), A = v.at('foot.' + s, side('ankle', s)), d = rot(T(v.seg.pelvis.R), unit(sub(K, H)));
      const F = rot(mm(T(v.seg['shank.' + s].R), v.seg['foot.' + s].R), [0, 0, 1]), set = (n, x) => (p[n + '.' + s] = +x.toFixed(1));
      set('hf', Math.atan2(d[2], -d[1]) / D); set('ha', Math.asin(k * d[0]) / D); set('kf', Math.acos(Math.min(1, dot(unit(sub(K, H)), unit(sub(A, K))))) / D); set('af', Math.atan2(F[1], F[2]) / D); const hf = Math.atan2(d[2], -d[1]) / D, ha = Math.asin(k * d[0]) / D, e = rot(T(mm(v.seg.pelvis.R, X(-hf), Z(k * ha))), unit(sub(A, K))); set('hr', Math.hypot(e[0], e[2]) > .1 ? k * Math.atan2(-e[0], -e[2]) / D : 0);
    }
    if (new Set(poses.map(p => get(p, 'H', s) == null)).size < 2) continue;
    for (const p of poses) if (get(p, 'H', s) == null) {
      const v = solve(p), S = v.at('upperarm.' + s, side('shoulder', s)), E = v.at('forearm.' + s, side('elbow', s)), W = v.at('hand.' + s, side('wrist', s)), u = unit(sub(W, S)), d = sub(E, S), off = sub(d, mul(u, dot(d, u)));
      const dir = len(off) > 25 ? off : mul(rot(v.seg['upperarm.' + s].R, [0, 0, 1]), -1);
      p['H.' + s] = [W[0], W[1] - FLOOR, W[2] - Z0].map(Math.round); p['eb.' + s] = rot(T(v.seg.thorax.R), unit(dir)).map(x => +x.toFixed(2));
    }
  }
  return poses;
}

/** Rotation taking rest direction u (with rest-forward +z) to world direction w (with forward f). */
function frame(u, w, f) {
  const basis = (d, g) => { const a = unit(d), c = unit(sub(g, mul(a, dot(g, a)))); return [a, c, cross(a, c)]; };
  return mm(T(basis(w, f)), basis(u, [0, 0, 1]));
}
function twoBone(A, target, l1, l2, pole) {
  const d = sub(target, A), L = Math.min(Math.max(len(d), Math.abs(l1 - l2) + 5), (l1 + l2) * .9995), u = unit(d), end = add(A, mul(u, L));
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), g = unit(sub(pole, mul(u, dot(pole, u))));
  return { mid: add(add(A, mul(u, x)), mul(g, h)), end, g, miss: len(sub(target, end)) };
}

/** -> Map(segment -> { R, p, o }): a rest point x moves to R (x - o) + p, all in model coordinates. */
export function solve(o) {
  const out = {}, W = v => [v[0], v[1] + FLOOR, v[2] + Z0], m = s => (s === 'r' ? -1 : 1), g = (k, s) => get(o, k, s);
  const put = (name, R, p) => (out[name] = { R, p, o: pivot(name) }), at = (name, q) => { const s = out[name]; return add(rot(s.R, sub(q, s.o)), s.p); };
  let miss = 0;
  put('pelvis', mm(Y(g('ry')), Z(-g('rr')), X(g('rp'))), W(g('p')));
  const spine = f => mm(Y(g('lr') * f), Z(-g('ls') * f), X(g('lf') * f)), neck = f => mm(Y(g('nr') * f), Z(-g('nb') * f), X(g('nf') * f));
  put('lumbar', mm(out.pelvis.R, spine(.5)), at('pelvis', J.l5)); put('thorax', mm(out.lumbar.R, spine(.5)), at('lumbar', J.t12));
  put('neck', mm(out.thorax.R, neck(.5)), at('thorax', J.c7)); put('head', mm(out.neck.R, neck(.5)), at('neck', J.skull));
  for (const s of ['l', 'r']) {
    const k = m(s), q = n => side(n, s), P = out.pelvis.R;
    /* leg */
    const hip = at('pelvis', q('hip')), l1 = len(sub(q('knee'), q('hip'))), l2 = len(sub(q('ankle'), q('knee')));
    const yaw = Y(g('ry') + k * g('to', s)), flat = mm(yaw, X(g('he', s))); let footR = flat;
    if (g('hf', s) != null) {
      put('thigh.' + s, mm(P, X(-g('hf', s)), Z(k * g('ha', s)), Y(k * g('hr', s))), hip);
      put('shank.' + s, mm(out['thigh.' + s].R, X(g('kf', s))), at('thigh.' + s, q('knee')));
    } else {
      const F = W(g('F', s)), ankle0 = [F[0], F[1] + 65, F[2]], toe = add(ankle0, rot(yaw, sub(q('mtp'), q('ankle')))), ankle = add(toe, rot(flat, sub(q('ankle'), q('mtp'))));
      const pole = rot(P, [k * Math.tan(g('kn', s) * D), .3, 1]), r = twoBone(hip, ankle, l1, l2, pole); miss = Math.max(miss, r.miss);
      put('thigh.' + s, frame(sub(q('knee'), q('hip')), sub(r.mid, hip), r.g), hip);
      put('shank.' + s, frame(sub(q('ankle'), q('knee')), sub(r.end, r.mid), r.g), r.mid);
    }
    const free = g('hf', s) != null || g('af', s) != null; if (free) footR = mm(out['shank.' + s].R, X(-(g('af', s) ?? 0)));
    put('foot.' + s, footR, at('shank.' + s, q('ankle')));
    put('toes.' + s, free ? footR : yaw, at('foot.' + s, q('mtp')));
    /* arm: the shoulder girdle follows arm elevation, so solve twice */
    const a1 = len(sub(q('elbow'), q('shoulder'))), a2 = len(sub(q('wrist'), q('elbow'))), C = out.thorax.R, sc = at('thorax', q('sc')); let lift = 0;
    for (let i = 0; i < 3; i++) {
      put('girdle.' + s, mm(C, Y(-k * g('gp', s)), Z(k * (lift + g('gs', s)))), sc);
      const S = at('girdle.' + s, q('shoulder')), H = g('H', s);
      if (H) {
        const eb = g('eb', s), r = twoBone(S, W(H), a1, a2, rot(C, eb)); if (i === 2) miss = Math.max(miss, r.miss);
        put('upperarm.' + s, frame(sub(q('elbow'), q('shoulder')), sub(r.mid, S), mul(r.g, -1)), S);
        put('forearm.' + s, frame(sub(q('wrist'), q('elbow')), sub(r.end, r.mid), mul(r.g, -1)), r.mid);
      } else {
        put('upperarm.' + s, mm(C, Y(k * g('sh', s)), X(-g('sf', s)), Z(k * g('sa', s)), Y(k * g('sr', s))), S);
        put('forearm.' + s, mm(out['upperarm.' + s].R, X(-g('ef', s))), at('upperarm.' + s, q('elbow')));
      }
      const up = -dot(unit(sub(at('upperarm.' + s, q('elbow')), S)), rot(C, [0, 1, 0]));
      lift = Math.max(0, Math.acos(Math.max(-1, Math.min(1, up))) / D - 35) * .2;
    }
    // Turn the forearm about its own axis (0 = palm forward, 90 = palm to the body, 170 = palm back).
    const ax = unit(sub(q('wrist'), q('elbow'))), tw = -k * g('pr', s), tilt = frame([0, -1, 0], ax, [0, 0, 1]), turn = t => mm(tilt, Y(t), T(tilt)), f = out['forearm.' + s].R;
    put('hand.' + s, mm(f, turn(tw), X(-g('wf', s))), at('forearm.' + s, q('wrist')));
    out['forearm.' + s].R = mm(f, turn(tw * .5));
    put('fingers.' + s, mm(out['hand.' + s].R, X(-g('fi', s))), at('hand.' + s, q('mcp')));
  }
  return { seg: out, miss, at };
}

const POINTS = { head: ['head', [0, 1530, 100]], neck: ['neck', J.c7], chest: ['thorax', [0, 1230, 205]], back: ['lumbar', [0, 990, 40]], pelvis: ['pelvis', [0, 860, 60]], shoulder: ['upperarm', J.shoulder], scapula: ['girdle', [105, 1260, 25]], elbow: ['forearm', J.elbow], wrist: ['hand', J.wrist], hand: ['hand', J.mcp], hip: ['thigh', J.hip], knee: ['shank', J.knee], ankle: ['foot', J.ankle], foot: ['foot', J.mtp], heel: ['foot', [60, -50, 35]] };
export const POINT_NAMES = Object.keys(POINTS);
/** World position (model coordinates) of a named body point, e.g. "knee.r"; left when no side is given. */
export function point(solved, name) {
  const [n, s = 'l'] = name.split('.'), [seg, q] = POINTS[n], sided = ['pelvis', 'lumbar', 'thorax', 'neck', 'head'].includes(seg);
  return solved.at(sided ? seg : seg + '.' + s, !sided && s === 'r' ? [-q[0], q[1], q[2]] : q);
}
/** Column-major 4x4 matrices for the shader, in SEGMENTS order. */
export function matrices(solved, out = new Float32Array(16 * SEGMENTS.length)) {
  SEGMENTS.forEach((n, i) => { const { R, p, o } = solved.seg[n], t = sub(p, rot(R, o)); out.set([R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, ...t, 1], i * 16); });
  return out;
}
