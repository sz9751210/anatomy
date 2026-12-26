// Pure helpers shared by the data build and the tests.
const ORD = ['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth','eleventh','twelfth'];
const ordN = w => ORD.indexOf(w) + 1;
const O = ORD.join('|');
const SPINE = { cervical: ['頸椎', 7], thoracic: ['胸椎', 12], lumbar: ['腰椎', 5] };
const DIGIT = { thumb: '拇指', 'index finger': '食指', 'middle finger': '中指', 'ring finger': '無名指', 'little finger': '小指',
  'big toe': '大拇趾', 'second toe': '第2趾', 'third toe': '第3趾', 'fourth toe': '第4趾', 'little toe': '小趾' };
const TOOTH = { 'central secondary incisor': '正中門齒', 'lateral secondary incisor': '側門齒', 'secondary canine': '犬齒',
  'first secondary premolar': '第1小臼齒', 'second secondary premolar': '第2小臼齒', 'first secondary molar': '第1大臼齒', 'second secondary molar': '第2大臼齒' };
const POS = { 'anterior basal': '前底', 'posterior basal': '後底', 'lateral basal': '外底', 'medial basal': '內底', 'anterior inferior': '前下',
  'anterior superior': '前上', 'posterior inferior': '後下', 'posterior superior': '後上', 'lateral inferior': '外下', 'lateral superior': '外上',
  'medial inferior': '內下', 'medial superior': '內上', 'inferior lingular': '下舌', 'superior lingular': '上舌', apical: '尖', anterior: '前',
  posterior: '後', superior: '上', inferior: '下', medial: '內側', lateral: '外側', laterobasal: '外側底', mediobasal: '內側底', 'accessory subsuperior': '副上下段', basal: '底' };
const P = Object.keys(POS).join('|');
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9 };

export function splitSide(name) {
  const m = name.match(/\b(left|right)\b/i);
  const base = name.toLowerCase().replace(/\b(left|right)\b ?/g, '').trim();
  return { side: m ? m[1].toLowerCase()[0] : '', base };
}

export function translate(base, dict) {
  if (dict.has(base)) return dict.get(base);
  let m;
  const re = s => (m = base.match(new RegExp(`^${s}$`)));
  if (re(`(${O}) (cervical|thoracic|lumbar) vertebra`)) return `第${ordN(m[1])}${SPINE[m[2]][0]}`;
  if (re(`intervertebral disk of axis`)) return '椎間盤 C2–C3';
  if (re(`intervertebral disk of (${O}) (cervical|thoracic|lumbar) vertebra`)) {
    const n = ordN(m[1]), L = m[2][0].toUpperCase(), next = { C: 'T1', T: 'L1', L: 'S1' }[L];
    return `椎間盤 ${L}${n}–${n === SPINE[m[2]][1] ? next : L + (n + 1)}`;
  }
  if (re(`(${O}) (rib|costal cartilage|metacarpal bone|metatarsal bone)`))
    return `第${ordN(m[1])}${{ rib: '肋骨', 'costal cartilage': '肋軟骨', 'metacarpal bone': '掌骨', 'metatarsal bone': '蹠骨' }[m[2]]}`;
  if (re('(proximal|middle|distal) phalanx of (.+)') && DIGIT[m[2]])
    return `${DIGIT[m[2]]}${{ proximal: '近節', middle: '中節', distal: '遠節' }[m[1]]}${/toe/.test(m[2]) ? '趾骨' : '指骨'}`;
  if (re('(upper|lower) (.+) tooth') && TOOTH[m[2]]) return `${m[1] === 'upper' ? '上頜' : '下頜'}${TOOTH[m[2]]}`;
  if (re('hepatovenous segment (\\w+)')) return `肝臟第${ROMAN[m[1]]}段`;
  if (re(`(${P})(?: segmental)? (artery|vein|bronchial tree)`)) return `肺${POS[m[1]]}段${{ artery: '動脈', vein: '靜脈', 'bronchial tree': '支氣管' }[m[2]]}`;
  if (re(`(${P}) (?:part|branch) of (.+)`)) {
    const rest = translate(m[2], dict);
    if (rest) return `${rest}${POS[m[1]]}${/ part of /.test(base) ? '部' : '支'}`;
  }
  if (re('trunk of (.+)')) { const r = translate(m[1], dict); if (r) return r + '主幹'; }
  if (re(`(${P}) segmental branch of portal vein`)) return `門靜脈${POS[m[1]]}段支`;
  if (re(`(${P}) segmental hepatic artery`)) return `肝${POS[m[1]]}段動脈`;
  if (re(`(${P}) segmental tributary of (middle )?hepatic vein`)) return `肝${m[2] ? '中' : ''}靜脈${POS[m[1]]}段屬支`;
  if (re(`(${P}) tributary of hepatic biliary tree`)) return `${POS[m[1]]}段膽管屬支`;
  return null;
}

