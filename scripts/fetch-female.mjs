// Downloads the female pelvic organs of the Human Reference Atlas (CC BY 4.0). Versions are pinned.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const OUT = path.join(import.meta.dirname, '../data/raw/hra');
const FILES = { 'uterus-female/v1.2': '3d-vh-f-uterus.glb', 'ovary-female-left/v1.3': '3d-vh-f-ovary-l.glb', 'ovary-female-right/v1.3': '3d-vh-f-ovary-r.glb', 'fallopian-tube-female-left/v1.2': '3d-vh-f-fallopian-tube-l.glb', 'fallopian-tube-female-right/v1.2': '3d-vh-f-fallopian-tube-r.glb', 'urinary-bladder-female/v1.2': '3d-vh-f-urinary-bladder.glb', 'pelvis-female/v1.3': '3d-vh-f-pelvis.glb' };
fs.mkdirSync(OUT, { recursive: true });
await Promise.all(Object.entries(FILES).map(async ([dir, f]) => {
  const r = await fetch(`https://cdn.humanatlas.io/digital-objects/ref-organ/${dir}/assets/${f}`); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()); if (b.toString('latin1', 0, 4) !== 'glTF') throw new Error(`${f}: 不是 GLB`);
  fs.writeFileSync(path.join(OUT, f), b); console.log(f, b.length, createHash('sha256').update(b).digest('hex'));
}));
