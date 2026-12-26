// BodyParts3D OBJ -> simplified, quantised, meshopt-compressed chunk per body system + manifest.json
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { readChunk, readNodes, splitMeshes } from './glb.mjs';
import { register, faceOut, lifter, icp, apply, centre } from './register.mjs';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import { splitSide, translate, classify, regionOf, SYSTEMS, parseNames, parseMuscles, parseNotes, parseBank, parseSupplement, parseFemale } from './lib.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'data/raw'), OUT = path.join(ROOT, 'public/data');
// Meshes whose left/right label in BodyParts3D contradicts where they sit in the body.
const FLIP = new Set(['FJ1469', 'FJ1469M', 'FJ2190']);
const ERROR_MM = 0.25; // maximum simplification error

function parseObj(file) {
  const v = [], f = [];
  for (const l of fs.readFileSync(file, 'latin1').split('\n')) {
    if (l[0] === 'v' && l[1] === ' ') { const a = l.split(/\s+/); v.push(+a[1], +a[2], +a[3]); }
    else if (l[0] === 'f') { const a = l.trim().split(/\s+/).slice(1).map(s => parseInt(s, 10) - 1); for (let i = 2; i < a.length; i++) f.push(a[0], a[i - 1], a[i]); }
  }
  return { v: new Float32Array(v), f: new Uint32Array(f) };
}

/** OBJ exports split vertices along normals; weld by position so simplification keeps surfaces closed. */
function weld({ v, f }) {
  const map = new Map(), remap = new Uint32Array(v.length / 3), out = [];
  for (let i = 0; i < remap.length; i++) {
    const k = `${v[i * 3]},${v[i * 3 + 1]},${v[i * 3 + 2]}`;
    let j = map.get(k);
    if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); }
    remap[i] = j;
  }
  const g = [];
  for (let i = 0; i < f.length; i += 3) { const a = remap[f[i]], b = remap[f[i + 1]], c = remap[f[i + 2]]; if (a !== b && b !== c && a !== c) g.push(a, b, c); }
  return { v: new Float32Array(out), f: new Uint32Array(g) };
}

function optimise({ v, f }) {
  const scale = MeshoptSimplifier.getScale(v, 3) || 1;
  const [idx] = MeshoptSimplifier.simplify(f, v, 3, Math.min(f.length, 3 * Math.max(500, Math.floor(f.length / 3 * 0.12))), ERROR_MM / scale);
  const n = new Float32Array(v.length);
  // Normals come from the full-resolution surface, so simplified meshes still shade smoothly.
  for (let i = 0; i < f.length; i += 3) {
    const [a, b, c] = [f[i] * 3, f[i + 1] * 3, f[i + 2] * 3];
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, true);
  const pos = new Float32Array(unique * 3), nor = new Int8Array(unique * 3);
  for (let i = 0; i < remap.length; i++) {
    const j = remap[i]; if (j === 0xffffffff) continue;
    const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) { pos[j * 3 + k] = v[i * 3 + k]; nor[j * 3 + k] = Math.round(n[i * 3 + k] / l * 127); }
  }
  return { pos, nor, idx, src: f.length / 3 };
}

// Thin tissue lying directly on a convex bone surface.
const ON_BONE = /temporalis|frontalis|occipitalis|procerus|part of masseter|part of tibial collateral/;