export const SYSTEMS = [
  ['skeletal', '骨骼', 'Skeletal', '#e6d8b8'],
  ['joints', '軟骨與韌帶', 'Cartilage & ligaments', '#a9c9cf'],
  ['muscular', '肌肉', 'Muscular', '#b4534a'],
  ['heart', '心臟', 'Heart', '#a8384a'],
  ['arterial', '動脈', 'Arteries', '#d6322f'],
  ['venous', '靜脈', 'Veins', '#3f6fc4'],
  ['nervous', '神經', 'Nervous', '#e3b944'],
  ['respiratory', '呼吸', 'Respiratory', '#7fb8a8'],
  ['digestive', '消化', 'Digestive', '#c98a5b'],
  ['urogenital', '泌尿與男性生殖', 'Urinary and male genital', '#a06cae'],
  ['endocrine', '內分泌與淋巴', 'Endocrine & lymphoid', '#6fa65a'],
  ['senses', '感覺器官', 'Sense organs', '#5aa7c7'],
  ['skin', '皮膚', 'Skin', '#d9a98c'],
  ['female', '女性生殖', 'Female genital', '#d77fa1'],
];

const RULES = [
  [/\bhair\b|eyebrow/, null],
  [/^skin$/, 'skin'],
  [/^(lateral|third|fourth) ventricle$/, 'nervous'],
  [/coronary|cardiac vein|conus artery|interventricular (artery|vein)|^marginal vein$|vein of ventricle|(atrium|ventricle)$|mitral|tricuspid|(aortic|pulmonary) valve/, 'heart'],
  [/hepatovenous/, 'digestive'],
  [/\bveins?\b|\bvena\b|venous/, 'venous'],
  [/arter(y|ies|ia|ial)\b|aorta|\btrunk\b|palmar arch|plantar arch/, 'arterial'],
  [/check ligament|suspensory ligament of lens|trochlea of|tendon of levator palp|common tendinous ring|eyeball|cornea|sclera|^choroid$|^iris$|ciliaris$|^lens$|vitreous|retina$|lacrimal (gland|canal|lake|sac)|nasolacrimal|eyelid|external ear/, 'senses'],
  [/nerve|ganglion|gyrus|amygdala|commissure|lobule|occipital lobe|hippocampus|^insula$|callosum|fornix|telencephalon|cerebral|internal capsule|caudate nucleus|putamen|pallidus|thalamus|habenula|^stria |terminalis|mammillary|cinereum|geniculate|colliculus|midbrain|interpeduncular|^pons$|medulla|cerebell|spinal cord|ventricle|interventricular foramen|optic/, 'nervous'],
  [/adrenal|pituitary|pineal|spleen|thymus/, 'endocrine'],
  [/kidney|ureter|\bbladder$|urethra|prostate|seminal|deferent|epididymis|testis|penis/, 'urogenital'],
  [/bronch|trachea/, 'respiratory'],
  [/tongue|^lip$|gingiva|sublingual|submandibular|esophagus|stomach|duodenum|jejunum|ileum|ileocecal|appendix|colon$|rectum|taenia|mesocolon|mesentery|gallbladder|\bduct\b|liver|pancrea|biliary/, 'digestive'],
  [/cartilage|epiglottis$|disk|ligament|membrane|retinaculum|iliotibial|calcaneal tendon|linea alba|conus elasticus|raphe|tendinous arch|intermediate tendon/, 'joints'],
  [/vertebra|\bbone\b|\brib$|phalanx|tooth|^(atlas|axis|sacrum|manubrium|clavicle|scapula|humerus|radius|ulna|scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate|femur|patella|tibia|fibula|talus|calcaneus|ethmoid|maxilla|mandible|vomer|inferior nasal concha)$|sternum|xiphoid/, 'skeletal'],
];
/** System id, null (excluded), or 'muscular' as the fall-through. */
export function classify(base) {
  for (const [re, sys] of RULES) if (re.test(base)) return sys;
  return 'muscular';
}

