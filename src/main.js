import { Viewer } from './viewer.js';
import { groupStructures } from './quiz-core.js';
import { QuizUI } from './quiz-ui.js';
import { TrainUI } from './train.js';
import { Demo } from './demo.js';
import { h, $, store, fill as put } from './util.js';

const REGIONS = { all: '全身', HN: '頭頸', TR: '軀幹', UL: '上肢', LL: '下肢' };
const TOUCH = matchMedia('(pointer: coarse)').matches;
const DEFAULT_SYS = ['skeletal', 'joints', 'muscular'];
const HILITE = [70, 214, 190];

const app = {
  sys: new Set(), hidden: new Set(), sel: new Set(), iso: null, region: 'all', peel: 1, others: 1, labels: false,
  fav: new Set(store.get('fav', [])), notes: store.get('notes', {}), views: store.get('views', []), lang: store.get('lang', 'both'), quizScene: null,
};

const res = await fetch('data/manifest.json');
if (!res.ok) { $('#status').textContent = '找不到模型資料,請先執行 npm run data。'; throw new Error('manifest missing'); }
const M = app.m = await res.json();
const tr = await fetch('data/training.json').catch(() => null), T = tr?.ok ? await tr.json() : { facets: {}, targets: [], target: M.structures.map(() => -1), lines: [], exercises: [] };
const S = M.structures, groups = app.groups = groupStructures(S);
const groupOf = []; groups.forEach(g => g.ids.forEach(i => (groupOf[i] = g)));
app.groupOf = groupOf;
const rgb = M.systems.map(s => [1, 3, 5].map(k => parseInt(s.color.slice(k, k + 2), 16)));
const v = app.viewer = new Viewer($('#gl'), M);

app.name = g => (app.lang === 'zh' ? g.zh : app.lang === 'en' ? g.en : `${g.zh} ${g.en}`);
const layerOf = s => (s.m === undefined ? 3 : M.muscles[s.m].layer);
const tint = i => { // small per-structure variation so that neighbours can be told apart
  const c = rgb[S[i].sys], f = .86 + ((groups.indexOf(groupOf[i]) * 37) % 29) / 100;
  return c.map(x => Math.min(255, Math.round(x * f)));
};
const TINT = S.map((_, i) => tint(i));

function visible(i) {
  const s = S[i];
  if (app.hidden.has(i)) return false;
  if (app.sel.has(i)) return true;
  if (!app.sys.has(s.sys)) return false;
  if (app.region !== 'all' && s.region !== app.region && M.systems[s.sys].id !== 'skin' && !(app.region === 'TR' && /hip bone$/.test(s.en))) return false; // the pelvis belongs to trunk and leg
  return M.systems[s.sys].id !== 'muscular' || layerOf(s) >= app.peel;
}
app.repaint = () => {
  const q = app.quizScene, demo = app.demo.x;
  v.paint(i => {
    if (demo) { // bones, ligaments and muscles only: the other systems do not follow the pose
      const id = M.systems[S[i].sys].id, t = app.tone?.get(i); if (!['skeletal', 'joints', 'muscular'].includes(id)) return [0, 0, 0, 0];
      return t ? [...t, 255] : id === 'muscular' ? [150, 112, 108, app.demo.xray ? 26 : 255] : [...TINT[i], 255];
    }
    if (q) { const a = q.alpha(i); return [...(q.lit?.has(i) ? HILITE : TINT[i]), a]; }
    const on = app.sel.has(i);
    if (app.iso && !app.iso.has(i)) return [...TINT[i], app.others < 1 && visible(i) ? Math.round(app.others * 90) : 0];
    if (!visible(i)) return [0, 0, 0, 0];
    const a = !on && app.sel.size && app.others < 1 ? Math.round(app.others * 200) : 255;
    return [...(on ? app.tone?.get(i) ?? HILITE : TINT[i]), a];
  });
};

