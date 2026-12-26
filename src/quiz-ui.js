import { checkSpelling, choose, conceptCards, distractors, grade, isWeak, shuffle } from './quiz-core.js';
import { h, $, store, fill } from './util.js';

const MODES = {
  name: ['看圖認名', '標示一個結構,四選一'],
  find: ['依名找位', '給名稱,在模型上點出來'],
  spell: ['拼寫', '標示一個結構,自己打出名稱'],
  concept: ['觀念題', '起止點、神經支配、腦神經、臨床損傷'],
};
const REG = { all: '全身', HN: '頭頸', TR: '軀幹', UL: '上肢', LL: '下肢' };

export class QuizUI {
  constructor(app) {
    this.app = app; this.stats = store.get('stats', {});
    this.cfg = { mode: 'name', sys: ['skeletal', 'muscular'], region: 'all', n: 10, scope: 'key', topic: '', ...store.get('quiz', {}) };
    this.concepts = conceptCards(app.m);
    addEventListener('keydown', e => {
      if (!this.q || !document.body.classList.contains('quiz') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (/^[1-4]$/.test(e.key)) this.buttons?.[e.key - 1]?.click();
      if (e.key === 'Enter' && this.done && e.target.tagName !== 'BUTTON') this.next();
    });
  }
  pool(c = this.cfg) {
    if (c.mode === 'concept') return this.concepts.filter(x => (!c.topic || x.topic === c.topic) && (c.scope !== 'weak' || isWeak(this.stats[x.key])));
    const S = this.app.m.systems;
    return this.app.groups.filter(g => c.sys.includes(S[g.sys].id) && (c.region === 'all' || g.region === c.region) && (c.scope === 'all' || (c.scope === 'key' ? g.imp : isWeak(this.stats[g.key]))) && !/^Cavity/.test(g.en));
  }
  setup() {
    const { app, cfg } = this, m = app.m; this.q = null;
    app.quizScene = { alpha: i => ([0, 2].includes(m.structures[i].sys) ? 255 : 0) }; app.repaint(); app.viewer.view('front');
    const set = (k, val) => { cfg[k] = val; store.set('quiz', cfg); this.setup(); };
    const pick = (k, opts) => h('div', { class: 'seg wrap' }, ...opts.map(([val, t]) => h('button', { class: cfg[k] === val && 'on', onclick: () => set(k, val), textContent: t })));
    const n = this.pool().length, seen = Object.values(this.stats), weak = seen.filter(isWeak).length;
    const concept = cfg.mode === 'concept', topics = [...new Set(this.concepts.map(c => c.topic))];
    const sel = h('select', { onchange: () => set('topic', sel.value) }, h('option', { value: '', textContent: '全部主題' }), ...topics.map(t => h('option', { value: t, textContent: t, selected: t === cfg.topic })));
    fill($('#left'), h('div', { class: 'scroll' }, h('h3', { textContent: '題型' }),
      ...Object.entries(MODES).map(([k, [t, d]]) => h('button', { class: 'mode' + (cfg.mode === k ? ' on' : ''), onclick: () => set('mode', k) }, h('b', { textContent: t }), h('span', { textContent: d })))));
    $('#right').className = '';
    fill($('#right'), h('h2', { textContent: MODES[cfg.mode][0] }),
      concept ? h('div', {}, h('h3', { textContent: '主題' }), sel) : h('div', {}, h('h3', { textContent: '系統' }),
        h('div', { class: 'seg wrap' }, ...m.systems.filter(s => s.id !== 'skin').map(s => h('button', { class: cfg.sys.includes(s.id) && 'on', onclick: () => set('sys', cfg.sys.includes(s.id) ? cfg.sys.filter(x => x !== s.id) : [...cfg.sys, s.id]), textContent: s.zh }))),
        h('h3', { textContent: '區域' }), pick('region', Object.entries(REG))),
      h('h3', { textContent: '範圍' }), pick('scope', concept ? [['key', '全部'], ['weak', '只考弱點']] : [['key', '重點結構'], ['all', '含細小分支'], ['weak', '只考弱點']]),
      h('h3', { textContent: '題數' }), pick('n', [[10, '10'], [20, '20'], [50, '50']]),
      h('button', { class: 'go', disabled: !n, onclick: () => this.start(this.pool()), textContent: n ? `開始(題庫 ${n} 題)` : cfg.scope === 'weak' ? '目前沒有弱點題' : '請選擇至少一個有題目的範圍' }),
      seen.length ? h('p', { class: 'mute', textContent: `已練習 ${seen.length} 項,其中 ${weak} 項還不熟。答錯的題目會優先再出現。` }) : null);
  }
  start(pool) { this.list = choose(pool, this.stats, this.cfg.n); this.mode = this.cfg.mode; this.i = -1; this.log = []; this.next(); }
  next() {
    if (++this.i >= this.list.length) return this.finish();
    this.q = this.list[this.i]; this.done = false; this.buttons = null;
    this.mode === 'concept' ? this.concept() : this.scene();
  }
  progress() {
    fill($('#left'), h('div', { class: 'scroll' }, h('h3', { textContent: '進度' }), h('div', { class: 'dots' }, ...this.list.map((_, k) => h('i', { class: (k === this.i ? 'now ' : '') + (this.log[k] ? (this.log[k].ok ? 'ok' : 'no') : '') }))), h('p', { class: 'mute', textContent: `答對 ${this.log.filter(x => x.ok).length} / ${this.log.length}` }), h('button', { class: 'wide', onclick: () => this.log.length ? this.finish() : this.setup(), textContent: '結束測驗' })));
  }
  frame(...body) {
    this.progress();
    this.after = h('div', { class: 'after', 'aria-live': 'polite' });
    $('#right').className = ''; fill($('#right'), h('p', { class: 'mute', textContent: `第 ${this.i + 1} 題,共 ${this.list.length} 題` }), ...body, this.after); $('#right').scrollTop = 0;
  }
  options(right, wrong, onDone) {
    this.buttons = shuffle([right, ...wrong]).map(t => h('button', { class: 'opt', textContent: t, onclick: e => {
      if (this.done) return;
      this.buttons.forEach(b => { b.disabled = true; if (b.textContent === right) b.classList.add('ok'); });
      if (t !== right) e.currentTarget.classList.add('no');
      onDone(t === right);
    } }));
    return h('div', { class: 'opts' }, ...this.buttons);
  }
  answer(ok, ...extra) {
    this.done = true; this.log[this.i] = { ok, q: this.q }; grade(this.stats, this.q.key, ok); store.set('stats', this.stats); this.progress();
    const nextB = h('button', { class: 'go', onclick: () => this.next(), textContent: this.i + 1 < this.list.length ? '下一題' : '看結果' });
    fill(this.after, h('p', { class: ok ? 'verdict ok' : 'verdict no', textContent: ok ? '答對了' : '答錯了' }), nextB, ...extra.filter(Boolean)); nextB.focus({ preventScroll: true });
  }
  concept() {
    const q = this.q, { app } = this, m = app.m;
    const ids = q.muscle === undefined ? [] : m.structures.flatMap((s, i) => (s.m === q.muscle ? [i] : []));
    app.quizScene = { alpha: i => (m.structures[i].sys === 0 ? 255 : 0) }; app.repaint(); if (this.i === 0) app.viewer.view('front');
    this.frame(h('p', { class: 'topic', textContent: q.topic }), h('h2', { class: 'ask', textContent: q.q }), this.options(q.a, shuffle(q.wrong).slice(0, 3), ok => {
      if (ids.length) { app.quizScene = { lit: new Set(ids), frame: ids, alpha: i => (ids.includes(i) ? 255 : m.structures[i].sys === 0 ? 70 : 0) }; app.repaint(); app.viewer.focus(ids, { dir: app.outward(ids), pad: 1.5, min: 90 }); }
      this.answer(ok, q.muscle !== undefined && h('h3', { textContent: `${m.muscles[q.muscle].zh} ${m.muscles[q.muscle].en}` }), ...(q.muscle === undefined ? [] : app.facts(null, q.muscle)));
    }));
  }
  /** Peel away muscles that lie superficial to the target so that it can actually be seen. */
  covers(i) { const s = this.app.m.structures[i], L = this.app.m.muscles, t = this.q.m === undefined ? 3 : L[this.q.m].layer; return s.sys === 2 && (s.m === undefined ? 3 : L[s.m].layer) < t; }
  scene() {
    const { app, q, mode } = this, S = app.m.structures, ids = q.ids.length > 1 && mode !== 'find' ? [q.ids.find(i => S[i].side === 'l') ?? q.ids[0]] : q.ids, set = new Set(ids);
    const near = i => S[i].region === q.region;
    const reveal = () => { app.quizScene = { lit: new Set(q.ids), frame: q.ids, alpha: i => (q.ids.includes(i) ? 255 : S[i].sys === q.sys && near(i) ? 60 : S[i].sys === 0 ? 45 : 0) }; app.repaint(); app.viewer.focus(q.ids, { dir: app.outward(ids), pad: 1.7, min: 90 }); };
    if (mode === 'find') {
      const frame = S.flatMap((s, i) => (s.sys === q.sys && near(i) ? [i] : []));
      app.quizScene = { frame, alpha: i => (S[i].sys === q.sys && near(i) && !this.covers(i) ? 255 : S[i].sys === 0 && near(i) ? (q.sys === 2 ? 255 : 40) : 0), onPick: id => {
        if (this.done || id < 0) return;
        const hit = app.groupOf[id], ok = hit === q; reveal(); this.answer(ok, !ok && h('p', { textContent: `你點的是:${app.name(hit)}` }), ...app.facts(q));
      } };
      app.repaint(); app.viewer.view(app.outward(ids)[2] < 0 ? 'back' : 'front', frame);
      return this.frame(h('p', { class: 'topic', textContent: '在模型上點出' }), h('h2', { class: 'ask', textContent: app.name(q) }), h('p', { class: 'mute', textContent: '可以旋轉與縮放;較淺的肌肉已先移除。左右側都算對。' }),
        h('button', { class: 'wide', onclick: () => { if (!this.done) { reveal(); this.answer(false, ...app.facts(q)); } }, textContent: '不知道,顯示答案' }));
    }
    app.quizScene = { lit: set, frame: ids, alpha: i => (set.has(i) ? 255 : S[i].sys === 0 ? (q.sys === 0 ? 110 : 80) : S[i].sys === q.sys && near(i) ? 45 : 0) };
    app.repaint(); app.viewer.focus(ids, { dir: app.outward(ids), pad: q.region === 'TR' ? 2.4 : 2, min: 90 });
    const head = [h('p', { class: 'topic', textContent: app.m.systems[q.sys].zh }), h('h2', { class: 'ask', textContent: '標示的結構是什麼?' })];
    if (mode === 'name') return this.frame(...head, this.options(app.name(q), distractors(q, app.groups).map(app.name), ok => this.answer(ok, ...app.facts(q))));
    const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: '英文或中文名稱', 'aria-label': '你的答案' });
    this.frame(...head, h('form', { onsubmit: e => {
      e.preventDefault(); if (this.done) return; const r = checkSpelling(input.value, q); input.disabled = true;
      this.answer(r !== 'wrong', h('p', { class: 'reveal', textContent: `${q.zh} ${q.en}` }), r === 'close' && h('p', { class: 'mute', textContent: `拼字有小錯誤,你寫的是 ${input.value}` }), ...app.facts(q));
    } }, input, h('button', { class: 'wide', textContent: '送出(空白代表不知道)' })));
    input.focus({ preventScroll: true });
  }
  finish() {
    const { app } = this, log = this.log.filter(Boolean), bad = log.filter(x => !x.ok); this.q = null;
    app.quizScene = { alpha: i => (app.m.structures[i].sys === 0 ? 255 : 0) }; app.repaint(); app.viewer.view('front');
    fill($('#left'), h('div', { class: 'scroll' }, h('h3', { textContent: '測驗結束' }), h('button', { class: 'wide', onclick: () => this.setup(), textContent: '回到設定' })));
    fill($('#right'), h('h2', { textContent: `答對 ${log.length - bad.length} / ${log.length}` }),
      bad.length ? h('button', { class: 'go', onclick: () => this.start(bad.map(x => x.q)), textContent: `重考答錯的 ${bad.length} 題` }) : h('button', { class: 'go', onclick: () => this.start(this.pool()), textContent: '再考一組' }),
      ...(bad.length ? [h('h3', { textContent: '答錯的題目' }), ...bad.map(({ q }) => (q.ids ? h('button', { class: 'row', onclick: () => { app.mode('explore'); app.select(q.ids, { fly: true, reveal: true }); } }, h('span', { textContent: app.name(q) })) : h('div', { class: 'miss' }, h('p', { textContent: q.q }), h('b', { textContent: q.a }))))] : []));
  }
}
