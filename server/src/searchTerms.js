// Search words -> groups of variants. Every group must match, any variant inside a group is enough.
// Words in one line mean the same thing. Edit freely; use lower case.
const SYNONYMS = [
  ['iphone', 'айфон'], ['ipad', 'айпад'], ['macbook', 'макбук'], ['airpods', 'аирподс', 'эйрподс'], ['apple', 'эпл', 'эппл'],
  ['samsung', 'самсунг'], ['xiaomi', 'сяоми', 'ксиоми'], ['huawei', 'хуавей'], ['sony', 'сони'], ['playstation', 'плейстейшн', 'ps5', 'ps4'], ['xbox', 'иксбокс'],
  ['phone', 'телефон', 'смартфон', 'smartphone', 'iphone'], ['laptop', 'ноутбук', 'macbook'], ['tv', 'телевизор', 'television'], ['fridge', 'холодильник', 'refrigerator'],
  ['washing', 'стиральн'], ['vacuum', 'пылесос'], ['headphones', 'наушник', 'airpods'], ['camera', 'камера', 'фотоаппарат'],
  ['toyota', 'тойота'], ['nissan', 'ниссан'], ['bmw', 'бмв'], ['mercedes', 'мерседес', 'мерс'], ['audi', 'ауди'], ['lexus', 'лексус'], ['honda', 'хонда'],
  ['hyundai', 'хендай', 'хундай'], ['kia', 'киа'], ['ford', 'форд'], ['tesla', 'тесла'], ['porsche', 'порше'], ['mitsubishi', 'митсубиси', 'мицубиси'],
  ['car', 'машина', 'автомобиль'], ['motorcycle', 'мотоцикл', 'motorbike'], ['bicycle', 'велосипед', 'bike'], ['scooter', 'самокат', 'скутер'],
  ['sofa', 'диван', 'couch'], ['bed', 'кровать'], ['mattress', 'матрас'], ['table', 'стол'], ['chair', 'стул', 'кресло'],
  ['wardrobe', 'шкаф', 'closet', 'cabinet'], ['mirror', 'зеркало'], ['carpet', 'ковер', 'ковёр'], ['lamp', 'лампа', 'светильник'],
  ['stroller', 'коляска', 'pram'], ['toy', 'игрушк'], ['dress', 'платье'], ['shoes', 'обувь', 'туфли'], ['sneakers', 'кроссовки'], ['bag', 'сумка'], ['suit', 'костюм'],
  ['cleaning', 'уборка', 'клининг'], ['repair', 'ремонт'], ['tutor', 'репетитор'], ['moving', 'переезд'], ['driver', 'водитель'], ['job', 'работа', 'vacancy', 'вакансия'],
];
// "диваны" -> "диван": drop a common Russian ending, or a plural -s, when enough of the word is left.
function stem(w) {
  if (/^[а-яё]+$/.test(w)) {
    const s = w.replace(/(ами|ями|ого|ему|ов|ев|ей|ой|ом|ем|ам|ах|ях|ая|ый|ий|ые|ие|ы|и|а|я|у|ю|е|о|ь)$/, '');
    return s.length >= 4 ? s : w;
  }
  return /^[a-z]{4,}s$/.test(w) && !w.endsWith('ss') ? w.slice(0, -1) : w;
}
const INDEX = new Map();
for (const g of SYNONYMS) for (const w of g) for (const k of [w, stem(w)]) INDEX.set(k, [...(INDEX.get(k) || []), ...g]);

// Variant format (search_listings in SQL reads the same one):
//   abc    typed by the user: may sit anywhere in the text
//   ^abc   synonym: a word starts with it
//   ^abc$  short Latin synonym: whole word only (so "toy" does not find "toyota")
const asSynonym = (w) => (/^[a-z0-9]{1,5}$/.test(w) ? `^${w}$` : `^${stem(w)}`);
// One wrong, missing, extra or swapped letter.
function oneOff(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}
const guess = (w) => (w.length < 4 || INDEX.has(w) ? [] : [...INDEX.keys()].filter((k) => k.length >= 4 && oneOff(w, k)).flatMap((k) => INDEX.get(k)));

// typos: also try dictionary words one letter away (used only when the plain search found nothing)
export function termGroups(q, typos = false) {
  const words = String(q || '').toLowerCase().slice(0, 60).split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 6);
  return words.map((w) => {
    const s = stem(w);
    const syn = [...(INDEX.get(w) || []), ...(INDEX.get(s) || []), ...(typos ? guess(w) : [])].filter((x) => x !== w).map(asSynonym);
    return [...new Set([s, ...syn])];
  });
}
const hit = (v, hay) => {
  if (v[0] !== '^') return hay.includes(v);
  const whole = v.endsWith('$');
  return new RegExp(`(?<![\\p{L}\\p{N}])${v.slice(1, whole ? -1 : undefined)}${whole ? 's?(?![\\p{L}\\p{N}])' : ''}`, 'u').test(hay);
};
export function matchesText(q, ...texts) {
  const hay = texts.filter(Boolean).join(' ').toLowerCase();
  return termGroups(q).every((g) => g.some((v) => hit(v, hay)));
}