/* ---------- selection ---------- */
app.select = (ids, { fly = false, reveal = false } = {}) => {
  app.stopDemo();
  app.sel = new Set(ids); app.textCard = null; app.card = null; app.tone = null;
  if (reveal) { ids.forEach(i => app.hidden.delete(i)); if (app.iso && !ids.every(i => app.iso.has(i))) app.iso = null; if (ids.length && app.others === 1) setOthers(.15); }
  if (fly && ids.length) v.focus(ids, { dir: app.outward(ids), pad: 1.6, min: 60 });
  app.repaint(); renderCard(); markTree();
};
/** Highlight a set of structures with its own colours and its own card (fascial lines, exercises). */
app.show = (ids, { tone, dir }, card) => {
  app.select(ids, { reveal: true }); app.tone = tone; app.card = card; ids.length && v.focus(ids, { dir, pad: 1.15, min: 90 });
  app.repaint(); renderCard(); $('#right').scrollTop = 0;
};
app.demo = new Demo(app);
app.startDemo = x => { v.setClip(null); $('#labels').replaceChildren(); if (app.demo.start(x)) app.repaint(); };
app.stopDemo = () => { if (!app.demo.x) return; app.demo.stop(); if (clip.value) v.setClip(clip.value, cut.value / 100); };
const train = new TrainUI(app, T);
/** Look from whichever side of the body the structure is nearest to. */
app.outward = ids => {
  const { c } = v.bounds(ids), x = ids.length > 1 ? 0 : c[0], z = c[2] - (Math.abs(c[0]) > 170 ? 60 : 95);
  if (S[ids[0]].region === 'LL' && c[1] < 90) return [x * .5, 120, 90];
  return Math.hypot(x, z) < 18 ? [0, 0, 1] : [x * .7, 12, z < -14 ? Math.min(z, -60) : Math.max(z, 60)];
};

let down = null;
const canvas = $('#gl');
canvas.addEventListener('pointerdown', e => (down = [e.clientX, e.clientY]));
canvas.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || e.button) return;
  const id = v.pick(e.clientX, e.clientY);
  if (app.quizScene) return app.quizScene.onPick?.(id);
  if (e.shiftKey || e.metaKey || e.ctrlKey) { const s = new Set(app.sel); if (id >= 0) s.has(id) ? s.delete(id) : s.add(id); app.select([...s]); }
  else if (id >= 0 || !app.demo.x) app.select(id >= 0 ? [id] : []);
});
canvas.addEventListener('dblclick', () => !app.quizScene && app.sel.size && v.focus([...app.sel], { pad: 1.6 }));

const act = app.act = {
  hide() { app.sel.forEach(i => app.hidden.add(i)); app.select([]); },
  isolate() { app.iso = app.iso ? null : new Set(app.sel); if (app.iso?.size === 0) app.iso = null; app.repaint(); renderCard(); if (app.iso) v.focus([...app.iso], { pad: 1.6 }); },
  focus() { v.focus([...app.sel], { pad: 1.6 }); },
  reset() {
    app.hidden.clear(); app.iso = null; app.region = 'all'; app.peel = 1; app.sys = new Set(M.systems.flatMap((s, i) => (DEFAULT_SYS.includes(s.id) ? [i] : [])));
    setOthers(1); clip.value = ''; cut.value = 50; cut.hidden = true; v.setClip(null); app.select([]); renderLeft(); renderTools(); v.view('front');
  },
};
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey || app.quizScene) return;
  const f = { h: act.hide, i: act.isolate, f: act.focus, Escape: () => app.select([]) }[e.key];
  if (f && (e.key === 'Escape' || app.sel.size)) { e.preventDefault(); f(); }
});

/* ---------- left panel ---------- */
let treeRows = new Map(), leftTab = 'sys';
const row = g => {
  const b = h('button', { class: 'row', onclick: () => pickGroup(g) }, h('span', { textContent: app.name(g) }), app.fav.has(g.key) ? h('i', { textContent: '★' }) : null);
  treeRows.set(g, b); return b;
};
const pickGroup = g => app.select(g.ids, { fly: true, reveal: true });
const pickText = i => { app.select([]); app.textCard = i; renderCard(); };
const textRow = i => h('button', { class: 'row', onclick: () => pickText(i) }, h('span', { textContent: app.name(M.muscles[i]) }), h('small', { textContent: '無模型' }));

