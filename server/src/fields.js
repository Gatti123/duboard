// Pure helpers about categories, extra fields and prices. Used by the server and by the Mini App (web/src imports this file).
export const RENTAL = 'car_rental'; // only partner companies post here (partners.js)

export const subOf = (cat, sub) => cat?.subs.find((x) => x.key === sub);
export const isVehicle = (cat, sub) => !!(cat?.fields && subOf(cat, sub)?.veh);
export const hasFields = (cat, sub) => !!cat?.fieldsAll || isVehicle(cat, sub);
// Things that can be reserved for a buyer: not services, jobs or rentals.
export const isGoods = (key) => !['services', 'jobs', RENTAL].includes(key);
export const brandsOf = (cat, sub) => subOf(cat, sub)?.brands || cat?.brands;
// Is this field asked, given the other answers?
export const fieldOn = (f, attrs) => !f.when || Object.entries(f.when).every(([k, v]) => (v === '*' ? attrs?.[k] != null && attrs[k] !== '' : attrs?.[k] === v));
// Keep only valid attrs for a category; anything unknown is dropped.
export function cleanAttrs(cat, raw = {}) {
  const out = {};
  for (const f of cat?.fields || []) {
    const v = raw?.[f.key];
    if (v === undefined || v === null || v === '') continue;
    if (f.type === 'select') { if (f.options.some((o) => o.key === v)) out[f.key] = v; }
    else if (f.type === 'multi') { const a = f.options.map((o) => o.key).filter((k) => Array.isArray(v) && v.includes(k)); if (a.length) out[f.key] = a; }
    else if (f.type === 'number') { const n = Number(v); if (Number.isFinite(n) && n >= 0 && n <= (f.max || 1e9)) out[f.key] = Math.round(n * 100) / 100; }
    else { const t = String(v).trim().slice(0, f.max || 40); if (t) out[f.key] = t; }
  }
  for (const f of cat?.fields || []) if (f.key in out && !fieldOn(f, out)) delete out[f.key];
  return out;
}
// First required field that is still empty.
export const missingField = (cat, attrs) => (cat?.fields || []).find((f) => f.req && fieldOn(f, attrs) && attrs[f.key] === undefined)?.key || null;
// Does a stored value match a filter value? (feed filters and saved searches use the same rule)
export function attrMatches(f, have, want) {
  if (f.type === 'multi') return Array.isArray(have) && have.includes(want);
  if (f.type === 'text') return String(have || '').toLowerCase().includes(String(want).toLowerCase());
  return have !== undefined && have !== null && String(have) === String(want);
}
export const filterValid = (f, v) => f.filter !== false && (f.type === 'text' || (f.type === 'number' ? f.pick?.some((o) => o.key === String(v)) : f.options.some((o) => o.key === v)));

// Price in words: "5,000–8,000 AED/month", "from 150 AED", "120 AED/day".
const num = (n) => Number(n).toLocaleString('en-US');
const PER = { ru: { month: 'мес', day: 'день', hour: 'час' }, en: { month: 'month', day: 'day', hour: 'hour' } };
export function priceLabel(l, lang) {
  const ru = lang === 'ru';
  const a = l.attrs || {};
  const p = l.price == null ? null : Number(l.price);
  if (l.category === 'jobs') {
    if (!p && !a.salary_to) return ru ? 'Договорная' : 'Negotiable';
    const sum = p && a.salary_to ? `${num(p)}–${num(a.salary_to)}` : p ? num(p) : `${ru ? 'до' : 'up to'} ${num(a.salary_to)}`;
    return `${sum} AED${a.per ? `/${PER[lang][a.per]}` : ''}`;
  }
  if (p == null) return ru ? 'Договорная' : 'Negotiable';
  if (l.category === RENTAL) return `${num(p)} AED/${PER[lang].day}`;
  if (p === 0) return ru ? 'Бесплатно' : 'Free';
  if (l.category === 'services' && a.unit) return a.unit === 'from' ? `${ru ? 'от' : 'from'} ${num(p)} AED` : `${num(p)} AED${a.unit === 'hour' ? `/${PER[lang].hour}` : ''}`;
  return `${num(p)} AED`;
}
