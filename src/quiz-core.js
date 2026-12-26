// Question generation and spaced repetition. No DOM, so it can be tested in Node.
export const shuffle = (a, rnd = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const baseEn = s => { const t = s.en.replace(/\b(left|right)\b ?/i, '').trim(); return t[0].toUpperCase() + t.slice(1); };

/** Left/right copies of a structure are one card. */
export function groupStructures(structures) {
  const map = new Map();
  structures.forEach((s, i) => {
    const k = s.sys + '|' + baseEn(s).toLowerCase();
    if (!map.has(k)) map.set(k, { key: 's:' + baseEn(s).toLowerCase(), zh: s.zh, en: baseEn(s), sys: s.sys, region: s.region, imp: !!s.key, m: s.m, ids: [] });
    map.get(k).ids.push(i);
  });
  return [...map.values()];
}

const DAY = 864e5, GAP = [0, 1, 3, 7, 16, 35]; // days until a card in box n is due again
export function grade(stats, key, ok, now = Date.now()) {
  const c = stats[key] || { box: 0, right: 0, wrong: 0 };
  const box = ok ? Math.min(c.box + 1, GAP.length - 1) : 0;
  return (stats[key] = { box, right: c.right + ok, wrong: c.wrong + !ok, due: now + GAP[box] * DAY });
}
export const isWeak = c => !!c && c.wrong > 0 && c.box < 2;

/** Due cards first (most-missed first), then unseen ones, then cards that are not due yet. */
export function choose(cards, stats, n, now = Date.now(), rnd = Math.random) {
  const rank = c => { const s = stats[c.key]; return !s ? 1 : s.due <= now ? 0 : 2; };
  return shuffle(cards, rnd).sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? stats[a.key].box - stats[b.key].box : 0)).slice(0, n);
}

/** Three wrong options; same system and region first so the choice is not a giveaway. */
export function distractors(card, pool, rnd = Math.random) {
  const near = c => (c.sys === card.sys ? 0 : 4) + (c.region === card.region ? 0 : 2) + (c.imp === card.imp ? 0 : 1), seen = new Set([card.zh]), out = [];
  for (const c of shuffle(pool, rnd).sort((a, b) => near(a) - near(b))) { if (seen.has(c.zh)) continue; seen.add(c.zh); out.push(c); if (out.length === 3) break; }
  return out;
}

const NERVES = ['腋神經', '肌皮神經', '正中神經', '尺神經', '橈神經', '長胸神經', '肩胛背神經', '肩胛上神經', '肩胛下神經', '胸背神經', '胸內側', '副神經', '顏面神經', '下頜神經', '舌下神經', '迷走神經', '舌咽神經', '動眼神經', '滑車神經', '外旋神經', '頸襻', '膈神經', '肋間神經', '股神經', '閉孔神經', '臀上神經', '臀下神經', '脛神經', '腓總神經', '深腓神經', '淺腓神經', '足底內側神經', '足底外側神經'];
export const nerveNames = t => NERVES.filter(n => t.replace(/坐骨神經脛神經部/g, '脛神經').includes(n));

export function conceptCards(m) {
  const cards = [];
  for (const t of m.bank) for (const [q, a] of t.pairs) {
    cards.push({ key: `b:${t.topic}|${q}`, topic: t.topic, q: t.prompt.replace('{}', q), a, wrong: [...new Set(t.pairs.map(p => p[1]))].filter(x => x !== a) });
  }
  m.muscles.forEach((x, i) => {
    const near = m.muscles.filter((y, j) => j !== i && Math.abs(i - j) <= 12);
    cards.push({ key: `o:${x.en}`, topic: '肌肉起止點', muscle: i, q: `起點:${x.origin}\n止點:${x.insertion}\n這是哪一條肌肉?`, a: `${x.zh} ${x.en}`,
      wrong: near.filter(y => y.origin !== x.origin || y.insertion !== x.insertion).map(y => `${y.zh} ${y.en}`) });
    const mine = nerveNames(x.nerve);
    // One nerve only: muscles with dual supply make ambiguous multiple-choice questions.
    if (mine.length === 1) cards.push({ key: `n:${x.en}`, topic: '肌肉神經支配', muscle: i, q: `「${x.zh} ${x.en}」由哪條神經支配?`, a: x.nerve,
      wrong: [...new Map(m.muscles.filter(y => { const o = nerveNames(y.nerve); return o.length === 1 && o[0] !== mine[0]; }).map(y => [nerveNames(y.nerve)[0], y.nerve])).values()] });
  });
  return cards;
}

const norm = s => s.toLowerCase().replace(/[((].*?[))]/g, '').replace(/\b(muscle|bone|the|of|left|right)\b/g, '').replace(/[^\p{L}\p{N}]/gu, '');
function distance(a, b) {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; }
  return p[b.length];
}
/** 'exact' | 'close' (likely typo, English only) | 'wrong' */
export function checkSpelling(input, card) {
  const x = norm(input); if (!x) return 'wrong';
  if (x === norm(card.en) || x === norm(card.zh)) return 'exact';
  const en = norm(card.en);
  return /^[a-z0-9]+$/.test(x) && en.length >= 6 && distance(x, en) <= (en.length >= 12 ? 2 : 1) ? 'close' : 'wrong';
}
