// Downloads only the Z-Anatomy GLB chunks that content/supplement.txt needs, and checks each SHA-256.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseSupplement } from './lib.mjs';
const ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.join(ROOT, 'data/raw/zanatomy');
const BASE = 'https://raw.githubusercontent.com/authorOd/3d-anatomy-atlas/main/packages/data/releases/1.2.0/';
fs.mkdirSync(OUT, { recursive: true });
const get = async (p, sha) => {
  const r = await fetch(BASE + p); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (sha && createHash('sha256').update(b).digest('hex') !== sha) throw new Error(`${p}: SHA-256 不符`);
  return b;
};
const mf = await get('manifest.json'), m = JSON.parse(mf), nf = await get('names/en.json'), names = JSON.parse(nf).entries;
fs.writeFileSync(path.join(OUT, 'manifest.json'), mf); fs.writeFileSync(path.join(OUT, 'en.json'), nf);
const want = new Set(parseSupplement(fs.readFileSync(path.join(ROOT, 'content/supplement.txt'), 'utf8')).map(s => s.src));
const need = new Set(m.structures.filter(s => s.meshes && want.has(names[s.id]?.name)).flatMap(s => s.meshes));
const chunks = m.chunks.filter(c => [...need].some(i => i >= c.meshStart && i < c.meshStart + c.meshCount));
// Bones are only used to register the two bodies, so the light version is enough.
const jobs = [...chunks.map(c => [c, 'standard']), ...m.chunks.filter(c => c.system === 'skeletal').map(c => [c, 'economy'])];
let bytes = 0;
await Promise.all(jobs.map(async ([c, q]) => { const b = await get(c.files[q].path, c.files[q].sha256); bytes += b.length; fs.writeFileSync(path.join(OUT, c.id + '.glb'), b); }));
console.log(`${jobs.length} 個檔案,${(bytes / 1e6).toFixed(1)} MB,SHA-256 全部相符`);