/** Structures BodyParts3D lacks, taken from Z-Anatomy and moved into the BodyParts3D pose. */
async function supplement(byName, mesh) {
  const dir = path.join(RAW, 'zanatomy');
  if (!fs.existsSync(path.join(dir, 'manifest.json'))) { console.warn('略過 Z-Anatomy 補充模型(先執行 npm run fetch-supplement)'); return; }
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'))), names = JSON.parse(fs.readFileSync(path.join(dir, 'en.json'))).entries;
  const want = new Map(parseSupplement(fs.readFileSync(path.join(ROOT, 'content/supplement.txt'), 'utf8')).map(s => [s.src, s])), owner = new Map();
  for (const s of m.structures) for (const i of s.meshes || []) owner.set(i, s);
  const bones = [], soft = [], seen = new Set();
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.glb'))) for (const [i, g] of splitMeshes(await readChunk(path.join(dir, f)))) {
    const s = owner.get(i), name = names[s.id].name, side = { left: 'l', right: 'r' }[s.side] || '';
    if (f.startsWith('skeletal')) bones.push({ name, side, v: g.v }); else if (want.has(name)) soft.push({ i, name, side, g });
  }
  const ours = [...byName.values()].filter(s => s.sys === 'skeletal').map(s => ({ name: s.en, base: s.base, side: s.side, v: s.files.flatMap(f => [...mesh.get(f).pos]) }));
  const { warp, bones: used } = register(bones, ours);
  const lift = lifter([...byName.values()].filter(s => s.sys === 'skeletal').flatMap(s => s.files.map(f => mesh.get(f))));
  for (const { i, name, side, g } of soft) {
    const w = want.get(name), id = 'ZA' + i, en = side ? `${side === 'l' ? 'Left' : 'Right'} ${w.en[0].toLowerCase()}${w.en.slice(1)}` : w.en, base = w.en.toLowerCase(), key = side + '|' + base;
    for (let k = 0; k < g.v.length; k += 3) { const p = warp(g.v[k], g.v[k + 1], g.v[k + 2]); g.v[k] = p[0]; g.v[k + 1] = p[1]; g.v[k + 2] = p[2]; }
    const solid = faceOut(weld({ v: new Float32Array(g.v), f: g.f }));
    if (ON_BONE.test(base)) lift(solid.v);
    mesh.set(id, optimise(solid));
    const old = byName.get(key); if (old && !old.za) throw new Error(`補充結構與既有結構重名:${en}`);
    if (!old) byName.set(key, { en, base, side, zh: w.zh, sys: w.sys, fma: '', files: [], za: true });
    byName.get(key).files.push(id); seen.add(name);
  }
  console.log(`Z-Anatomy:補充 ${seen.size} 種結構,以 ${used.length} 塊骨骼對位`);
  const lost = [...want.keys()].filter(n => !seen.has(n)); if (lost.length) { console.error('補充來源找不到:', lost.join('、')); process.exitCode = 1; }
}

/**
 * Vagina: no openly licensed scan exists, so this is a drawn shape. A flattened tube runs from the scanned
 * cervicovaginal junction, down and forward behind the bladder neck, to just below and behind the pubic symphysis.
 */
function vagina(junction, symphysis) {
  const top = centre(junction), a = [top.c[0], top.lo[1] + 9, top.c[2]], e = [(top.c[0] - 1) / 2, symphysis.lo[1] - 26, symphysis.lo[2] - 6];
  const RINGS = 28, SEG = 40, v = [], f = [];
  // t: 0 at the cervix, 1 at the opening. Slight backward bow, wider at the top, always wider than deep.
  const ring = (t, wall) => {
    const m = [0, 1, 2].map(k => a[k] + (e[k] - a[k]) * t); m[2] -= 5 * Math.sin(Math.PI * t);
    const d = [0, e[1] - a[1], e[2] - a[2] - 5 * Math.PI * Math.cos(Math.PI * t)], l = Math.hypot(...d), n = [0, d[2] / l, -d[1] / l];
    const w = 17 - 6 * t - wall, h = 7.5 - 2 * t - wall;
    for (let s = 0; s < SEG; s++) { const u = s / SEG * 2 * Math.PI, x = w * Math.cos(u), y = h * Math.sin(u); v.push(m[0] + x, m[1] + n[1] * y, m[2] + n[2] * y); }
  };
  for (let i = 0; i <= RINGS; i++) ring(i / RINGS, 0);
  for (let i = RINGS; i >= 0; i--) ring(i / RINGS, 3);
  const n = 2 * RINGS + 2;
  for (let i = 0; i < n; i++) for (let s = 0; s < SEG; s++) { const p = i * SEG + s, q = i * SEG + (s + 1) % SEG, r = (i + 1) % n * SEG; f.push(p, r + s, q, q, r + s, r + (s + 1) % SEG); }
  return { v, f };
}