function search(q) {
  const t = q.trim().toLowerCase(), words = t.split(/\s+/);
  const score = n => { const s = `${n.zh} ${n.en}`.toLowerCase(); if (!words.every(w => s.includes(w))) return -1; return (n.en.toLowerCase() === t || n.zh === t ? 100 : 0) + (n.zh.startsWith(t) || n.en.toLowerCase().startsWith(t) ? 20 : 0) + (n.imp ? 10 : 0) - n.en.length / 20; };
  return [...groups.map(g => [score(g), g, null]), ...M.muscles.flatMap((m, i) => (m.model ? [] : [[score(m), null, i]]))].filter(x => x[0] > -1).sort((a, b) => b[0] - a[0]).slice(0, 60);
}
function renderLeft() {
  treeRows = new Map();
  const body = h('div', { class: 'scroll' });
  const input = h('input', { type: 'search', placeholder: '搜尋:股骨、深蹲、淺背線…', 'aria-label': '搜尋結構、動作與筋膜線', oninput: () => fill(input.value) });
  const fill = q => {
    treeRows = new Map(); body.replaceChildren();
    if (q.trim()) { const r = search(q), k = q.trim().toLowerCase(), hit = x => `${x.zh} ${x.en}`.toLowerCase().includes(k); body.append(...T.lines.filter(hit).map(l => train.lineRow(l)), ...T.exercises.filter(hit).slice(0, 12).map(x => train.row(x))); body.append(...(r.length || body.children.length ? r.map(([, g, t]) => (g ? row(g) : textRow(t))) : [h('p', { class: 'mute', textContent: `找不到「${q}」。試試英文名稱或較短的關鍵字。` })])); return markTree(); }
    if (leftTab === 'line') return train.renderLines(body);
    if (leftTab === 'move') return train.renderMoves(body);
    if (leftTab === 'fav') {
      const favs = groups.filter(g => app.fav.has(g.key));
      body.append(h('h3', { textContent: '收藏的結構' }), ...(favs.length ? favs.map(row) : [h('p', { class: 'mute', textContent: '選取結構後按 ☆ 收藏。' })]),
        h('h3', { textContent: '儲存的視角' }), ...app.views.map((w, i) => h('div', { class: 'sysline' }, h('button', { class: 'row', onclick: () => loadView(w), textContent: w.name }), h('button', { class: 'x', 'aria-label': `刪除視角 ${w.name}`, onclick: () => { app.views.splice(i, 1); store.set('views', app.views); fill(''); }, textContent: '×' }))),
        h('button', { class: 'wide', onclick: () => { saveView(); fill(''); }, textContent: '儲存目前視角' }));
      return markTree();
    }
    M.systems.forEach((s, i) => {
      const list = groups.filter(g => g.sys === i), d = h('details', {}, h('summary', { textContent: s.zh }, h('small', { textContent: list.length })));
      d.addEventListener('toggle', () => { if (d.open && d.children.length === 1) { d.append(...list.sort((a, b) => !!b.imp - !!a.imp || a.zh.localeCompare(b.zh, 'zh-Hant', { numeric: true })).map(row)); if (s.id === 'muscular') d.append(...M.muscles.flatMap((m, k) => (m.model ? [] : [textRow(k)]))); markTree(); } });
      const sw = h('input', { type: 'checkbox', checked: app.sys.has(i), 'aria-label': `顯示${s.zh}`, onchange: () => { sw.checked ? app.sys.add(i) : app.sys.delete(i); app.repaint(); } });
      sw.style.accentColor = s.color;
      body.append(h('div', { class: 'sysline' }, sw, d));
    });
  };
  const tab = (id, t) => h('button', { class: leftTab === id && 'on', onclick: () => { leftTab = id; renderLeft(); }, textContent: t });
  $('#left').replaceChildren(input, h('div', { class: 'seg' }, tab('sys', '系統'), tab('line', '筋膜線'), tab('move', '訓練'), tab('fav', '收藏')), body);
  fill('');
}
function markTree() { treeRows.forEach((b, g) => b.classList.toggle('on', g.ids.some(i => app.sel.has(i)))); }