/** Body region from the name, falling back to where the mesh sits (mm, x = lateral, z = height). */
export function regionOf(base, [x, , z]) {
  if (/^(external anal sphincter|puborectalis|pubococcygeus|iliococcygeus|coccygeus)$/.test(base)) return 'TR';
  if (/penis|testis|epididymis|prostate|urethra|deferent/.test(base)) return 'TR';
  if (/maxillary|\(cn |mandib|pterygoid/.test(base)) return 'HN';
  if (/\(deltoid\)|head of femur|acetabul|sciatic|saphenous nerve|sural nerve|fibular|tibial/.test(base)) return 'LL';
  if (/brachial plexus|glenoid|clavicul|acromi|long thoracic nerve|thoracodorsal|pectoral nerve|subclavian nerve|brachial cutaneous|(ulnar|median|radial|musculocutaneous) nerve|latissimus/.test(base)) return 'UL';
  if (/cervic|colli$|scalenus|hyoid|crico|thyro|laryn|vocal|platysma|capitis|levator scapulae|jugular|carotid|vertebral artery/.test(base)) return 'HN';
  if (/glute|pirif|obturator|gemell|quadratus femoris|tensor fasc|femor|iliotibial|\bfoot\b|\btoe\b|plantar|hip bone/.test(base)) return 'LL';
  if (/scapul|deltoid|spinatus|teres|brachi(i|alis|um)?\b|clavicle|humer|axillary|\bhand\b|palmar|finger|thumb|cephalic|basilic/.test(base) && !/colliculus|levator scap/.test(base)) return 'UL';
  const ax = Math.abs(x);
  if (z > 1400 && ax < 110) return 'HN';
  if (ax > 175 && z > 600) return 'UL';
  if (z < 790) return 'LL';
  return 'TR';
}

const lines = t => t.split('\n').filter(l => l.trim() && !l.startsWith('#'));
export const parseNames = t => new Map(lines(t).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
export const parseMuscles = t => lines(t).map(l => {
  const [keys, zh, en, layer, origin, insertion, nerve, action] = l.split('|');
  return { keys: keys.split(';').map(k => new RegExp(k)), zh, en, layer: +layer, origin, insertion, nerve, action };
});
export const parseNotes = t => lines(t).map(l => { const i = l.lastIndexOf('|'); return { re: new RegExp(l.slice(0, i)), text: l.slice(i + 1) }; });
export const parseBank = t => {
  const out = [];
  for (const l of t.split('\n')) {
    if (!l.trim() || l.startsWith('#')) continue;
    if (l[0] === '@') { const [topic, prompt] = l.slice(1).split('|'); out.push({ topic, prompt, pairs: [] }); }
    else out.at(-1).pairs.push(l.split('|'));
  }
  return out;
};
export const parseSupplement = t => {
  let sys; const out = [];
  for (const l of lines(t)) { if (l[0] === '@') { sys = l.slice(1).trim(); continue; } const [src, zh, en] = l.split('|'); out.push({ src, zh, en: en || src, sys }); }
  return out;
};

export const parseFemale = t => lines(t).map(l => { const [n, side, zh, en] = l.split('|'); return { nodes: n.split('+'), side, zh, en }; });
