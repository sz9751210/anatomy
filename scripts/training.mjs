// Turns content/lines.txt and content/exercises.txt into public/data/training.json.
// Needs only the published manifest, so exercises can be edited without the raw model downloads.
import fs from 'node:fs';
import path from 'node:path';
import { splitSide, parseMuscles } from './lib.mjs';
const ROOT = path.resolve(import.meta.dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
export const FACETS = { sag: '矢狀面', fro: '額狀面', tra: '水平面', ae: '抗伸展', ax: '抗屈曲', af: '抗側屈', ar: '抗旋轉', mob: '伸展與活動度' };
const rows = t => t.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));

export function buildTraining(linesText, exText, musclesText, structures, muscular) {
  const base = structures.map(s => splitSide(s.en).base), errors = [];
  const cards = parseMuscles(musclesText), targets = cards.map(m => ({ en: m.en, zh: m.zh }));
  const custom = [], alias = [], sets = {}, moves = [];
  for (const l of rows(exText)) {
    let m;
    if ((m = l.match(/^@target ([^|]+)\|([^|]+)\|(.+)$/))) { targets.push({ en: m[1], zh: m[2] }); custom.push([new RegExp(m[3]), targets.length - 1]); }
    else if ((m = l.match(/^@alias (.+)\|([^|]+)$/))) alias.push([new RegExp(m[1]), m[2]]);
    else if ((m = l.match(/^@set (\w+)=(.+)$/))) sets[m[1]] = m[2];
    else moves.push(l.split('|'));
  }
  const find = n => { const i = targets.findIndex(t => t.en === n); if (i < 0) errors.push(`找不到肌肉「${n}」`); return i; };
  const list = t => [...new Set(t.split(';').filter(Boolean).flatMap(x => (sets[x] || x).split(';')).map(find))];
  // Most specific first: named part, then small muscle -> neighbour, then the muscle card.
  const target = structures.map((s, i) => {
    if (s.sys !== muscular) return -1;
    const c = custom.find(([re]) => re.test(base[i])); if (c) return c[1];
    const a = alias.find(([re]) => re.test(base[i])); if (a && s.m === undefined) return find(a[1]);
    return s.m ?? -1;
  });
  const lines = [];
  for (const l of rows(linesText)) {
    if (l[0] === '@') { const [id, zh, en, color, level, view, func] = l.slice(1).split('|'); lines.push({ id, zh, en, color, level, view, func, stations: [] }); continue; }
    const a = l.indexOf('|'), b = l.indexOf('|', a + 1), re = new RegExp(l.slice(b + 1)), cross = l.slice(0, a) === 'c';
    const ids = structures.flatMap((s, i) => (s.sys <= muscular && re.test(base[i]) ? [i] : [])), L = lines.at(-1);
    if (!ids.length) errors.push(`${L.zh}:「${l.slice(a + 1, b)}」沒有對應的結構`);
    L.stations.push({ zh: l.slice(a + 1, b), cross, ids });
  }
  const exercises = moves.map(f => {
    const [id, zh, en, facets, region, equip, level, p, s, ln, how, care] = f;
    if (f.length !== 12) errors.push(`${id}:應有 12 欄,實際 ${f.length} 欄`);
    const x = { id, zh, en, facets: facets.split(','), region: region.split(','), equip: equip.split(','), level: +level, p: list(p), s: list(s || ''), lines: (ln || '').split(',').filter(Boolean), how, care };
    x.s = x.s.filter(t => !x.p.includes(t));
    for (const c of x.facets) if (!FACETS[c]) errors.push(`${id}:未知的面向 ${c}`);
    for (const c of x.lines) if (!lines.some(l => l.id === c)) errors.push(`${id}:未知的筋膜線 ${c}`);
    return x;
  });
  if (errors.length) throw new Error([...new Set(errors)].join('\n'));
  return { facets: FACETS, targets, target, lines, exercises };
}

if (process.argv[1] === import.meta.filename) {
  const M = JSON.parse(read('public/data/manifest.json')), T = buildTraining(read('content/lines.txt'), read('content/exercises.txt'), read('content/muscles.txt'), M.structures, M.systems.findIndex(s => s.id === 'muscular'));
  fs.writeFileSync(path.join(ROOT, 'public/data/training.json'), JSON.stringify(T));
  console.log(`${T.lines.length} 條筋膜線、${T.exercises.length} 個動作`);
  const used = new Set(T.exercises.flatMap(x => [...x.p, ...x.s]));
  console.log('沒有動作的肌肉:', [...new Set(M.structures.flatMap((s, i) => (s.sys === 2 && !used.has(T.target[i]) ? [s.zh] : [])))].join('、'));
}
