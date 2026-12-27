import { h, fill } from './util.js';

const REGION = { UL: '上肢', LL: '下肢', TR: '核心與軀幹' }, LEVEL = ['', '初階', '中階', '進階'];
export const EVIDENCE = {
  strong: ['解剖證據:較充分', '系統性回顧中,這條線的各段連結都有解剖研究支持。'],
  partial: ['解剖證據:部分支持', '系統性回顧中,只有部分連結得到解剖研究支持。'],
  none: ['解剖證據:未獲支持', '系統性回顧沒有找到支持這條線連續性的解剖證據。'],
  unrated: ['解剖證據:未評估', '這條線不在該篇系統性回顧的評估範圍內。'],
};
export const CAUTION = '一般健身資訊,不是醫療建議。有傷病、手術史或懷孕時,請先諮詢醫師或物理治療師;出現疼痛、麻木或頭暈就停止。';

/** Exercises for one muscle: prime movers first, then assisting ones; easier first, and stretches last. */
export function recommend(T, t) {
  const rank = x => (x.p.includes(t) ? 0 : x.s.includes(t) ? 10 : 99) + (x.facets.includes('mob') ? 5 : 0) + x.level;
  return T.exercises.filter(x => rank(x) < 99).sort((a, b) => rank(a) - rank(b));
}
/** A line's exercises, ordered by how many of its muscles they load directly. */
export function forLine(T, line) {
  const on = new Set(line.stations.flatMap(s => s.ids.map(i => T.target[i]))), hit = x => x.p.filter(t => on.has(t)).length * 2 + x.s.filter(t => on.has(t)).length;
  return T.exercises.filter(x => x.lines.includes(line.id)).sort((a, b) => hit(b) - hit(a));
}
/** Structure ids of a line that starts on the given side ('l', 'r' or '' for both). */
export const lineIds = (line, S, side) => line.stations.flatMap(st => st.ids.filter(i => !side || !S[i].side || (S[i].side === side) !== st.cross));
export const filterMoves = (T, f) => T.exercises.filter(x => (!f.region || x.region.includes(f.region)) && (!f.facet || x.facets.includes(f.facet)) && (!f.equip || x.equip.includes(f.equip)));

export class TrainUI {
  constructor(app, T) {
    this.app = app; this.T = T; this.f = { region: '', facet: '', equip: '' }; this.side = 'l';
    this.byTarget = T.targets.map(() => []); T.target.forEach((t, i) => t >= 0 && this.byTarget[t].push(i));
  }
  tags(x) { return [...x.facets.map(f => this.T.facets[f]), LEVEL[x.level]].join(' · '); }
  row(x) { return h('button', { class: 'row move', onclick: () => this.showMove(x) }, h('span', {}, h('b', { textContent: x.zh }), h('small', { textContent: this.tags(x) }))); }
  lineRow(l) { const s = h('i', { class: 'swatch' }); s.style.background = l.color; return h('button', { class: 'row', onclick: () => this.showLine(l) }, h('span', {}, s, l.zh), h('small', { textContent: EVIDENCE[l.level][0].split(':')[1] })); }
  /** A list that starts short, with a button for the rest. */
  moves(list, n = 5) { const box = h('div', {}, ...list.slice(0, n).map(x => this.row(x))); if (list.length > n) { const b = h('button', { class: 'wide', textContent: `顯示全部 ${list.length} 個動作`, onclick: () => { b.remove(); box.append(...list.slice(n).map(x => this.row(x))); } }); box.append(b); } return box; }

