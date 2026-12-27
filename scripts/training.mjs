// Turns content/lines.txt and content/exercises.txt into public/data/training.json.
// Needs only the published manifest, so exercises can be edited without the raw model downloads.
import fs from 'node:fs';
import path from 'node:path';
import { splitSide, parseMuscles } from './lib.mjs';
import { align, parsePose, solve, POINT_NAMES } from '../src/pose.js';
const ROOT = path.resolve(import.meta.dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
export const FACETS = { sag: '矢狀面', fro: '額狀面', tra: '水平面', ae: '抗伸展', ax: '抗屈曲', af: '抗側屈', ar: '抗旋轉', mob: '伸展與活動度' };
const rows = t => t.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));

/** content/demos.txt -> Map(exercise id -> { view, sec, hold, props, poses, watch }). */
export function parseDemos(text, errors) {
  const macros = {}, out = new Map(); let d;
  rows(text).forEach(l => {
    try {
      let m;
      if ((m = l.match(/^@macro (\w+)=(.+)$/))) macros[m[1]] = parsePose(m[2], macros);
      else if (l[0] === '@') { const [id, view, sec, props] = l.slice(1).split('|'); d = { id, view, sec: parseFloat(sec) || 0, hold: /h$/.test(sec), props: props.split(';').filter(Boolean), poses: [], watch: [] }; if (out.has(id)) throw new Error('重複的示範'); out.set(id, d); }
      else if (l[0] === '>') { const p = parsePose(l.slice(1), macros, d.poses.at(-1)); d.poses.push(p); const e = solve(p).miss; if (e > 12) throw new Error(`第 ${d.poses.length} 個姿勢的手或腳碰不到目標,差 ${Math.round(e)} mm`); }
      else if (l[0] === '!') { const [at, text] = l.slice(1).trim().split('|'); if (!POINT_NAMES.includes(at.split('.')[0])) throw new Error(`未知的部位 ${at}`); d.watch.push({ at, text }); }
      else throw new Error(`看不懂「${l}」`);
    } catch (e) { errors.push(`示範 ${d?.id ?? ''}:${e.message}`); }
  });
  for (const x of out.values()) {
    try { align(x.poses); } catch (e) { errors.push(`示範 ${x.id}:${e.message}`); }
    if (x.view !== '-' && x.poses.length < 2) errors.push(`示範 ${x.id}:至少要兩個姿勢`); if (x.watch.length < 2) errors.push(`示範 ${x.id}:至少要兩個注意重點`); }
  return out;
}

export function buildTraining(linesText, exText, musclesText, structures, muscular, demosText) {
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
  const demos = parseDemos(demosText, errors);
  for (const x of exercises) { const d = demos.get(x.id); if (!d) { errors.push(`${x.id}:缺少示範或注意重點`); continue; } const { id, poses, view, sec, hold, props, watch } = d; demos.delete(id); x.watch = watch; if (view !== '-') x.demo = { view, sec, hold, props, poses }; }
  for (const id of demos.keys()) errors.push(`示範 ${id}:沒有這個動作、${T.exercises.filter(x => x.demo).length} 個 3D 示範`);
  if (errors.length) throw new Error([...new Set(errors)].join('\n'));
  return { facets: FACETS, targets, target, lines, exercises };
}

if (process.argv[1] === import.meta.filename) {
  const M = JSON.parse(read('public/data/manifest.json')), T = buildTraining(read('content/lines.txt'), read('content/exercises.txt'), read('content/muscles.txt'), M.structures, M.systems.findIndex(s => s.id === 'muscular'), read('content/demos.txt'));
  fs.writeFileSync(path.join(ROOT, 'public/data/training.json'), JSON.stringify(T));
  console.log(`${T.lines.length} 條筋膜線、${T.exercises.length} 個動作`);
  const used = new Set(T.exercises.flatMap(x => [...x.p, ...x.s]));
  console.log('沒有動作的肌肉:', [...new Set(M.structures.flatMap((s, i) => (s.sys === 2 && !used.has(T.target[i]) ? [s.zh] : [])))].join('、'));
}
