import { FLOOR, mix, point, solve } from '../src/pose.js';
import { softSegments } from '../src/skin.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { classify, splitSide, translate, parseNames, parseSupplement } from '../scripts/lib.mjs';
import { buildTraining } from '../scripts/training.mjs';
import { filterMoves, forLine, lineIds, recommend } from '../src/train.js';
import { checkSpelling, choose, conceptCards, distractors, grade, groupStructures, isWeak } from '../src/quiz-core.js';

const dict = parseNames(fs.readFileSync(new URL('../content/names-zh.txt', import.meta.url), 'utf8'));
const M = JSON.parse(fs.readFileSync(new URL('../public/data/manifest.json', import.meta.url)));
const groups = groupStructures(M.structures);

test('look-alike names land in the right system', () => {
  for (const [n, s] of Object.entries({ 'abductor pollicis longus': 'muscular', 'adductor magnus': 'muscular', 'third ventricle': 'nervous', 'wall of ventricle': 'heart', gallbladder: 'digestive', 'urinary bladder': 'urogenital',
    'flexor retinaculum of wrist': 'joints', 'optic part of retina': 'senses', 'deferent duct': 'urogenital', 'pancreatic duct': 'digestive', 'plantar arch': 'arterial', 'plantar venous arch of foot': 'venous', 'hair of head': null }))
    assert.equal(classify(n), s, n);
});
test('side and composed Chinese names', () => {
  assert.deepEqual(splitSide('Trunk of left coronary artery'), { side: 'l', base: 'trunk of coronary artery' });
  assert.equal(translate('intervertebral disk of fifth lumbar vertebra', dict), '椎間盤 L5–S1');
  assert.equal(translate('intervertebral disk of twelfth thoracic vertebra', dict), '椎間盤 T12–L1');
  assert.equal(translate('distal phalanx of big toe', dict), '大拇趾遠節趾骨');
  assert.equal(translate('nonsense', dict), null);
});
test('every structure has a Chinese name, system and geometry', () => {
  for (const s of M.structures) { assert.match(s.zh, /\p{Script=Han}/u, s.en); assert.ok(M.systems[s.sys] && s.r > 0 && s.c.every(Number.isFinite), s.en); }
});
test('left/right copies are mirrored to the correct side', () => {
  const bad = M.structures.filter(s => s.side && Math.abs(s.c[0]) > 60 && (s.side === 'l') !== (s.c[0] > 0)).map(s => s.en);
  assert.deepEqual(bad, []);
});
test('muscle names match the muscle card they are linked to', () => {
  const linked = groups.filter(g => g.m !== undefined).map(g => `${g.zh} -> ${M.muscles[g.m].zh}`);
  const bad = linked.filter(l => { const [a, b] = l.split(' -> '); return !a.includes(b.replace(/\(.*/, '')) && !/豎脊肌|提肛肌/.test(b); });
  assert.deepEqual(bad, []);
});
test('concept questions have 3 distinct wrong options and one right answer', () => {
  const cards = conceptCards(M); assert.ok(cards.length > 300, String(cards.length));
  assert.equal(new Set(cards.map(c => c.key)).size, cards.length);
  for (const c of cards) { assert.ok(!c.wrong.includes(c.a), c.key); assert.ok(new Set(c.wrong).size >= 3, `${c.key}: ${c.wrong}`); }
});
test('picture questions never offer two identical options', () => {
  for (const g of groups) { const d = distractors(g, groups); assert.equal(new Set([g.zh, ...d.map(x => x.zh)]).size, 4, g.en); }
});
test('spelling accepts typos in English but not a different structure', () => {
  const c = { zh: '肱骨', en: 'Humerus' };
  assert.equal(checkSpelling('humerus', c), 'exact'); assert.equal(checkSpelling('肱骨', c), 'exact'); assert.equal(checkSpelling('humerous', c), 'close');
  assert.equal(checkSpelling('', c), 'wrong'); assert.equal(checkSpelling('femur', c), 'wrong'); assert.equal(checkSpelling('股骨', c), 'wrong');
  assert.equal(checkSpelling('ulna', { zh: '尺骨', en: 'Ulna' }), 'exact');
});
test('missed cards come back first and leave the weak list once learned', () => {
  const st = {}, cards = ['a', 'b', 'c'].map(key => ({ key }));
  grade(st, 'a', true, 0); grade(st, 'b', false, 0);
  assert.deepEqual(choose(cards, st, 3, 1).map(c => c.key), ['b', 'c', 'a']);
  assert.ok(isWeak(st.b)); grade(st, 'b', true, 1); grade(st, 'b', true, 2); assert.ok(!isWeak(st.b));
});

test('supplement structures are marked, complete and in the right region', () => {
  const za = M.structures.filter(s => s.src === 'za'), find = n => za.find(s => s.en === n);
  const want = parseSupplement(fs.readFileSync(new URL('../content/supplement.txt', import.meta.url), 'utf8'));
  assert.equal(new Set(za.map(s => s.zh)).size, new Set(want.map(w => w.zh)).size);
  assert.deepEqual(M.structures.filter(s => !s.src && s.fma === undefined), []);
  for (const [n, r] of Object.entries({ 'Left tibionavicular ligament (deltoid)': 'LL', 'Left maxillary artery': 'HN', 'Right ulnar nerve': 'UL', 'Left sciatic nerve': 'LL', 'Left temporalis': 'HN', 'Left latissimus dorsi': 'UL' })) assert.equal(find(n)?.region, r, n);
  assert.deepEqual(M.muscles.filter(m => m.model === false).map(m => m.zh), []);
});
test('supplement tissue sits next to the bones it belongs to', () => {
  // Bounding-sphere centres in mm: a registration failure would be off by 40 mm or more.
  const at = n => M.structures.find(s => s.en === n), gap = (a, b) => Math.hypot(...at(a).c.map((x, k) => x - at(b).c[k]));
  for (const [a, b, max] of [['Left annular ligament of radius', 'Right annular ligament of radius', 600], ['Left lateral meniscus', 'Left medial meniscus', 45], ['Left anterior cruciate ligament', 'Left posterior cruciate ligament', 25], ['Left anterior cruciate ligament', 'Left patella', 70], ['Right ligament of head of femur', 'Right acetabular labrum', 41]]) assert.ok(gap(a, b) < max, `${a} / ${b}: ${gap(a, b).toFixed(0)} mm`);
});

test('female organs keep their normal relations and their source label', () => {
  const at = n => M.structures.find(s => s.en === n), [ut, cx, bl, va, re] = ['Fundus of uterus', 'Cervix of uterus', 'Female urinary bladder', 'Vagina', 'Rectum'].map(at);
  const F = M.structures.filter(s => M.systems[s.sys].id === 'female');
  assert.ok(F.length === 24 && F.every(s => s.src === (s.en === 'Vagina' ? 'schematic' : 'hra') && s.region === 'TR'));
  assert.ok(ut.c[2] > cx.c[2], 'uterus is anteverted'); assert.ok(bl.c[1] < ut.c[1] && bl.c[2] > cx.c[2], 'bladder lies below the fundus and in front of the cervix');
  assert.ok(va.c[1] < cx.c[1] && va.c[2] > re.c[2], 'vagina is below the cervix and in front of the rectum');
  assert.ok(at('Left ovary').c[0] > 20 && at('Right ovary').c[0] < -20);
});

const T = JSON.parse(fs.readFileSync(new URL('../public/data/training.json', import.meta.url)));
test('training.json matches the content files and the current models', () => {
  const read = f => fs.readFileSync(new URL('../content/' + f, import.meta.url), 'utf8');
  assert.deepEqual(JSON.parse(JSON.stringify(buildTraining(read('lines.txt'), read('exercises.txt'), read('muscles.txt'), M.structures, 2, read('demos.txt')))), T, 'run npm run training');
  assert.equal(new Set(T.exercises.map(x => x.id)).size, T.exercises.length);
});
test('every limb and trunk muscle has at least one exercise', () => {
  const skip = /serratus posterior|anal sphincter/i;
  assert.deepEqual(M.structures.filter((s, i) => s.sys === 2 && s.region !== 'HN' && !skip.test(s.en) && !recommend(T, T.target[i]).length).map(s => s.en), []);
});
test('parts of a muscle get their own exercises', () => {
  const first = n => recommend(T, T.target[M.structures.findIndex(s => s.en === n)])[0].id;
  assert.equal(first('Spinal part of left deltoid'), 'reverse-fly'); assert.equal(first('Acromial part of left deltoid'), 'lateral-raise');
});
test('every plane and anti-movement has upper and lower body options', () => {
  for (const facet of ['sag', 'fro', 'tra', 'af', 'ar']) for (const region of ['UL', 'LL']) assert.ok(filterMoves(T, { facet, region }).length >= 3, `${region} ${facet}`);
  for (const facet of ['ae', 'ax']) assert.ok(filterMoves(T, { facet }).length >= 3, facet);
});
test('fascial lines cross to the other side where they should, and have exercises', () => {
  const line = id => T.lines.find(l => l.id === id), sides = (id, re) => [...new Set(lineIds(line(id), M.structures, 'l').filter(i => re.test(M.structures[i].en)).map(i => M.structures[i].side))];
  assert.deepEqual(sides('bfl', /latissimus/), ['l']); assert.deepEqual(sides('bfl', /gluteus maximus/), ['r']);
  assert.deepEqual(sides('spl', /rhomboid/), ['r']); assert.deepEqual(sides('spl', /internal oblique/), ['l']); assert.deepEqual(sides('sbl', /soleus/), ['l']);
  for (const l of T.lines) assert.ok(forLine(T, l).length >= 4, l.zh);
});

test('every exercise has watch points, and every demo is anatomically possible', () => {
  const LIMIT = { foot: -15, hand: 0, wrist: 15 }, bad = [];
  for (const x of T.exercises) {
    assert.ok(x.watch.length >= 2 && x.watch.every(w => w.text.includes(' → ')), `${x.id}: watch points`);
    if (!x.demo) continue;
    const P = x.demo.poses; let prev;
    for (let i = 0; i < P.length - 1; i++) for (let t = 0; t <= 1; t += .05) {
      const s = solve(mix(P[i], P[i + 1], t)), at = {};
      for (const n of ['head', 'knee', 'ankle', 'foot', 'elbow', 'wrist', 'hand', 'hip']) for (const k of ['l', 'r']) {
        const p = at[n + k] = point(s, `${n}.${k}`), y = p[1] - FLOOR;
        if (y < (LIMIT[n] ?? 20)) bad.push(`${x.id} ${n}.${k} goes ${Math.round(y)} mm below the floor line`);
        if (prev && Math.hypot(...p.map((v, j) => v - prev[n + k][j])) > 160) bad.push(`${x.id} ${n}.${k} jumps`);
      }
      if (s.miss > 60) bad.push(`${x.id} hand or foot misses its target by ${Math.round(s.miss)} mm`);
      prev = at;
    }
  }
  assert.deepEqual([...new Set(bad)], []);
  assert.ok(T.exercises.filter(x => x.demo).length >= 95);
});
test('limb muscles follow the joints they cross', () => {
  assert.deepEqual(softSegments('humeral head of pronator teres', 'UL'), ['upperarm', 'forearm', 'hand', 'fingers']);
  assert.deepEqual(softSegments('teres major', 'UL'), ['girdle', 'upperarm']);
  assert.deepEqual(softSegments('rectus femoris', 'LL'), ['pelvis', 'thigh', 'shank']);
});