  /** Extra sections of a muscle card. */
  forStructure(i) {
    const t = this.T.target[i]; if (t < 0) return [];
    const all = recommend(this.T, t), main = all.filter(x => x.p.includes(t)), help = all.filter(x => !x.p.includes(t)), on = this.T.lines.filter(l => l.stations.some(s => s.ids.includes(i)));
    if (!all.length && !on.length) return [];
    return [all.length ? h('h3', { textContent: `推薦動作(${this.T.targets[t].zh})` }) : null, main.length ? this.moves(main) : null,
      help.length ? h('h3', { textContent: main.length ? '也會協同參與' : '以協同方式參與的動作' }) : null, help.length ? this.moves(help, main.length ? 3 : 5) : null,
      on.length ? h('h3', { textContent: '所屬筋膜線' }) : null, ...on.map(l => this.lineRow(l)), all.length ? h('p', { class: 'mute', textContent: CAUTION }) : null];
  }
  /** Numbered watch points; the numbers match the dots on the moving body. */
  watch(x) {
    return h('ol', { class: 'watch' }, ...(x.watch || []).map((w, i) => { const [bad, good] = w.text.split(' → '), b = h('button', { 'aria-pressed': 'false', onclick: () => { const on = this.app.demo.mark(i); b.parentElement.parentElement.querySelectorAll('button').forEach((e, k) => e.setAttribute('aria-pressed', String(k === on))); } }, h('i', { textContent: i + 1 }), h('span', {}, h('s', { textContent: bad }), h('b', { textContent: good }))); return h('li', {}, b); }));
  }
  showMove(x, demo = true) {
    const { app, T } = this, p = x.p.flatMap(t => this.byTarget[t]), s = x.s.flatMap(t => this.byTarget[t]), tone = new Map([...s.map(i => [i, [240, 178, 74]]), ...p.map(i => [i, [70, 214, 190]])]);
    const chips = (ts, c) => h('div', { class: 'chips ' + c }, ...ts.map(t => h('button', { textContent: T.targets[t].zh, disabled: !this.byTarget[t].length, onclick: () => app.select(this.byTarget[t], { fly: true, reveal: true }) })));
    const toggle = !x.demo ? h('p', { class: 'mute', textContent: '這個動作幅度太小或來自體內,沒有 3D 示範,請看下方重點。' }) : h('button', { class: 'wide', disabled: !app.ready, textContent: !app.ready ? '模型載入中,稍後可看示範' : demo ? '改看肌肉位置' : '看動作示範', onclick: () => this.showMove(x, !demo) });
    app.show([...p, ...s], { tone, dir: this.dirOf(p) }, () => [h('p', { class: 'topic', textContent: this.tags(x) }), h('h2', { textContent: x.zh }), h('p', { class: 'en', textContent: x.en }), toggle,
      h('p', { class: 'mute', textContent: `${x.region.map(r => REGION[r]).join('、')} · 器材:${x.equip.join('、')}` }),
      h('h3', { textContent: '做法' }), h('p', { textContent: x.how }), h('h3', { textContent: '常見錯誤與修正' }), this.watch(x), h('div', { class: 'note' }, h('h3', { textContent: '安全提醒' }), h('p', { textContent: x.care })),
      h('h3', { textContent: '主要肌肉' }), chips(x.p, 'main'), x.s.length ? h('h3', { textContent: '協同肌肉' }) : null, x.s.length ? chips(x.s, 'help') : null,
      x.lines.length ? h('h3', { textContent: '相關筋膜線' }) : null, ...x.lines.map(id => this.lineRow(T.lines.find(l => l.id === id))), h('p', { class: 'mute', textContent: CAUTION })]);
    if (demo && x.demo && app.ready) app.startDemo(x);
  }
  /** Look from the side where most of the working muscle is. */
  dirOf(ids) { const S = this.app.m.structures, z = ids.reduce((s, i) => s + (S[i].c[2] - (Math.abs(S[i].c[0]) > 170 ? 60 : 80)) * S[i].r, 0); return [.45, .05, z < 0 ? -1 : 1]; }
  showLine(l, side = this.side) {
    const { app, T } = this, S = app.m.structures, ids = lineIds(l, S, side), rgb = [1, 3, 5].map(k => parseInt(l.color.slice(k, k + 2), 16)), [ev, why] = EVIDENCE[l.level]; this.side = side;
    const crosses = l.stations.some(s => s.cross), x = side === 'r' ? -1 : 1, list = forLine(T, l);
    const seg = h('div', { class: 'seg' }, ...[['l', crosses ? '左側起' : '左側'], ['r', crosses ? '右側起' : '右側'], ['', '兩側']].map(([k, t]) => h('button', { class: side === k && 'on', textContent: t, onclick: () => this.showLine(l, k) })));
    app.show(ids, { tone: new Map(ids.map(i => [i, rgb])), dir: { b: [.35 * x, .05, -1], f: [.35 * x, .05, 1], l: [x, .05, .35] }[l.view] }, () => [h('h2', { textContent: l.zh }), h('p', { class: 'en', textContent: l.en }), seg, h('p', { textContent: l.func }),
      h('div', { class: 'note' }, h('h3', { textContent: ev }), h('p', {}, why, ' ', h('a', { href: 'https://doi.org/10.1016/j.apmr.2015.07.023', target: '_blank', rel: 'noopener', textContent: 'Wilke 等,2016' }), '。連結是否會影響動作表現,目前仍缺乏證據。')),
      h('h3', { textContent: '經過的結構' }), h('ol', { class: 'path' }, ...l.stations.map(s => h('li', {}, h('button', { class: 'row', textContent: s.zh, onclick: () => app.select(s.ids.filter(i => ids.includes(i)), { fly: true, reveal: true }) })))),
      h('h3', { textContent: '推薦動作' }), this.moves(list.filter(m => !m.facets.includes('mob')), 6), list.some(m => m.facets.includes('mob')) ? h('h3', { textContent: '伸展與活動度' }) : null, this.moves(list.filter(m => m.facets.includes('mob'))),
      h('p', { class: 'mute', textContent: '筋膜線是 Thomas W. Myers 提出的概念,常用於訓練與徒手治療,不屬於標準解剖學名詞,考試請以課本為準。' }), h('p', { class: 'mute', textContent: CAUTION })]);
  }
  renderLines(body) { body.append(h('p', { class: 'mute', textContent: '選一條線,看它經過的結構與推薦動作。右側文字是解剖證據強度。' }), ...this.T.lines.map(l => this.lineRow(l))); }
  renderMoves(body) {
    const out = h('div', {}), equip = [...new Set(this.T.exercises.flatMap(x => x.equip))];
    const pick = (label, key, opts) => { const s = h('select', { onchange: () => { this.f[key] = s.value; draw(); } }, ...[['', '全部'], ...opts].map(([k, t]) => h('option', { value: k, textContent: t, selected: this.f[key] === k }))); return h('label', { class: 'pick' }, label, s); };
    const draw = () => { const r = filterMoves(this.T, this.f).sort((a, b) => a.level - b.level); fill(out, h('p', { class: 'mute', textContent: r.length ? `${r.length} 個動作,由易到難` : '沒有符合的動作,請放寬條件。' }), ...r.map(x => this.row(x))); };
    body.append(pick('部位', 'region', Object.entries(REGION)), pick('面向', 'facet', Object.entries(this.T.facets)), pick('器材', 'equip', equip.map(e => [e, e])), out); draw();
  }
}
