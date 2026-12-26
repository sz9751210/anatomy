// Z-Anatomy and BodyParts3D share their bones but not their exact pose. Each matched bone gives one
// rigid transform; soft tissue follows a smooth blend of the transforms of the bones nearest to it.
const dist2 = (a, i, b, j) => (a[i] - b[j]) ** 2 + (a[i + 1] - b[j + 1]) ** 2 + (a[i + 2] - b[j + 2]) ** 2;
const sample = (v, n) => { const c = v.length / 3, s = Math.max(1, Math.floor(c / n)), o = []; for (let i = 0; i < c; i += s) o.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); return o; };
export const centre = v => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < v.length; i++) { lo[i % 3] = Math.min(lo[i % 3], v[i]); hi[i % 3] = Math.max(hi[i % 3], v[i]); } return { lo, hi, c: lo.map((l, k) => (l + hi[k]) / 2), r: Math.hypot(...lo.map((l, k) => hi[k] - l)) / 2 }; };
export const apply = ({ R, t }, x, y, z) => [R[0] * x + R[1] * y + R[2] * z + t[0], R[3] * x + R[4] * y + R[5] * z + t[1], R[6] * x + R[7] * y + R[8] * z + t[2]];

/** Best rigid transform p -> q (Horn's quaternion method, shifted power iteration). */
export function kabsch(p, q) {
  const n = p.length / 3, a = [0, 0, 0], b = [0, 0, 0];
  for (let i = 0; i < p.length; i++) { a[i % 3] += p[i] / n; b[i % 3] += q[i] / n; }
  const S = Array(9).fill(0); let norm = 0;
  for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r * 3 + c] += (p[i + r] - a[r]) * (q[i + c] - b[c]);
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  for (const r of N) norm = Math.max(norm, r.reduce((s, x) => s + Math.abs(x), 0));
  let e = [1, .01, .01, .01];
  for (let k = 0; k < 300; k++) { const f = N.map((r, i) => r.reduce((s, x, j) => s + x * e[j], 0) + norm * e[i]), l = Math.hypot(...f) || 1; e = f.map(x => x / l); }
  const [w, x, y, z] = e;
  const R = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
  const m = apply({ R, t: [0, 0, 0] }, ...a);
  return { R, t: b.map((v, k) => v - m[k]) };
}

export function icp(src, dst, np = 220, nq = 2500, stretch = true) {
  const P = sample(src, np), Q = sample(dst, nq), a = centre(src).c, b = centre(dst).c;
  let T = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: b.map((v, k) => v - a[k]) }, rms = 1e9;
  for (let it = 0; it < 60; it++) {
    const pr = [];
    for (let i = 0; i < P.length; i += 3) { const p = apply(T, P[i], P[i + 1], P[i + 2]); let best = 0, bd = Infinity; for (let j = 0; j < Q.length; j += 3) { const d = dist2(p, 0, Q, j); if (d < bd) { bd = d; best = j; } } pr.push([bd, i, best]); }
    pr.sort((x, y) => x[0] - y[0]); const keep = pr.slice(0, Math.ceil(pr.length * .85)), p = [], q = [];
    for (const [, i, j] of keep) { p.push(P[i], P[i + 1], P[i + 2]); q.push(Q[j], Q[j + 1], Q[j + 2]); }
    const now = Math.sqrt(keep.reduce((s, k) => s + k[0], 0) / keep.length); if (rms - now < .002 && it > 3) break; rms = now; T = kabsch(p, q);
  }
  return { ...(stretch ? refine(T, P, Q) : T), rms };
}
/** Let the bone stretch slightly (long bones differ by a few mm): ridge-regularised affine on the final pairs. */
function refine(T, P, Q) {
  for (let it = 0; it < 4; it++) {
    const A = Array.from({ length: 4 }, () => Array(4).fill(0)), B = Array.from({ length: 4 }, () => Array(3).fill(0)), m = centre(P).c, n = P.length / 3;
    for (let i = 0; i < P.length; i += 3) {
      const p = apply(T, P[i], P[i + 1], P[i + 2]); let j = 0, bd = Infinity; for (let k = 0; k < Q.length; k += 3) { const d = dist2(p, 0, Q, k); if (d < bd) { bd = d; j = k; } }
      if (bd > 100) continue;
      const h = [P[i] - m[0], P[i + 1] - m[1], P[i + 2] - m[2], 1]; for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) A[a][b] += h[a] * h[b]; for (let c = 0; c < 3; c++) B[a][c] += h[a] * (Q[j + c] - p[c]); }
    }
    for (let a = 0; a < 3; a++) A[a][a] += n * 60; A[3][3] += 1e-6;
    for (let a = 0; a < 4; a++) { const d = A[a][a]; for (let r = 0; r < 4; r++) if (r !== a) { const f = A[r][a] / d; for (let c = 0; c < 4; c++) A[r][c] -= f * A[a][c]; for (let c = 0; c < 3; c++) B[r][c] -= f * B[a][c]; } }
    const X = B.map((r, a) => r.map(x => x / A[a][a])), R = T.R.map((x, k) => x + X[k % 3][Math.floor(k / 3)]);
    T = { R, t: T.t.map((x, k) => x + X[3][k] - X[0][k] * m[0] - X[1][k] * m[1] - X[2][k] * m[2]) };
  }
  return T;
}