/** Female pelvic organs from the Human Reference Atlas, moved as one rigid block by fitting pelvis to pelvis. */
function female(byName, mesh) {
  const dir = path.join(RAW, 'hra');
  if (!fs.existsSync(dir)) { console.warn('略過女性生殖器官(先執行 npm run fetch-female)'); return; }
  const nodes = new Map(); for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.glb')).sort()) for (const [k, g] of readNodes(path.join(dir, f))) nodes.set(k, g);
  const ours = re => [...byName.values()].filter(s => re.test(s.base)).flatMap(s => s.files.flatMap(f => [...mesh.get(f).pos]));
  const theirs = [...nodes].filter(([k]) => /(pubis|ilium|ischium)_compact|sacrum/.test(k)).flatMap(([, g]) => g.v), hip = ours(/^hip bone$/);
  const T = icp(theirs, [...hip, ...ours(/^sacrum$/)], 900, 6000, false);
  const move = v => { const o = new Float32Array(v.length); for (let i = 0; i < v.length; i += 3) o.set(apply(T, v[i], v[i + 1], v[i + 2]), i); return o; };
  const mid = []; for (let i = 0; i < hip.length; i += 3) if (Math.abs(hip[i]) < 8) mid.push(hip[i], hip[i + 1], hip[i + 2]);
  const bl = centre(move([...nodes].filter(([k]) => /bladder/.test(k)).flatMap(([, g]) => g.v)));
  const list = parseFemale(fs.readFileSync(path.join(ROOT, 'content/female.txt'), 'utf8'));
  for (const w of list) {
    const schematic = w.nodes[0] === '@schematic', v = [], f = [];
    if (schematic) { const g = vagina([...move(nodes.get('VH_F_cervicovaginal_junction').v)], centre(mid)); v.push(...g.v); f.push(...g.f); }
    else for (const n of w.nodes) { const g = nodes.get(n); if (!g) throw new Error(`女性模型找不到 ${n}`); const o = v.length / 3; for (const x of move(g.v)) v.push(x); for (const i of g.f) f.push(i + o); }
    // In the source the full bladder runs through the pubis and bulges in front of it. Flatten it, as an empty bladder, to end behind the symphysis.
    if (/bladder/.test(w.nodes[0])) for (let i = 2; i < v.length; i += 3) v[i] = bl.lo[2] + (v[i] - bl.lo[2]) * (centre(mid).lo[2] - 1 - bl.lo[2]) / (bl.hi[2] - bl.lo[2]);
    const base = w.en.toLowerCase(), key = w.side + '|' + base, id = 'HRA-' + key; if (byName.has(key)) throw new Error(`重名:${w.en}`);
    mesh.set(id, optimise(faceOut(weld({ v: new Float32Array(v), f }))));
    byName.set(key, { en: w.side ? `${w.side === 'l' ? 'Left' : 'Right'} ${base}` : w.en, base, side: w.side, zh: w.zh, sys: 'female', fma: '', files: [id], src: schematic ? 'schematic' : 'hra' });
  }
  console.log(`Human Reference Atlas:${list.length} 個女性結構,骨盆對位誤差 ${T.rms.toFixed(1)} mm`);
}