function saveView() {
  const names = [...new Set([...app.sel].map(i => groupOf[i].zh))].slice(0, 2).join('、') || REGIONS[app.region];
  app.views.push({ name: `${names}(${new Date().toLocaleDateString('zh-TW')})`, cam: v.camera.position.toArray(), tgt: v.controls.target.toArray(), sys: [...app.sys].map(i => M.systems[i].id),
    hidden: [...app.hidden].map(i => S[i].en), iso: app.iso && [...app.iso].map(i => S[i].en), sel: [...app.sel].map(i => S[i].en), region: app.region, peel: app.peel, others: app.others });
  store.set('views', app.views);
}
function loadView(w) {
  const ids = a => a.map(n => S.findIndex(s => s.en === n)).filter(i => i >= 0);
  Object.assign(app, { sys: new Set(M.systems.flatMap((s, i) => (w.sys.includes(s.id) ? [i] : []))), hidden: new Set(ids(w.hidden)), iso: w.iso && new Set(ids(w.iso)), region: w.region, peel: w.peel });
  setOthers(w.others); app.select(ids(w.sel)); renderTools();
  v.fly = null; v.camera.position.fromArray(w.cam); v.controls.target.fromArray(w.tgt); v.invalidate();
}

/* ---------- right panel ---------- */
app.facts = (g, mi) => {
  const m = mi ?? g?.m, x = m !== undefined && M.muscles[m], note = g && S[g.ids[0]].note;
  return [x && h('dl', {}, ...[['起點', x.origin], ['止點', x.insertion], ['神經', x.nerve], ['動作', x.action]].flatMap(([a, b]) => [h('dt', { textContent: a }), h('dd', { textContent: b })])),
    note && h('div', { class: 'note' }, h('h3', { textContent: '考試重點' }), h('p', { textContent: note }))];
};
function renderCard() {
  const R = $('#right'); R.className = '';
  if (app.card) return put(R, h('button', { class: 'back', onclick: () => { app.select([]); setOthers(1); app.repaint(); }, textContent: '清除標示' }), ...app.card());
  if (app.textCard != null) {
    const x = M.muscles[app.textCard];
    return put(R, h('h2', { textContent: x.zh }), h('p', { class: 'en', textContent: x.en }), h('p', { class: 'mute', textContent: '圖譜裡沒有這條肌肉的模型,這裡只有文字資料。' }), ...app.facts(null, app.textCard).filter(Boolean));
  }
  const ids = [...app.sel], gs = [...new Set(ids.map(i => groupOf[i]))];
  if (!gs.length) {
    R.classList.add('empty');
    return put(R, h('h2', { textContent: '點選任一結構' }), h('p', { class: 'mute', textContent: TOUCH ? '單指旋轉,雙指縮放與平移,點一下選取。' : '拖曳旋轉,滾輪縮放,右鍵拖曳平移。按住 Shift 可多選。' }),
      TOUCH ? null : h('p', { class: 'mute', textContent: '快捷鍵:H 隱藏、I 單獨顯示、F 聚焦、Esc 取消選取。' }), app.hidden.size ? h('button', { class: 'wide', onclick: () => { app.hidden.clear(); app.select([]); }, textContent: `重新顯示已隱藏的 ${app.hidden.size} 個結構` }) : null,
      h('p', { class: 'mute credit' }, '模型:', h('a', { href: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html', target: '_blank', rel: 'noopener', textContent: 'BodyParts3D' }), ',© The Database Center for Life Science,CC BY 4.0;補充結構:', h('a', { href: 'https://github.com/Z-Anatomy/Models-of-human-anatomy', target: '_blank', rel: 'noopener', textContent: 'Z-Anatomy' }), ',', h('a', { href: 'https://creativecommons.org/licenses/by-sa/4.0/', target: '_blank', rel: 'noopener', textContent: 'CC BY-SA 4.0' }), ';女性生殖器官:', h('a', { href: 'https://humanatlas.io/3d-reference-library', target: '_blank', rel: 'noopener', textContent: 'Human Reference Atlas' }), ',CC BY 4.0。皆經簡化、對位與改色。文字內容供複習用,請以課本與老師的講義為準。'));
  }
  const g = gs[0], sides = new Set(ids.map(i => S[i].side)), one = gs.length === 1;
  const acts = h('div', { class: 'acts' }, h('button', { onclick: act.focus, textContent: '聚焦' }), h('button', { onclick: act.hide, textContent: '隱藏' }), h('button', { class: app.iso && 'on', onclick: act.isolate, textContent: app.iso ? '結束單獨顯示' : '單獨顯示' }));
  if (!one) return put(R, h('h2', { textContent: `已選取 ${gs.length} 個結構` }), acts, ...gs.map(row));
  const side = sides.has('l') && sides.has('r') ? '左右兩側' : { l: '左側', r: '右側', '': '' }[[...sides][0]];
  const fav = h('button', { class: 'star', 'aria-label': '收藏', 'aria-pressed': app.fav.has(g.key), textContent: app.fav.has(g.key) ? '★' : '☆', onclick: () => { app.fav.has(g.key) ? app.fav.delete(g.key) : app.fav.add(g.key); store.set('fav', [...app.fav]); renderCard(); if (leftTab === 'fav') renderLeft(); } });
  const note = h('textarea', { rows: 4, placeholder: '寫下口訣或老師強調的重點', 'aria-label': '我的筆記', value: app.notes[g.key] || '', oninput: () => { note.value.trim() ? (app.notes[g.key] = note.value) : delete app.notes[g.key]; store.set('notes', app.notes); } });
  put(R, h('div', { class: 'title' }, h('h2', { textContent: g.zh }), fav), h('p', { class: 'en', textContent: g.en }),
    h('p', { class: 'mute', textContent: [M.systems[g.sys].zh, REGIONS[g.region], side, S[ids[0]].fma, ({ za: '模型:Z-Anatomy', hra: '模型:Human Reference Atlas', schematic: '示意模型,非真實掃描' })[S[ids[0]].src]].filter(Boolean).join(' · ') }), acts, ...app.facts(g).filter(Boolean), ...train.forStructure(ids[0]),
    h('h3', { textContent: '我的筆記' }), note);
}
app.renderCard = renderCard;

/* ---------- stage controls ---------- */
const others = h('input', { type: 'range', min: 0, max: 100, value: 100, oninput: () => { app.others = others.value / 100; app.repaint(); } });
const setOthers = x => { app.others = x; others.value = x * 100; };
const cut = h('input', { type: 'range', min: 0, max: 100, value: 50, hidden: true, 'aria-label': '切面位置', oninput: () => v.setClip(clip.value, cut.value / 100) });
const clip = h('select', { onchange: () => { cut.hidden = !clip.value; v.setClip(clip.value || null, cut.value / 100); } }, ...[['', '無'], ['x', '矢狀切'], ['z', '冠狀切'], ['y', '橫切']].map(([k, t]) => h('option', { value: k, textContent: t })));
function renderTools() {
  const region = h('select', { onchange: () => { app.region = region.value; app.repaint(); v.view('front', app.region === 'all' ? null : S.flatMap((s, i) => (s.sys === 0 && (s.region === app.region || (app.region === 'TR' && /hip bone$/.test(s.en))) ? [i] : []))); } }, ...Object.entries(REGIONS).map(([k, t]) => h('option', { value: k, textContent: t, selected: k === app.region })));
  const peel = h('select', { onchange: () => { app.peel = +peel.value; app.repaint(); } }, ...[[1, '全部'], [2, '去除淺層'], [3, '只留深層']].map(([k, t]) => h('option', { value: k, textContent: t, selected: k === app.peel })));
  const labels = h('input', { type: 'checkbox', checked: app.labels, onchange: () => { app.labels = labels.checked; drawLabels(); } });
  $('#tools').replaceChildren(h('label', {}, '區域', region), h('label', {}, '肌肉層次', peel), h('label', {}, '其他結構', others), h('label', {}, '切面', clip), cut, h('label', {}, labels, '名稱標籤'), h('button', { onclick: act.reset, textContent: '重設' }));
}
$('#views').replaceChildren(...Object.entries({ front: '前', back: '後', left: '左', right: '右', top: '上', bottom: '下' }).map(([k, t]) => h('button', { textContent: t, 'aria-label': `${t}面觀`, onclick: () => app.demo.x ? app.demo.look({ front: [0, .05, 1], back: [0, .05, -1], left: [1, .05, 0], right: [-1, .05, 0], top: [0, 1, .01], bottom: [0, -1, .01] }[k]) : v.view(k, app.quizScene?.frame ?? (app.iso ? [...app.iso] : app.region === 'all' ? null : S.flatMap((s, i) => (s.sys === 0 && (s.region === app.region || (app.region === 'TR' && /hip bone$/.test(s.en))) ? [i] : [])))) })));

function drawLabels() {
  const L = $('#labels'); L.replaceChildren();
  if (!app.labels || app.quizScene || app.demo.x) return;
  const W = L.clientWidth, H = L.clientHeight, placed = [], seen = new Set();
  for (const p of v.visible()) {
    const g = groupOf[p.id]; if (p.n < 6 || seen.has(g)) continue;
    const text = app.lang === 'en' ? g.en : g.zh, w = text.length * (app.lang === 'en' ? 7 : 13) + 16, x = p.x * W, y = p.y * H;
    if (x + w > W - 50 || placed.some(q => Math.abs(q.y - y) < 24 && x < q.x + q.w && q.x < x + w)) continue;
    placed.push({ x, y, w }); seen.add(g);
    const e = h('button', { textContent: text, onclick: () => app.select([p.id]) }); e.style.transform = `translate(${x}px,${y}px)`; L.append(e);
    if (placed.length > 27) break;
  }
}
v.controls.addEventListener('change', () => { if (app.labels && $('#labels').childElementCount) $('#labels').replaceChildren(); });
v.onIdle = drawLabels;

/* ---------- modes ---------- */
const quiz = new QuizUI(app);
app.mode = m => {
  app.stopDemo();
  $('#tab-explore').classList.toggle('on', m === 'explore'); $('#tab-quiz').classList.toggle('on', m === 'quiz');
  document.body.classList.toggle('quiz', m === 'quiz'); $('#labels').replaceChildren();
  if (m === 'quiz') { v.setClip(null); quiz.setup(); } else { app.quizScene = null; if (clip.value) v.setClip(clip.value, cut.value / 100); renderLeft(); app.repaint(); renderCard(); }
};
$('#tab-explore').onclick = () => app.mode('explore'); $('#tab-quiz').onclick = () => app.mode('quiz');
$('#lang').value = app.lang;
$('#lang').onchange = e => { app.lang = e.target.value; store.set('lang', app.lang); if (!app.quizScene) { renderLeft(); drawLabels(); } };

act.reset();
const st = $('#status'); let done = 0;
try {
  const first = ['skeletal', 'muscular', 'zanatomy', 'joints'], rank = c => (first.indexOf(c.sys) + 1 || 99);
  for (const c of [...M.chunks].sort((a, b) => rank(a) - rank(b))) { st.textContent = `載入模型 ${++done}/${M.chunks.length}`; await v.loadChunk(c); }
  st.remove(); app.ready = true;
} catch (e) { st.textContent = `模型載入失敗(${e.message})。請重新整理頁面。`; console.error(e); }