const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const HAND = ['thumb', 'index finger', 'middle finger', 'ring finger', 'little finger'], FOOT = ['big toe', 'second toe', 'third toe', 'fourth toe', 'little toe'];
/** Z-Anatomy bone name -> BodyParts3D base name. */
export function boneName(n) {
  n = n.toLowerCase().trim(); let m;
  if ((m = n.match(/^vertebra ([ctl])(\d+)$/))) return `${NTH[m[2] - 1]} ${{ c: 'cervical', t: 'thoracic', l: 'lumbar' }[m[1]]} vertebra`;
  if ((m = n.match(/^(proximal|middle|distal) phalanx of (\w+) finger of (hand|foot)$/))) return `${m[1]} phalanx of ${(m[3] === 'hand' ? HAND : FOOT)[NTH.indexOf(m[2])]}`;
  return { 'atlas (c1)': 'atlas', 'axis (c2)': 'axis', 'triquetrum bone': 'triquetral', 'triquetrum': 'triquetral', 'ethmoid bone': 'ethmoid', 'navicular bone': 'navicular bone of foot', 'manubrium of sternum': 'manubrium' }[n] || n;
}

/** theirs/ours: arrays of { name, base, side, v } for bones. Returns { warp(x,y,z), bones }. */
export function register(theirs, ours) {
  const O = ours.map(o => ({ ...o, ...centre(o.v) })), bones = [], missed = [];
  for (const t of theirs) {
    const c = centre(t.v), n = boneName(t.name), o = O.find(o => o.side === t.side && (o.base === n || o.base + ' bone' === n));
    if (!o || Math.abs(o.r - c.r) > c.r * .15) { missed.push(t.name); continue; }
    const T = icp(t.v, o.v); if (T.rms > 4) { missed.push(`${t.name} (${T.rms.toFixed(1)} mm)`); continue; }
    bones.push({ name: t.name, to: o.name, ...T, ...c, pts: sample(t.v, 160) });
  }
  const CELL = 8, cache = new Map();
  const node = (i, j, k) => {
    const key = i * 4e6 + j * 2e3 + k; let d = cache.get(key); if (d) return d;
    const p = [i * CELL, j * CELL, k * CELL];
    const cand = bones.map(b => [Math.hypot(...p.map((x, a) => Math.max(b.lo[a] - x, 0, x - b.hi[a]))), b]).sort((a, b) => a[0] - b[0]).slice(0, 9);
    let w = 0; d = [0, 0, 0];
    for (const [, b] of cand) { let m = Infinity; for (let q = 0; q < b.pts.length; q += 3) m = Math.min(m, dist2(p, 0, b.pts, q)); const u = 1 / (m + 60) ** 2, x = apply(b, ...p); w += u; for (let a = 0; a < 3; a++) d[a] += u * (x[a] - p[a]); }
    d = d.map(x => x / w); cache.set(key, d); return d;
  };
  const warp = (x, y, z) => {
    const g = [x / CELL, y / CELL, z / CELL], b = g.map(Math.floor), f = g.map((v, k) => v - b[k]), out = [x, y, z];
    for (let c = 0; c < 8; c++) { const o = [c & 1, c >> 1 & 1, c >> 2], w = o.reduce((s, v, k) => s * (v ? f[k] : 1 - f[k]), 1); if (!w) continue; const d = node(b[0] + o[0], b[1] + o[1], b[2] + o[2]); for (let k = 0; k < 3; k++) out[k] += w * d[k]; }
    return out;
  };
  return { warp, bones, missed };
}