if (!isMainThread) {
  await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
  parentPort.on('message', id => {
    if (id === null) return parentPort.close();
    parentPort.postMessage({ id, ...optimise(weld(parseObj(path.join(RAW, 'obj', id + '.obj')))) });
  });
} else {
  const t0 = Date.now();
  await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
  const tsv = f => fs.readFileSync(path.join(RAW, f), 'utf8').split('\n').slice(1).filter(Boolean).map(l => l.replace(/\r$/, '').split('\t'));
  // Fallback name for meshes whose OBJ header is blank: the most specific IS-A concept that contains them.
  const concepts = new Map(), size = new Map();
  for (const [, name, fj] of tsv('isa_element_parts.txt')) { size.set(name, (size.get(name) || 0) + 1); concepts.set(fj, [...(concepts.get(fj) || []), name]); }
  const files = fs.readdirSync(path.join(RAW, 'obj')).filter(f => f.endsWith('.obj')).map(f => f.slice(0, -4)).sort();
  const content = f => fs.readFileSync(path.join(ROOT, 'content', f), 'utf8');
  const dict = parseNames(content('names-zh.txt')), muscles = parseMuscles(content('muscles.txt')), notes = parseNotes(content('notes.txt'));

  const byName = new Map(), missing = new Set(), excluded = [];
  for (const id of files) {
    const fd = fs.openSync(path.join(RAW, 'obj', id + '.obj')); const buf = Buffer.alloc(1200); fs.readSync(fd, buf); fs.closeSync(fd);
    const head = buf.toString('latin1');
    let name = head.match(/# English name : (.*)/)?.[1].trim() || '';
    const fma = head.match(/# Concept ID : (.*)/)?.[1].trim() || '';
    if (!name) {
      const cs = [...concepts.get(id)].sort((a, b) => size.get(a) - size.get(b));
      name = cs.find(c => translate(splitSide(c).base, dict)) || cs[0];
      const b = head.match(/Bounds\(mm\): \(([-\d.]+),.*?\)-\(([-\d.]+),/);
      if (!/\b(left|right)\b/i.test(name)) name = `${+b[1] + +b[2] < 0 ? 'right' : 'left'} ${name}`;
    }
    if (FLIP.has(id)) name = name.replace(/\b(left|right)\b/i, w => ({ left: 'right', Left: 'Right', right: 'left', Right: 'Left' })[w]);
    const { side, base } = splitSide(name);
    const sys = classify(base);
    if (sys === null) { excluded.push(name); continue; }
    const zh = translate(base, dict);
    if (!zh) missing.add(base);
    const key = side + '|' + base;
    if (!byName.has(key)) byName.set(key, { en: name[0].toUpperCase() + name.slice(1), base, side, zh: zh || base, sys, fma, files: [] });
    const s = byName.get(key); s.fma ||= fma; s.files.push(id);
  }
  if (missing.size) { console.error('缺少中文名稱:\n' + [...missing].join('\n')); process.exitCode = 1; }

  const queue = [...byName.values()].flatMap(s => s.files).sort((a, b) => fs.statSync(path.join(RAW, 'obj', b + '.obj')).size - fs.statSync(path.join(RAW, 'obj', a + '.obj')).size);
  const mesh = new Map();
  await Promise.all(Array.from({ length: Math.max(1, os.availableParallelism() - 3) }, () => new Promise((res, rej) => {
    const w = new Worker(new URL(import.meta.url)); const next = () => w.postMessage(queue.shift() ?? null);
    w.on('message', m => { mesh.set(m.id, m); next(); }); w.on('error', rej); w.on('exit', res); next();
  })));

  // Source: x = patient's left, y = back, z = up (mm). Viewer: x = patient's left, y = up, z = front.
  for (const m of mesh.values()) for (let i = 0; i < m.pos.length; i += 3) {
    [m.pos[i + 1], m.pos[i + 2]] = [m.pos[i + 2], -m.pos[i + 1]]; [m.nor[i + 1], m.nor[i + 2]] = [m.nor[i + 2], -m.nor[i + 1]];
  }
  await supplement(byName, mesh);
  female(byName, mesh);

  const order = SYSTEMS.map(s => s[0]);
  const structs = [...byName.values()].sort((a, b) => !!a.za - !!b.za || order.indexOf(a.sys) - order.indexOf(b.sys) || a.base.localeCompare(b.base) || a.side.localeCompare(b.side));
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of mesh.values()) for (let i = 0; i < m.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.pos[i]); hi[i % 3] = Math.max(hi[i % 3], m.pos[i]); }
  const q = Math.max(...hi.map((h, k) => h - lo[k])) / 65535;

  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  // One file per system, plus one file that keeps the CC BY-SA supplement separate from the CC BY models.
  const chunks = []; let srcTris = 0, tris = 0;
  for (const sid of [...order, 'zanatomy']) {
    const list = structs.filter(s => (s.za ? 'zanatomy' : s.sys) === sid); if (!list.length) continue;
    const ms = list.flatMap(s => s.files.map(f => [s, mesh.get(f)]));
    const nv = ms.reduce((a, [, m]) => a + m.pos.length / 3, 0), ni = ms.reduce((a, [, m]) => a + m.idx.length, 0);
    const P = new Uint16Array(nv * 4), N = new Int8Array(nv * 4), I = new Uint32Array(ni); let v0 = 0, i0 = 0;
    for (const [s, m] of ms) {
      s.lo ||= [Infinity, Infinity, Infinity]; s.hi ||= [-Infinity, -Infinity, -Infinity];
      const id = structs.indexOf(s), n = m.pos.length / 3;
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) { const p = m.pos[i * 3 + k]; P[(v0 + i) * 4 + k] = Math.round((p - lo[k]) / q); N[(v0 + i) * 4 + k] = m.nor[i * 3 + k]; s.lo[k] = Math.min(s.lo[k], p); s.hi[k] = Math.max(s.hi[k], p); }
        P[(v0 + i) * 4 + 3] = id;
      }
      for (let i = 0; i < m.idx.length; i++) I[i0 + i] = m.idx[i] + v0;
      v0 += n; i0 += m.idx.length; srcTris += m.src; tris += m.idx.length / 3;
    }
    const enc = [[P, nv, 8, 'ATTRIBUTES'], [N, nv, 4, 'ATTRIBUTES'], [I, ni, 4, 'TRIANGLES']].map(([a, c, st, mode]) => MeshoptEncoder.encodeGltfBuffer(new Uint8Array(a.buffer), c, st, mode));
    fs.writeFileSync(path.join(OUT, sid + '.bin'), Buffer.concat(enc));
    chunks.push({ file: sid + '.bin', sys: sid, nv, ni, bytes: enc.map(e => e.length) });
    console.log(sid.padEnd(12), String(list.length).padStart(4), '結構', String(Math.round(ni / 3000)).padStart(5) + 'k tris', (enc.reduce((a, e) => a + e.length, 0) / 1e6).toFixed(2) + ' MB');
  }

  const used = new Set();
  const structures = structs.map(s => {
    const c = s.lo.map((l, k) => (l + s.hi[k]) / 2), o = { en: s.en, zh: s.zh, side: s.side, sys: order.indexOf(s.sys), fma: s.fma,
      region: s.sys === 'female' ? 'TR' : regionOf(s.base, [c[0], c[2], c[1]]), c: c.map(x => +x.toFixed(1)), r: +(Math.hypot(...s.lo.map((l, k) => s.hi[k] - l)) / 2).toFixed(1) };
    if (s.sys === 'muscular') { const m = muscles.findIndex(m => m.keys.some(k => k.test(s.base))); if (m >= 0) { o.m = m; used.add(m); } }
    const n = notes.find(n => n.re.test(s.base)); if (n) o.note = n.text;
    if (s.za) o.src = 'za'; else if (s.src) o.src = s.src;
    // "key" structures are the ones worth quizzing by default; the rest are fine branches and segments.
    o.key = !!(s.za || s.src || o.note || o.m !== undefined || (['skeletal', 'nervous', 'urogenital', 'endocrine', 'digestive', 'senses'].includes(s.sys) && !/屬支|膽管|牙|門齒|臼齒|犬齒|趾骨|指骨|種子骨|中央管|交通支|帶$/.test(s.zh))) || undefined;
    return o;
  });
  const manifest = { source: 'BodyParts3D 4.0, © The Database Center for Life Science, CC BY 4.0', supplement: 'Z-Anatomy, CC BY-SA 4.0', origin: lo, q, systems: SYSTEMS.map(([id, zh, en, color]) => ({ id, zh, en, color })), chunks, structures,
    muscles: muscles.map(({ keys, ...m }, i) => ({ ...m, model: used.has(i) })), bank: parseBank(content('bank.txt')) };
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));
  const unusedNotes = notes.filter(n => !structs.some(s => n.re.test(s.base)));
  console.log({ structures: structs.length, excluded: excluded.length, srcTris, tris, seconds: (Date.now() - t0) / 1000 });
  console.log('無模型肌肉:', muscles.filter((_, i) => !used.has(i)).map(m => m.zh).join('、'));
  console.log('無肌肉資料:', [...new Set(structs.filter((s, i) => s.sys === 'muscular' && structures[i].m === undefined).map(s => s.zh))].join('、'));
  if (unusedNotes.length) console.log('未對應的重點:', unusedNotes.map(n => n.re.source).join('  '));
}
