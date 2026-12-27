import { SEGMENTS } from './pose.js';
// Which body segments a structure may follow. Bones are rigid; soft tissue blends between the bones nearest to it.
const seg = Object.fromEntries(SEGMENTS.map((n, i) => [n, i]));
export function boneSegment(b) {
  if (/hip bone|sacrum|coccyx/.test(b)) return ['pelvis'];
  if (/lumbar vert/.test(b)) return ['lumbar'];
  if (/thoracic vert|rib$|sternum|manubrium|xiphoid/.test(b)) return ['thorax'];
  if (/cervical vert|^atlas$|^axis$/.test(b)) return ['neck'];
  if (/scapula|clavicle/.test(b)) return ['girdle'];
  if (/humerus/.test(b)) return ['upperarm'];
  if (/radius|ulna$/.test(b)) return ['forearm'];
  if (/phalanx/.test(b)) return /toe/.test(b) ? ['toes'] : /thumb/.test(b) ? ['hand'] : ['fingers'];
  if (/metacarpal|scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate/.test(b)) return ['hand'];
  if (/femur/.test(b)) return ['thigh'];
  if (/patella/.test(b)) return ['thigh', 'shank'];
  if (/tibia|fibula/.test(b)) return ['shank'];
  if (/talus|calcaneus|navicular|cuneiform|cuboid|metatarsal|sesamoid bone of foot/.test(b)) return ['foot'];
  return ['head'];
}
export function softSegments(b, region) {
  const R = [
    [/deltoid$|spinatus|^teres (major|minor)|subscapularis/, 'girdle upperarm'], [/coracobrach|biceps brachii|triceps/, 'girdle upperarm forearm'],
    [/pectoralis major/, 'thorax girdle upperarm'], [/latissimus/, 'pelvis lumbar thorax upperarm'],
    [/serratus anterior|pectoralis minor|subclavius/, 'thorax girdle'], [/rhomboid|levator scap/, 'thorax neck girdle'], [/trapezius/, 'thorax neck head girdle'],
    [/psoas/, 'lumbar pelvis thigh'], [/iliacus|gluteus|piriformis|gemell|obturator|quadratus femoris|pectineus|adductor (longus|brevis|magnus|minimus)/, 'pelvis thigh'],
    [/tensor fasciae|iliotibial|sartorius|gracilis|rectus femoris|biceps femoris|semitend|semimemb/, 'pelvis thigh shank'], [/^vastus/, 'thigh shank'],
    [/gastrocnemius|plantaris|popliteus/, 'thigh shank foot'], [/iliocostalis|longissimus|spinalis|multifidus|semispinalis/, 'pelvis lumbar thorax neck head'],
  ].find(([re]) => re.test(b));
  return (R ? R[1] : { UL: 'upperarm forearm hand fingers', LL: /ligament|labrum|membrane|pubo|ilio/.test(b) ? 'pelvis thigh shank foot toes' : 'shank foot toes', HN: 'thorax neck head', TR: 'pelvis lumbar thorax' }[region]).split(' ');
}

const below = (y, at, half) => { const t = Math.min(1, Math.max(0, (at + half - y) / (2 * half))); return t * t * (3 - 2 * t); };
const armWeights = y => { const e = below(y, 1035, 38), w = below(y, 808, 24), f = below(y, 722, 12); return { upperarm: 1 - e, forearm: e * (1 - w), hand: w * (1 - f), fingers: f }; };
const legWeights = (y, z) => { const k = below(y, 378, 48), a = below(y, 8, 34), t = a * below(-z, -165, 12); return { thigh: 1 - k, shank: k * (1 - a), foot: a - t, toes: t }; };

/** Adds segment indices (si) and weights (sw) to the vertices of one chunk. samples: bone points per segment. */
export function skinChunk({ p, nv, m, bases, samples }) {
  const si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), cache = new Map(), central = i => i < 5;
  const plan = (id, right) => {
    const k = id * 2 + right; let c = cache.get(k); if (c) return c;
    const s = m.structures[id], bone = s.sys === 0, names = bone ? boneSegment(bases[id]) : softSegments(bases[id], s.region);
    c = { bone, chain: names.includes('forearm') ? 'arm' : names.includes('shank') ? 'leg' : '', seg: names.map(n => seg[n] ?? seg[n + (right ? '.r' : '.l')]) }; cache.set(k, c); return c;
  };
  for (let v = 0; v < nv; v++) {
    const id = p[v * 4 + 3], s = m.structures[id], x = p[v * 4] * m.q + m.origin[0], right = +(s.side ? s.side === 'r' : x < 0), c = plan(id, right);
    if (c.seg.length === 1) { si[v * 4] = c.seg[0]; sw[v * 4] = 255; continue; }
    if (c.bone) { c.seg.forEach((g, i) => { si[v * 4 + i] = g; sw[v * 4 + i] = i ? 255 - (255 >> 1) : 255 >> 1; }); continue; }
    const y = p[v * 4 + 1] * m.q + m.origin[1], z = p[v * 4 + 2] * m.q + m.origin[2];
    // Limbs hang straight down in the rest pose, so below the shoulder and hip a smooth step in height gives crease-free weights.
    const chain = c.chain && (c.chain === 'arm' ? y < 1150 && armWeights(y) : y < 560 && legWeights(y, z));
    if (chain) {
      const e = c.seg.map(g => [g, chain[SEGMENTS[g].split('.')[0]] || 0]).filter(q => q[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = e.reduce((t, q) => t + q[1], 0);
      if (sum > .01) { let left = 255; e.forEach(([g, q], i) => { const n = i === e.length - 1 ? left : Math.min(left, Math.round(q / sum * 255)); si[v * 4 + i] = g; sw[v * 4 + i] = n; left -= n; }); continue; }
    }
    const d = c.seg.map(g => {
      const a = samples[g]; let best = Infinity; for (let i = 0; i < a.length; i += 3) { const e = (a[i] - x) ** 2 + (a[i + 1] - y) ** 2 + (a[i + 2] - z) ** 2; if (e < best) best = e; }
      return [g, best + 60];
    }).sort((a, b) => a[1] - b[1]).slice(0, 4);
    const w = d.map(e => (d[0][1] / e[1]) ** 2.5), sum = w.reduce((a, b) => a + b); let left = 255;
    d.forEach(([g], i) => { const q = i === d.length - 1 ? left : Math.min(left, Math.round(w[i] / sum * 255)); si[v * 4 + i] = g; sw[v * 4 + i] = q; left -= q; });
  }
  return { si, sw };
}
/** Evenly picked bone points per segment (both sides), from the skeletal chunk. */
export function boneSamples({ p, nv, m, bases }, per = 130) {
  const all = SEGMENTS.map(() => []);
  for (let v = 0; v < nv; v++) { const id = p[v * 4 + 3], s = m.structures[id], b = boneSegment(bases[id]); if (b.length > 1) continue; const g = seg[b[0]] ?? seg[b[0] + (s.side === 'r' ? '.r' : '.l')]; all[g].push(v); }
  return all.map(a => { const st = Math.max(1, a.length / per), o = []; for (let i = 0; i < a.length; i += st) { const v = a[Math.floor(i)]; for (let k = 0; k < 3; k++) o.push(p[v * 4 + k] * m.q + m.origin[k]); } return new Float32Array(o); });
}
