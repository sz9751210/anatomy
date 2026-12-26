// Minimal reader for the supplement chunks: one node, one primitive, EXT_meshopt_compression, quantised.
import fs from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const MAXV = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function open(file) {
  const b = fs.readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl)), bin = b.subarray(28 + jl);
  const view = i => {
    const v = j.bufferViews[i], e = v.extensions?.EXT_meshopt_compression;
    if (!e) return Uint8Array.from(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength));
    const out = new Uint8Array(e.count * e.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, e.count, e.byteStride, new Uint8Array(bin.subarray(e.byteOffset || 0, (e.byteOffset || 0) + e.byteLength)), e.mode, e.filter);
    return out;
  };
  const acc = i => {
    const a = j.accessors[i], T = TYPES[a.componentType], n = SIZE[a.type], raw = view(a.bufferView), stride = (j.bufferViews[a.bufferView].byteStride || n * T.BYTES_PER_ELEMENT) / T.BYTES_PER_ELEMENT;
    const src = new T(raw.buffer, a.byteOffset || 0), out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = a.normalized ? Math.max(-1, src[k * stride + c] / MAXV[a.componentType]) : src[k * stride + c];
    return out;
  };
  return { j, acc };
}
/** Plain GLB with untransformed named nodes -> Map(node name -> { v (mm), f }). */
export function readNodes(file) {
  const { j, acc } = open(file), out = new Map();
  for (const n of j.nodes) {
    if (n.rotation || n.matrix || n.translation || n.scale) throw new Error('unsupported node transform');
    if (n.mesh === undefined) continue;
    const v = [], f = [];
    for (const p of j.meshes[n.mesh].primitives) { const o = v.length / 3; for (const x of acc(p.attributes.POSITION)) v.push(x * 1000); for (const i of acc(p.indices)) f.push(i + o); }
    out.set(n.name, { v, f });
  }
  return out;
}
export async function readChunk(file) {
  await MeshoptDecoder.ready;
  const { j, acc } = open(file), node = j.nodes[0], p = j.meshes[0].primitives[0], pos = acc(p.attributes.POSITION), t = node.translation || [0, 0, 0], s = node.scale || [1, 1, 1];
  if (node.rotation || node.matrix) throw new Error('unsupported node transform');
  for (let i = 0; i < pos.length; i++) pos[i] = (pos[i] * s[i % 3] + t[i % 3]) * 1000; // metres -> mm
  return { pos, id: acc(p.attributes._ID), idx: Uint32Array.from(acc(p.indices)), extras: node.extras };
}
/** Split a chunk into { v, f } per mesh index. */
export function splitMeshes({ pos, id, idx }) {
  const out = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    const k = id[idx[i] * 2]; let m = out.get(k); if (!m) out.set(k, (m = { v: [], f: [], map: new Map() }));
    for (let c = 0; c < 3; c++) { const a = idx[i + c]; let n = m.map.get(a); if (n === undefined) { n = m.v.length / 3; m.map.set(a, n); m.v.push(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]); } m.f.push(n); }
  }
  return out;
}