/** Mirrored source meshes are inside out; make every mesh face outwards (positive volume). */
export function faceOut({ v, f }) {
  const { c } = centre(v); let vol = 0;
  for (let i = 0; i < f.length; i += 3) {
    const [a, b, d] = [f[i], f[i + 1], f[i + 2]].map(j => [v[j * 3] - c[0], v[j * 3 + 1] - c[1], v[j * 3 + 2] - c[2]]);
    vol += a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
  }
  if (vol < 0) for (let i = 0; i < f.length; i += 3) [f[i + 1], f[i + 2]] = [f[i + 2], f[i + 1]];
  return { v, f };
}

/** Lifts thin tissue that lies on a bone back out of it. bones: [{ pos, nor }]. Moves patches smoothly, not single points. */
export function lifter(bones, REACH = 12) {
  const grid = new Map(), key = (x, y, z) => (x + 500) * 1e6 + (y + 500) * 1e3 + z + 500, cell = x => Math.floor(x / REACH);
  bones.forEach(({ pos, nor }) => {
    const { c } = centre(pos);
    for (let i = 0; i < pos.length; i += 3) {
      // Only the outer surface counts: hollow bones also have an inner one facing the other way.
      if (nor[i] * (pos[i] - c[0]) + nor[i + 2] * (pos[i + 2] - c[2]) <= 0) continue;
      const k = key(cell(pos[i]), cell(pos[i + 1]), cell(pos[i + 2])); (grid.get(k) || grid.set(k, []).get(k)).push([pos[i], pos[i + 1], pos[i + 2], nor[i] / 127, nor[i + 1] / 127, nor[i + 2] / 127]);
    }
  });
  return v => {
    const n = v.length / 3, push = new Float32Array(v.length);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]; let bd = REACH * REACH, b = null;
      for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) for (let e = -1; e < 2; e++) for (const q of grid.get(key(cell(x) + a, cell(y) + c, cell(z) + e)) || []) { const d = (q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2; if (d < bd) { bd = d; b = q; } }
      const s = b ? (x - b[0]) * b[3] + (y - b[1]) * b[4] + (z - b[2]) * b[5] : 0;
      if (s < .4 && b) for (let k = 0; k < 3; k++) push[i * 3 + k] = (.4 - s) * b[3 + k];
    }
    // Both faces of a sheet take the largest push nearby, then the field is averaged.
    const R = 5, near = new Map(), ck = i => [0, 1, 2].map(k => Math.floor(v[i * 3 + k] / R));
    for (let i = 0; i < n; i++) { const k = key(...ck(i)); (near.get(k) || near.set(k, []).get(k)).push(i); }
    const pass = (src, max) => { const out = new Float32Array(src.length); for (let i = 0; i < n; i++) { const c = ck(i); let w = 0, m = -1; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let e = -1; e < 2; e++) for (const j of near.get(key(c[0] + a, c[1] + b, c[2] + e)) || []) {
      if (dist2(v, i * 3, v, j * 3) > R * R) continue;
      if (max) { const l = Math.hypot(src[j * 3], src[j * 3 + 1], src[j * 3 + 2]); if (l > m) { m = l; for (let k = 0; k < 3; k++) out[i * 3 + k] = src[j * 3 + k]; } } else { w++; for (let k = 0; k < 3; k++) out[i * 3 + k] += src[j * 3 + k]; } }
      if (!max) for (let k = 0; k < 3; k++) out[i * 3 + k] /= w; } return out; };
    const d = pass(pass(push, true), false); for (let i = 0; i < v.length; i++) v[i] += d[i];
  };
}
