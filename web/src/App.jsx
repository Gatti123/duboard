import React, { useEffect, useState, useCallback, useRef, useLayoutEffect } from 'react';
import { CatIcon, TabIcon, ArtIcon, PinIcon, CamIcon, StarIcon, ShareIcon, FlagIcon, ShieldIcon, ChatIcon, BellIcon, HelpIcon, PhoneIcon, CopyIcon, GlobeIcon, EyeIcon, RefreshIcon, MoreIcon, PencilIcon, BoxIcon, ClockIcon, LockIcon, BoltIcon, CheckIcon } from './icons.jsx';
import { createPortal } from 'react-dom';
import { api } from './api.js';
import { dict } from './i18n.js';
import { compressImage, makeThumb } from './compress.js';
import { LEGAL, UPDATED, fillLegal } from './legal.js';
import { makeShareCard } from './shareCard.js';
import { guessCategory } from './guess.js';
import { RENTAL, subOf, isVehicle as isVeh, hasFields, isGoods, brandsOf, fieldOn, priceLabel } from '../../server/src/fields.js';
import { tg, haptic, hapticNotify, fmt, timeAgo, confirmDialog, registerToast, toast, loadDraft, saveDraft, clearDraft, loadFeedLoc, saveFeedLoc, loadPostLoc, savePostLoc, askWriteAccess } from './utils.js';

const MAX_PHOTOS = 5;
const PAGE = 20;

const L = (o, t) => o?.[t.lang] ?? '';
const langTag = (l) => (l === 'ru' ? 'RU' : 'EN');

// Feed thumbnail lives next to the full photo as <name>_t.jpg; older photos have none (fallback to the original).
const thumbUrl = (u) => u.replace(/\.(jpe?g|png|webp)$/i, '_t.jpg');
const onThumbErr = (full) => (e) => { const el = e.currentTarget; if (el.dataset.fb) return; el.dataset.fb = '1'; el.src = full; };

const centerTile = (e) => { try { e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } catch { /* ignore */ } };

const priceText = (t, l) => priceLabel(l, t.lang);

/* ---------- taxonomy helpers (the server sends the taxonomy, these just read it) ---------- */
const optLabel = (field, key, t, chip) => { const o = field.options?.find((x) => x.key === key); return (o && L((chip && o.chip) || o, t)) || key; };
const unitOf = (f, t) => (f.unit === 'aed' ? 'AED' : f.unit === 'km' ? t.km : '');
// One extra field as text: "Automatic", "Russian, English", "1,000 AED", "No deposit".
// chip: for places without the field name, "Free delivery" instead of "Free".
function fieldText(f, v, t, chip = true) {
  if (v === undefined || v === null || v === '') return '';
  if (f.type === 'select') return optLabel(f, v, t, chip);
  if (f.type === 'multi') return v.map((k) => optLabel(f, k, t)).join(', ');
  if (f.type === 'number') { const p = f.pick?.find((o) => o.key === String(v)); return p ? L(p, t) : `${fmt(v)}${f.unit ? ` ${unitOf(f, t)}` : ''}`; }
  return String(v);
}
const placeholderOf = (f, t) => (typeof f.placeholder === 'object' ? L(f.placeholder, t) : f.placeholder);
// "Sold" makes no sense for a job or a service.
const statusText = (t, l) => (l.status === 'sold' && !isGoods(l.category) ? t.closedStatus : t.status[l.status]);

function areaOf(l, locs) {
  const e = locs.find((x) => x.key === l.emirate);
  return { e, a: e?.areas.find((x) => x.key === l.area) };
}
const placeOf = (l, locs, t) => { const { e, a } = areaOf(l, locs); return a ? `${L(a, t)}, ${L(e, t)}` : ''; };
const areaName = (l, locs, t) => { const { a } = areaOf(l, locs); return a ? L(a, t) : ''; };
const locOk = (locs, e, a) => !!locs.find((x) => x.key === e)?.areas.some((x) => x.key === a);

function tagsOf(l, tax, t) {
  const cat = tax.find((c) => c.key === l.category);
  const sub = subOf(cat, l.subcategory);
  const out = [];
  if (sub) out.push(L(sub, t));
  if (l.condition) out.push(t.cond[l.condition]);
  if (l.brand) out.push(l.brand);
  for (const f of cat?.fields || []) if (!f.hidden) { const v = fieldText(f, l.attrs?.[f.key], t); if (v) out.push(v); }
  if (l.year) out.push(String(l.year));
  if (l.mileage != null) out.push(`${fmt(l.mileage)} km`);
  return out;
}

// short line under the title on the card: vehicles show year / km / specs, everything else subcategory / condition
function cardTags(l, tax, t) {
  const cat = tax.find((c) => c.key === l.category);
  const pick = (keys) => keys.map((k) => { const f = cat?.fields?.find((x) => x.key === k); return f && fieldText(f, l.attrs?.[k], t); }).filter(Boolean).join(' · ');
  if (l.category === RENTAL) return [pick(['klass']), Number(l.attrs?.deposit) === 0 && pick(['deposit']), l.attrs?.delivery === 'free' && pick(['delivery'])].filter(Boolean).join(' · ');
  if (l.category === 'jobs') return [pick(['kind']), L(subOf(cat, l.subcategory), t)].filter(Boolean).join(' · ');
  if (l.category === 'services') return [L(subOf(cat, l.subcategory), t), pick(['visit'])].filter(Boolean).join(' · ');
  if (l.year || l.mileage != null) {
    const specs = cat?.fields?.find((f) => f.key === 'specs');
    return [l.year, l.mileage != null && `${fmt(l.mileage)} km`, l.attrs?.specs && specs && optLabel(specs, l.attrs.specs, t)].filter(Boolean).join(' · ');
  }
  return tagsOf(l, tax, t).slice(0, 2).join(' · ');
}

function describeSearch(p, tax, locs, t) {
  const parts = [];
  const cat = tax.find((c) => c.key === p.category);
  if (p.q) parts.push(`«${p.q}»`);
  if (cat) parts.push(`${cat.icon} ${L(cat, t)}`);
  const sub = subOf(cat, p.sub);
  if (sub) parts.push(L(sub, t));
  if (p.brand) parts.push(p.brand);
  for (const f of cat?.fields || []) {
    const v = p[`a_${f.key}`];
    if (v) parts.push(fieldText(f, f.type === 'multi' ? [v] : v, t));
  }
  if (p.condition) parts.push(t.cond[p.condition]);
  if (p.price_min) parts.push(`${t.priceFrom} ${fmt(p.price_min)}`);
  if (p.price_max) parts.push(`${t.priceTo} ${fmt(p.price_max)} ${t.aed}`);
  if (p.year_min) parts.push(`${t.yearFrom} ${p.year_min}`);
  if (p.year_max) parts.push(`${t.yearUpTo} ${p.year_max}`);
  if (p.mileage_max) parts.push(`${t.mileageUpTo} ${fmt(p.mileage_max)} km`);
  if (p.lang) parts.push(langTag(p.lang));
  const e = locs.find((x) => x.key === p.emirate);
  const a = e?.areas.find((x) => x.key === p.area);
  if (e) parts.push(`${a ? `${L(a, t)}, ` : ''}${L(e, t)}`);
  return parts.join(' · ') || t.anything;
}

/* ---------- small UI pieces ---------- */

function Empty({ art, icon, title, hint, action, onAction }) {
  return (
    <div className="empty">
      <div className="big">{art ? <ArtIcon k={art} /> : icon}</div>
      <b>{title}</b>
      {hint && <div>{hint}</div>}
      {action && <button onClick={onAction}>{action}</button>}
    </div>
  );
}

// "Add to home screen": status is 'unsupported' | 'unknown' | 'added' | 'missed'.
const HOME_KEY = 'duboard_home_v1';
const homeStore = () => { try { return JSON.parse(localStorage.getItem(HOME_KEY) || '{}') || {}; } catch { return {}; } };
const homeSave = (d) => { try { localStorage.setItem(HOME_KEY, JSON.stringify(d)); } catch { /* ignore */ } };
const visits = (homeStore().n || 0) + 1;
homeSave({ ...homeStore(), n: visits });
function useHome() {
  const [st, setSt] = useState('unsupported');
  useEffect(() => {
    if (!tg?.checkHomeScreenStatus || !tg.isVersionAtLeast?.('8.0')) return;
    try { tg.checkHomeScreenStatus((x) => setSt(x)); } catch { /* ignore */ }
  }, []);
  const add = () => { haptic('light'); try { tg.addToHomeScreen(); } catch { /* ignore */ } };
  return [st === 'unknown' || st === 'missed', add];
}
function HomeTip({ t }) {
  const [can, add] = useHome();
  const [off, setOff] = useState(() => visits < 3 || !!homeStore().off);
  if (!can || off) return null;
  const close = () => { homeSave({ ...homeStore(), off: 1 }); setOff(true); };
  return (
    <div className="home-tip">
      <span className="mark">D</span>
      <span className="grow">{t.homeTip}</span>
      <button className="small" onClick={() => { add(); close(); }}>{t.homeAdd}</button>
      <button className="hx" onClick={close} aria-label={t.close}>×</button>
    </div>
  );
}

function ErrorBox({ t, onRetry }) {
  return (
    <div className="empty">
      <div className="big"><ArtIcon k="alert" /></div>
      <b>{t.loadFailed}</b>
      <div>{t.loadFailedHint}</div>
      <button onClick={() => { haptic('light'); onRetry(); }}><RefreshIcon size={15} /> {t.retry}</button>
    </div>
  );
}

function Skeletons() {
  return (
    <div className="grid">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="cardsk" style={{ '--i': i % 6 }}>
          <div className="sk" style={{ aspectRatio: '1' }} />
          <div style={{ padding: '10px 11px 12px' }}>
            <div className="sk" style={{ height: 15, width: '46%' }} />
            <div className="sk" style={{ height: 12, marginTop: 9, width: '88%' }} />
            <div className="sk" style={{ height: 12, marginTop: 6, width: '62%' }} />
            <div className="sk" style={{ height: 10, marginTop: 10, width: '40%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="detailsk">
      <div className="sk" style={{ height: 260, borderRadius: 0, margin: '0 -14px' }} />
      <div className="sk" style={{ height: 26, width: '40%', marginTop: 18 }} />
      <div className="sk" style={{ height: 18, width: '80%', marginTop: 12 }} />
      <div className="sk" style={{ height: 14, width: '95%', marginTop: 20 }} />
      <div className="sk" style={{ height: 14, width: '90%', marginTop: 8 }} />
      <div className="sk" style={{ height: 14, width: '60%', marginTop: 8 }} />
    </div>
  );
}

function Pills({ options, value, onChange, clearable = true }) {
  return (
    <div className="pills">
      {options.map((o) => (
        <button key={o.key} type="button" className={`pl ${value === o.key ? 'on' : ''}`}
          onClick={() => { haptic('light'); onChange(value === o.key && clearable ? '' : o.key); }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// Bottom sheet with slide-up animation. body/footer are functions that receive an animated close().
function Sheet({ title, onClose, body, footer }) {
  const [out, setOut] = useState(false);
  const close = useCallback(() => { setOut(true); setTimeout(onClose, 200); }, [onClose]);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);
  // rendered into <body> so no animated/transformed ancestor can become its containing block
  return createPortal(
    <div className={`sheet-wrap ${out ? 'out' : ''}`}>
      <div className="backdrop" onClick={close} />
      <div className="sheet" role="dialog">
        <div className="grab" />
        <div className="sh-head"><b>{title}</b><button className="x" onClick={close} aria-label="close">×</button></div>
        <div className="sh-body">{body(close)}</div>
        {footer && <div className="sh-foot">{footer(close)}</div>}
      </div>
    </div>,
    document.body,
  );
}

// Saved listings, shared by the cards and the listing page.
const favs = { ids: new Set(), me: null, subs: new Set(), busy: new Set() };
const setFav = (id, on) => { if (on) favs.ids.add(id); else favs.ids.delete(id); favs.subs.forEach((f) => f()); };
function useFav(id) {
  const [on, setOn] = useState(favs.ids.has(id));
  useEffect(() => { const f = () => setOn(favs.ids.has(id)); f(); favs.subs.add(f); return () => favs.subs.delete(f); }, [id]);
  return on;
}
function FavStar({ l, t }) {
  const on = useFav(l.id);
  if (l.owner_id === favs.me) return null;
  const tap = async (e) => {
    e.stopPropagation();
    if (favs.busy.has(l.id)) return;
    favs.busy.add(l.id);
    haptic('light');
    setFav(l.id, !on);
    try { const r = await api.toggleFav(l.id); setFav(l.id, r.favorite); toast(r.favorite ? t.favAdded : t.favRemoved); }
    catch { setFav(l.id, on); toast(t.errGeneric); }
    favs.busy.delete(l.id);
  };
  return <button className={`fav ${on ? 'on' : ''}`} onClick={tap} aria-label={t.favs} aria-pressed={on}><StarIcon size={17} filled={on} /></button>;
}

function Card({ l, i, t, tax, locs, onOpen }) {
  const cat = tax.find((c) => c.key === l.category);
  const small = cardTags(l, tax, t);
  const area = areaName(l, locs, t);
  const fresh = (!l.status || l.status === 'approved') && Date.now() - new Date(l.approved_at || l.created_at).getTime() < 864e5;
  return (
    <div className={`card ${l.status === 'sold' ? 'sold' : ''} ${l.hl ? 'hl' : ''}`} style={{ '--i': i % 10 }} onClick={() => { haptic('light'); onOpen(l.id); }}>
      <div className={`ph ${l.photos?.[0] ? '' : 'none'}`}>
        {l.photos?.[0]
          ? <img src={thumbUrl(l.photos[0])} onError={onThumbErr(l.photos[0])} alt="" loading="lazy" ref={(el) => { if (el?.complete) el.classList.add('ld'); }} onLoad={(e) => e.currentTarget.classList.add('ld')} />
          : <span className="ico"><CatIcon k={l.category} size={44} fallback={cat?.icon} /></span>}
        {l.top ? <span className="tp">★ {t.topBadge}</span> : l.reserved_at && l.status === 'approved' ? <span className="rsv">{t.reservedBadge}</span> : fresh && <span className="new">{t.newBadge}</span>}
        {['pending', 'rejected'].includes(l.status) && <span className={`stt ${l.status}`}>{t.status[l.status]}</span>}
        {l.photos?.length > 1 && <span className="cnt"><CamIcon size={11} /> {l.photos.length}</span>}
        {l.status === 'sold' && <span className="soldv">{statusText(t, l)}</span>}
        <FavStar l={l} t={t} />
      </div>
      <div className="cb">
        <div className="pr">{priceText(t, l)}</div>
        {l.category === RENTAL && l.attrs?.price_month > 0 && <div className="pr2">{fmt(l.attrs.price_month)} AED/{t.perMonth}</div>}
        <div className="t">{l.title}</div>
        {small && <div className="meta">{small}</div>}
        {area && l.category !== RENTAL && <div className="meta"><PinIcon /> {area}</div>}
        {l.category !== RENTAL && <div className="meta">{timeAgo(l.approved_at || l.created_at, t.lang)}</div>}
      </div>
    </div>
  );
}

// Paid "Top" listings inside the feed: one wide card first, then one after every `every` ordinary cards.
// Built from the beginning every time, so loading more pages never moves what is already on the screen.
// A listing is shown once: if it was already in the feed as an ordinary card, it does not take a paid place again.
function withTops(items, tops, every) {
  if (!tops?.length) return items.map((l) => ({ l }));
  const isTop = new Set(tops.map((x) => x.id));
  const used = new Set();
  const next = () => { const x = tops.find((y) => !used.has(y.id)); if (x) { used.add(x.id); return { l: x, wide: true }; } return null; };
  const out = [next()];
  let n = 0;
  for (const l of items) {
    if (used.has(l.id)) continue;
    if (isTop.has(l.id)) used.add(l.id);
    out.push({ l: isTop.has(l.id) ? { ...l, top: true } : l });
    if (++n % every === 0) { const x = next(); if (x) out.push(x); }
  }
  return out;
}

function ListView({ items, t, tax, locs, onOpen, empty, insert, tops, every = 10 }) {
  if (!items) return <Skeletons />;
  if (!items.length && !tops?.length) return empty;
  const row = ({ l, wide }, i) => {
    const c = <Card key={wide ? `top${l.id}` : l.id} l={l} i={i} t={t} tax={tax} locs={locs} onOpen={onOpen} />;
    return wide ? <div className="top-wide" key={`top${l.id}`}><div className="top-h"><b>★ {t.topAds}</b></div>{c}</div> : c;
  };
  const rows = withTops(items, tops, every);
  const at = rows[0]?.wide ? 5 : 4; // after two full lines of ordinary cards
  return <div className="grid">{rows.slice(0, at).map(row)}{insert}{rows.slice(at).map((x, i) => row(x, i + at))}</div>;
}

/* ---------------- Filters ---------------- */

const EMPTY_F = { brand: '', condition: '', priceMin: '', priceMax: '', yearMin: '', yearMax: '', mileageMax: '', attrs: {} };

function FilterSheet({ t, cat, sub, f, lang, onApply, onClose }) {
  const [d, setD] = useState(f);
  const [dl, setDl] = useState(lang);
  const set = (k) => (e) => setD({ ...d, [k]: e.target.value });
  const veh = cat?.year && (!sub || hasFields(cat, sub));
  const extra = cat?.fields && (!sub || hasFields(cat, sub)) ? cat.fields.filter((fl) => fl.filter !== false && fieldOn(fl, d.attrs)) : [];
  const brands = brandsOf(cat, sub);
  // an answer that depended on another one is dropped with it (visa for a vacancy)
  const setAttr = (k, v) => setD((p) => { const attrs = { ...p.attrs, [k]: v }; for (const fl of cat?.fields || []) if (attrs[fl.key] && !fieldOn(fl, attrs)) delete attrs[fl.key]; return { ...p, attrs }; });
  const reset = () => { setD(EMPTY_F); setDl(''); };
  return (
    <Sheet title={t.filters} onClose={onClose}
      body={() => (
        <>
          <label className="sh-label">{cat?.key === RENTAL ? t.priceDayRange : cat?.key === 'jobs' ? t.salaryRange : t.priceRange}</label>
          <div className="row" style={{ marginTop: 0 }}>
            <input inputMode="decimal" placeholder={t.priceMin} value={d.priceMin} onChange={set('priceMin')} />
            <input inputMode="decimal" placeholder={t.priceMax} value={d.priceMax} onChange={set('priceMax')} />
          </div>

          {!cat && <div className="hintbox">{t.pickCatHint}</div>}

          {brands && cat.key !== RENTAL && (
            <>
              <label className="sh-label">{t.brand}</label>
              <Pills options={brands.map((b) => ({ key: b, label: b }))} value={d.brand} onChange={(v) => setD({ ...d, brand: v })} />
            </>
          )}
          {cat?.condition && (
            <>
              <label className="sh-label">{t.condition}</label>
              <Pills options={[{ key: 'new', label: t.cond.new }, { key: 'used', label: t.cond.used }]} value={d.condition} onChange={(v) => setD({ ...d, condition: v })} />
            </>
          )}
          {veh && (
            <>
              <label className="sh-label">{t.yearRange}</label>
              <div className="row" style={{ marginTop: 0 }}>
                <input inputMode="numeric" placeholder={t.yearMin} value={d.yearMin} onChange={set('yearMin')} />
                <input inputMode="numeric" placeholder={t.yearTo} value={d.yearMax} onChange={set('yearMax')} />
              </div>
              {cat.mileage && <label className="sh-label">{t.mileageMax}</label>}
              {cat.mileage && <input inputMode="numeric" placeholder="100000" value={d.mileageMax} onChange={set('mileageMax')} />}
            </>
          )}
          {extra.map((fl) => (
            <div key={fl.key}>
              <label className="sh-label">{L(fl, t)}</label>
              {fl.type === 'text'
                ? <input placeholder={placeholderOf(fl, t)} maxLength={fl.max} value={d.attrs[fl.key] || ''} onChange={(e) => setAttr(fl.key, e.target.value)} />
                : <Pills options={(fl.pick || fl.options).map((o) => ({ key: o.key, label: L(o, t) }))} value={d.attrs[fl.key] || ''} onChange={(v) => setAttr(fl.key, v)} />}
            </div>
          ))}
          {brands && cat.key === RENTAL && (
            <>
              <label className="sh-label">{t.brand}</label>
              <Pills options={brands.map((b) => ({ key: b, label: b }))} value={d.brand} onChange={(v) => setD({ ...d, brand: v })} />
            </>
          )}
          {cat?.key !== RENTAL && <>
          <label className="sh-label">{t.adLang}</label>
          <Pills options={[{ key: 'ru', label: 'RU' }, { key: 'en', label: 'EN' }]} value={dl} onChange={setDl} />
          </>}
        </>
      )}
      footer={(close) => (
        <div className="row" style={{ marginTop: 0 }}>
          <button className="ghost" style={{ flex: '0 0 auto' }} onClick={reset}>{t.reset}</button>
          <button onClick={() => { onApply(d, dl); close(); }}>{t.show}</button>
        </div>
      )}
    />
  );
}

function LocationSheet({ t, locs, loc, onPick, onClose }) {
  const [em, setEm] = useState(loc.emirate);
  const [aq, setAq] = useState('');
  const cur = locs.find((e) => e.key === em);
  const needle = aq.trim().toLowerCase();
  const shown = !cur ? [] : needle ? cur.areas.filter((a) => `${a.ru} ${a.en}`.toLowerCase().includes(needle)) : cur.areas;
  return (
    <Sheet title={t.searchWhere} onClose={onClose}
      body={(close) => (
        <>
          <div className="pills">
            <button className={`pl ${!em ? 'on' : ''}`} onClick={() => { haptic('light'); onPick({ emirate: '', area: '' }); close(); }}>{t.allUAE}</button>
            {locs.map((e) => (
              <button key={e.key} className={`pl ${em === e.key ? 'on' : ''}`} onClick={() => { haptic('light'); setEm(e.key); setAq(''); }}>{L(e, t)}</button>
            ))}
          </div>
          {cur && (
            <>
              <label className="sh-label">{t.area}</label>
              {cur.areas.length > 12 && (
                <input className="area-find" value={aq} placeholder={t.findArea} onChange={(e) => setAq(e.target.value)} />
              )}
              <div className="pills fade-in" key={cur.key}>
                <button className={`pl ${loc.emirate === em && !loc.area ? 'on' : ''}`} onClick={() => { haptic('light'); onPick({ emirate: em, area: '' }); close(); }}>{t.allEmirate}</button>
                {shown.map((a) => (
                  <button key={a.key} className={`pl ${loc.emirate === em && loc.area === a.key ? 'on' : ''}`} onClick={() => { haptic('light'); onPick({ emirate: em, area: a.key }); close(); }}>{L(a, t)}</button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    />
  );
}

/* ---------------- Feed ---------------- */

function Feed({ t, me, onOpen, onPost, onPromote, onSale, onPartner, start = '' }) {
  const tax = me.taxonomy;
  const locs = me.locations;
  const [category, setCategory] = useState(start);
  const [salesRow, setSalesRow] = useState([]);
  const [sub, setSub] = useState('');
  const [lang, setLang] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('new');
  const [f, setF] = useState(EMPTY_F);
  const [sheet, setSheet] = useState(null); // 'filters' | 'loc' | null
  const [loc, setLoc] = useState(() => { const s = loadFeedLoc(); return locs.some((e) => e.key === s.emirate) ? s : { emirate: '', area: '' }; });
  const [items, setItems] = useState(null);
  const [more, setMore] = useState(false);
  const [tops, setTops] = useState(null); // null = not known, so the free-slot card is not shown
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [moreErr, setMoreErr] = useState(false);
  const [reload, setReload] = useState(0);
  const sentinel = useRef(null);
  const cat = tax.find((c) => c.key === category);
  const rental = category === RENTAL;
  const fieldsOn = !!(cat?.fields && (!sub || hasFields(cat, sub)));
  const vehOn = !!(cat?.year && fieldsOn);
  useEffect(() => { api.sales().then(setSalesRow).catch(() => {}); }, []);

  const params = {};
  if (category) params.category = category;
  if (sub) params.sub = sub;
  if (lang && !rental) params.lang = lang;
  if (q.trim()) params.q = q.trim();
  if (sort !== 'new') params.sort = sort;
  if (f.brand) params.brand = f.brand;
  if (f.condition) params.condition = f.condition;
  if (f.priceMin) params.price_min = f.priceMin;
  if (f.priceMax) params.price_max = f.priceMax;
  if (vehOn) {
    if (f.yearMin) params.year_min = f.yearMin;
    if (f.yearMax) params.year_max = f.yearMax;
    if (f.mileageMax) params.mileage_max = f.mileageMax;
  }
  if (fieldsOn) for (const [k, v] of Object.entries(f.attrs)) if (v) params[`a_${k}`] = v;
  // rental cars are delivered, so the place is not a filter there
  if (loc.emirate && !rental) params.emirate = loc.emirate;
  if (loc.emirate && loc.area && !rental) params.area = loc.area;
  const key = JSON.stringify(params);

  useEffect(() => {
    let dead = false;
    setItems(null);
    setFailed(false);
    setMoreErr(false);
    const h = setTimeout(() => {
      api.listings({ ...params, limit: PAGE, offset: 0 })
        .then((d) => { if (!dead) { setItems(d); setMore(d.length === PAGE); } })
        .catch(() => { if (!dead) { setItems([]); setMore(false); setFailed(true); } });
    }, 250);
    return () => { dead = true; clearTimeout(h); };
  }, [key, reload]);

  // paid tops: only those that fit every filter that is on; none while searching by text
  const { sort: _s0, ...topParams } = params;
  const topKey = JSON.stringify(topParams);
  const topsOff = !!q.trim() || rental;
  useEffect(() => {
    let dead = false;
    if (topsOff) { setTops(null); return undefined; }
    const h = setTimeout(() => {
      api.topPromos(topParams).then((d) => { if (!dead) setTops(d || []); }).catch(() => { if (!dead) setTops(null); });
    }, 250);
    return () => { dead = true; clearTimeout(h); };
  }, [topKey, topsOff]);

  const loadMore = useCallback(() => {
    if (!items || !more || loadingMore || moreErr) return;
    setLoadingMore(true);
    api.listings({ ...params, limit: PAGE, offset: items.length })
      .then((d) => { setItems((p) => [...p, ...d.filter((x) => !p.some((y) => y.id === x.id))]); setMore(d.length === PAGE); })
      .catch(() => setMoreErr(true))
      .finally(() => setLoadingMore(false));
  }, [items, more, loadingMore, moreErr, key]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) loadMore(); }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  const changeLoc = (v) => { setLoc(v); saveFeedLoc(v); };
  const pickCategory = (k) => { haptic('light'); setCategory(k); setSub(''); setF(EMPTY_F); if (!['new', 'old', 'price_asc', 'price_desc'].includes(sort) || (k === RENTAL && sort === 'old')) setSort('new'); };
  const pickSub = (k) => {
    haptic('light');
    setSub(k);
    // brand lists differ per sub; vehicle-only fields do not apply to non-vehicle subs
    setF((p) => ({ ...p, brand: '', ...(k && !hasFields(cat, k) ? { yearMin: '', yearMax: '', mileageMax: '', attrs: {} } : {}) }));
  };
  const resetAll = () => { setCategory(''); setSub(''); setLang(''); setQ(''); setF(EMPTY_F); changeLoc({ emirate: '', area: '' }); };

  // removable chips for every active filter
  const chips = [];
  if (f.brand) chips.push([f.brand, () => setF({ ...f, brand: '' })]);
  if (f.condition) chips.push([t.cond[f.condition], () => setF({ ...f, condition: '' })]);
  if (f.priceMin || f.priceMax) chips.push([[f.priceMin && `${t.priceFrom} ${fmt(f.priceMin)}`, f.priceMax && `${t.priceTo} ${fmt(f.priceMax)}`].filter(Boolean).join(' ') + ` ${t.aed}`, () => setF({ ...f, priceMin: '', priceMax: '' })]);
  if (vehOn) {
    if (f.yearMin || f.yearMax) chips.push([[f.yearMin && `${t.priceFrom} ${f.yearMin}`, f.yearMax && `${t.priceTo} ${f.yearMax}`].filter(Boolean).join(' ') + ' ' + t.year.toLowerCase(), () => setF({ ...f, yearMin: '', yearMax: '' })]);
    if (f.mileageMax) chips.push([`≤ ${fmt(f.mileageMax)} km`, () => setF({ ...f, mileageMax: '' })]);
  }
  if (fieldsOn) for (const fl of cat.fields) {
    const v = f.attrs[fl.key];
    if (v) chips.push([fieldText(fl, fl.type === 'multi' ? [v] : v, t), () => setF({ ...f, attrs: { ...f.attrs, [fl.key]: '' } })]);
  }
  if (lang && !rental) chips.push([langTag(lang), () => setLang('')]);
  const filtered = !!(category || sub || lang || q || chips.length || loc.emirate);

  const curEmirate = locs.find((e) => e.key === loc.emirate);
  const locLabel = curEmirate ? (loc.area ? L(curEmirate.areas.find((a) => a.key === loc.area), t) : L(curEmirate, t)) : t.allUAE;
  const sortKeys = rental ? ['new', 'price_asc', 'price_desc', 'month_asc', 'year_desc'] : Object.keys(t.sort).filter((k) => k !== 'month_asc' && (!/^(year|mileage)_/.test(k) || category === 'cars'));

  const subscribe = async () => {
    haptic('light');
    if (!(await askWriteAccess())) return toast(t.subNeedWrite);
    try {
      const { sort: _s, ...subParams } = params;
      const r = await api.saveSearch(subParams);
      hapticNotify('success');
      toast(r.existed ? t.subExists : t.subSaved);
    } catch (e) { hapticNotify('error'); toast(t.errors[e.code] || t.errGeneric); }
  };

  return (
    <>
      <HomeTip t={t} />
      <div className="search">
        <div className="field">
          <svg className="si" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input placeholder={t.search} value={q} onChange={(e) => setQ(e.target.value)} />
          {q && <button className="sclear" onClick={() => { haptic('light'); setQ(''); }} aria-label="clear">×</button>}
        </div>
        <button className={`fbtn ${chips.length > 0 ? 'on' : ''}`} onClick={() => { haptic('light'); setSheet('filters'); }} aria-label={t.filters}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
          {chips.length > 0 && <i className="dot">{chips.length}</i>}
        </button>
      </div>

      <div className="tiles">
        <div className={`tile ${category === '' ? 'on' : ''}`} onClick={(e) => { centerTile(e); pickCategory(''); }}>
          <div className="ic"><CatIcon k="all" size={34} /></div><div className="lb">{t.all}</div>
        </div>
        {tax.filter((c) => !c.partner || me.rental?.on).map((c) => (
          <div key={c.key} className={`tile ${category === c.key ? 'on' : ''}`} onClick={(e) => { centerTile(e); pickCategory(c.key); }}>
            <div className="ic"><CatIcon k={c.key} size={34} fallback={c.icon} /></div><div className="lb">{L(c, t)}</div>
          </div>
        ))}
      </div>

      {cat?.subs.length > 0 && (
        <div className="chips fade-in" key={cat.key}>
          <span className={`chip ${sub === '' ? 'on' : ''}`} onClick={() => pickSub('')}>{t.allSubs}</span>
          {cat.subs.map((s) => (
            <span key={s.key} className={`chip ${sub === s.key ? 'on' : ''}`} onClick={() => pickSub(s.key)}>{L(s, t)}</span>
          ))}
        </div>
      )}

      {chips.length > 0 && (
        <div className="chips act fade-in">
          {chips.map(([label, clear]) => (
            <span key={label} className="chip fx" onClick={() => { haptic('light'); clear(); }}>{label} <b>×</b></span>
          ))}
        </div>
      )}

      <div className="toolbar">
        <div className="tbl">
          {rental
            ? <span className="hint">{t.rentalLine}</span>
            : <button className={`pill ${loc.emirate ? 'on' : ''}`} onClick={() => { haptic('light'); setSheet('loc'); }}><PinIcon size={14} /> {locLabel}</button>}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          {sortKeys.map((k) => <option key={k} value={k}>{rental && k === 'new' ? t.sortRental : t.sort[k]}</option>)}
        </select>
      </div>

      {filtered && (
        <button className="notify-row" onClick={subscribe} title={t.subscribeHint}><BellIcon size={15} /> {t.subscribeLabel}<span>{t.subscribeHint}</span></button>
      )}

      <ListView
        items={items} tops={tops} every={me.topEvery} t={t} tax={tax} locs={locs} onOpen={onOpen}
        insert={<>
          {tops?.length === 0 && (
          <button className="house" onClick={() => { haptic('light'); onPromote(); }}>
            <span className="house-m"><StarIcon size={20} filled /></span>
            <span className="house-t"><b>{t.houseTitle}</b><span>{t.houseText}</span></span>
            <span className="chev">›</span>
          </button>
        )}
          {!category && !q.trim() && salesRow.length > 0 && (
        <div className="sales">
          <div className="sales-h"><BoxIcon size={15} /> {t.salesTitle}</div>
          <div className="sales-row">
            {salesRow.map((x) => (
              <button key={x.id} type="button" className="sale-c" onClick={() => { haptic('light'); onSale(x.id); }}>
                <span className="sale-ph">{x.photos.length ? x.photos.map((u) => <img key={u} src={thumbUrl(u)} onError={onThumbErr(u)} alt="" loading="lazy" />) : <BoxIcon size={26} />}</span>
                <b>{t.things(x.count)}</b>
                <span>{areaName(x, locs, t)}</span>
              </button>
            ))}
          </div>
        </div>
          )}
        </>}
        empty={!failed && rental && !chips.length && !q.trim()
          ? <Empty art="box" title={t.rentalSoon} hint={t.rentalSoonHint} />
          : failed
          ? <ErrorBox t={t} onRetry={() => setReload((n) => n + 1)} />
          : filtered
          ? <Empty art="search" title={t.noResults} hint={t.noResultsHint} action={t.clearAll} onAction={resetAll} />
          : <Empty art="box" title={t.empty} action={t.add} onAction={onPost} />}
      />
      {rental && items && !me.rental?.partner && (
        <button className="house plain" onClick={() => { haptic('light'); onPartner(); }}>
          <span className="house-t"><b>{t.partnerAskTitle}</b><span>{t.partnerAskText}</span></span>
          <span className="chev">›</span>
        </button>
      )}
      {more && <div ref={sentinel} style={{ height: 40 }} />}
      {loadingMore && <div className="center">…</div>}
      {moreErr && (
        <div className="more-err">
          <span>{t.moreFailed}</span>
          <button className="ghost small" onClick={() => { setMoreErr(false); }}><RefreshIcon size={14} /> {t.retry}</button>
        </div>
      )}

      {sheet === 'filters' && (
        <FilterSheet t={t} cat={cat} sub={sub} f={f} lang={lang} onClose={() => setSheet(null)}
          onApply={(nf, nl) => { setF(nf); setLang(nl); }} />
      )}
      {sheet === 'loc' && <LocationSheet t={t} locs={locs} loc={loc} onClose={() => setSheet(null)} onPick={changeLoc} />}
    </>
  );
}

/* ---------------- Detail ---------------- */

function Viewer({ photos, start, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.scrollTo({ left: ref.current.clientWidth * start }); }, [start]);
  return (
    <div className="viewer">
      <div className="vs" ref={ref}>{photos.map((u) => <img key={u} src={u} alt="" />)}</div>
      <button className="close" onClick={onClose}>×</button>
    </div>
  );
}

function Gallery({ photos, onOpen }) {
  const [i, setI] = useState(0);
  return (
    <div className="gallery">
      <div className="slides" onScroll={(e) => setI(Math.round(e.target.scrollLeft / e.target.clientWidth))}>
        {photos.map((u, k) => <img key={u} src={u} alt="" loading={k ? 'lazy' : 'eager'} onClick={() => onOpen(k)} />)}
      </div>
      {photos.length > 1 && <div className="gcount">{i + 1} / {photos.length}</div>}
      {photos.length > 1 && (
        <div className="dots">{photos.map((u, k) => <i key={u} className={k === i ? 'on' : ''} />)}</div>
      )}
    </div>
  );
}

function Badges({ list, t }) {
  const defs = { verified: ['✓', t.badgeVerified, t.badgeVerifiedHint], top: ['🏆', t.badgeTop, t.badgeTopHint] };
  return list.map((k) => defs[k] && <span key={k} className={`tb ${k}`} title={defs[k][2]}>{defs[k][0]} {defs[k][1]}</span>);
}

const openWhatsApp = (phone, text) => {
  const url = `https://wa.me/${phone.replace(/\D/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
  if (tg?.openLink) tg.openLink(url); else window.open(url);
};
const copyText = async (text) => {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch { /* ignore */ } ta.remove();
  }
};
function PhoneRow({ phone, t, onCopy }) {
  return (
    <div className="phone-row">
      <span className="ph-ic"><PhoneIcon size={20} /></span>
      <div className="grow">
        <div className="hint">{t.phoneShort}</div>
        <b className="ph-num">{phone}</b>
      </div>
      <button className="ghost small" onClick={async () => { await copyText(phone); onCopy?.(); hapticNotify('success'); toast(t.phoneCopied); }} aria-label={t.phoneCopy}><CopyIcon size={14} /> {t.phoneCopy}</button>
    </div>
  );
}

function Seller({ id, t, me, onBack, onOpen }) {
  const [s, setS] = useState(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => { setFailed(false); api.seller(id).then(setS).catch(() => setFailed(true)); }, [id, reload]);
  useEffect(() => {
    if (!tg) return;
    tg.BackButton.show();
    tg.BackButton.onClick(onBack);
    return () => { tg.BackButton.offClick(onBack); tg.BackButton.hide(); };
  }, [onBack]);
  if (failed) return <div className="detail"><ErrorBox t={t} onRetry={() => setReload((n) => n + 1)} /></div>;
  if (!s) return <div className="center">{t.loading}</div>;
  const link = me.botUsername && me.shortName
    ? `https://t.me/${me.botUsername}/${me.shortName}?startapp=seller_${s.id}`
    : `https://t.me/${me.botUsername}?start=seller_${s.id}`;
  const share = () => {
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(s.name || '')}`;
    if (tg) tg.openTelegramLink(url); else window.open(url);
  };
  const since = t.lang === 'ru'
    ? new Date(s.since).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^\d+ | г\.$/g, '') // "декабря 2026"
    : new Date(s.since).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return (
    <div className="detail seller-page">
      <div className="sp-head">
        {s.partner?.logo ? <img className="avatar big" src={s.partner.logo} alt="" /> : <div className="avatar big">{(s.partner?.name || s.name || '?')[0]}</div>}
        <div className="sp-name">{s.partner?.name || s.name}</div>
        {s.partner && <div className="mini-badges center-row"><span className="tb"><CheckIcon size={12} /> {t.partnerBadge}</span></div>}
        {s.partner && (s.partner.area || s.partner.hours) && <div className="hint">{s.partner.area && <><PinIcon size={12} /> {placeOf(s.partner, me.locations, t)}</>}{s.partner.area && s.partner.hours && ' · '}{s.partner.hours && <><ClockIcon size={12} /> {s.partner.hours}</>}</div>}
        {s.username && !s.partner && <div className="hint">@{s.username}</div>}
        {s.badges.length > 0 && <div className="mini-badges center-row"><Badges list={s.badges} t={t} /></div>}
        <div className="hint">{t.sellerSince} {since}</div>
      </div>
      {!s.partner && <div className="sp-stats">
        <div><b>{s.active}</b><span>{t.activeCount}</span></div>
        <div><b>{s.sold}</b><span>{t.soldCount}</span></div>
      </div>}
      {s.partner?.about && <div className="desc">{s.partner.about}</div>}
      {s.partner?.phone && <PhoneRow phone={s.partner.phone} t={t} />}
      <div className="sp-actions">
        {s.partner?.whatsapp && id !== me.id && <button className="grow" onClick={() => openWhatsApp(s.partner.whatsapp, '')}>WhatsApp</button>}
        {s.username && id !== me.id && <button className={s.partner?.whatsapp ? 'ghost grow' : 'grow'} onClick={() => (tg ? tg.openTelegramLink(`https://t.me/${s.username}`) : window.open(`https://t.me/${s.username}`))}>{s.partner ? 'Telegram' : t.writeSeller}</button>}
        {s.partner ? <button className="ghost sq" onClick={share} aria-label={t.shareProfile}><ShareIcon size={20} /></button> : <button className="ghost" onClick={share}>↗ {t.shareProfile}</button>}
      </div>
      <ListView items={s.listings} t={t} tax={me.taxonomy} locs={me.locations} onOpen={onOpen} empty={<div className="hint center">{t.noActive}</div>} />
    </div>
  );
}

// Seller-side paid promotion (Telegram Stars)
function BoostSheet({ l, t, me, onClose, onPaid }) {
  const [cat, setCat] = useState(null);
  const [product, setProduct] = useState('');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.promoCatalog(l.id).then((d) => { setCat(d.products); const p = d.products.find((x) => x.available); if (p) { setProduct(p.key); setDays(String(p.durations[0].days)); } }).catch(() => setCat([])); }, [l.id]);
  const cur = cat?.find((p) => p.key === product);
  const dur = cur?.durations.find((d) => String(d.days) === days);
  const kit = cat?.find((p) => p.kind === 'kit');
  const kinds = ['bump', 'highlight', 'top'].filter((k) => cat?.some((p) => p.kind === k));
  const kind = cur?.kind;
  const stars = (key, d) => cat.find((p) => p.key === key)?.durations.find((x) => x.days === d)?.stars ?? NaN;
  // what the parts of the set cost one by one
  const kitDays = kit?.durations[0].days;
  const apart = kit ? stars('top_all', kitDays) + stars('highlight', kitDays) + kit.bumps * stars('bump', 1) : NaN;
  const pickProduct = (k) => { setProduct(k); const p = cat.find((x) => x.key === k); setDays(p && p.available ? String(p.durations[0].days) : ''); };
  const pickKind = (k) => { haptic('light'); const of = cat.filter((p) => p.kind === k); pickProduct((of.find((p) => p.available) || of[0]).key); };
  const minPrice = (k) => Math.min(...cat.filter((p) => p.kind === k).flatMap((p) => p.durations.map((d) => d.stars)));
  const zones = kind === 'top' ? cat.filter((p) => p.kind === 'top') : [];
  const category = L(me.taxonomy.find((c) => c.key === l.category), t);
  const area = areaName(l, me.locations, t);
  const why = (p) => (p.reason === 'full' ? t.boostFull : t.boostNoArea);
  const pay = async (close) => {
    if (!tg?.openInvoice) return toast(t.boostOnlyTg);
    setBusy(true);
    try {
      const { link } = await api.promoInvoice({ listing_id: l.id, product, days: Number(days) });
      tg.openInvoice(link, (status) => {
        if (status === 'paid') { hapticNotify('success'); toast(t.boostPaid); close(); onPaid?.(); }
        else if (status === 'failed') { hapticNotify('error'); toast(t.errGeneric); }
        setBusy(false);
      });
    } catch (e) { hapticNotify('error'); toast(t.errors[e.code] || t.errGeneric); setBusy(false); }
  };
  return (
    <Sheet title={<><StarIcon size={19} /> {t.boost}</>} onClose={onClose}
      body={() => !cat ? <div className="center">…</div> : (
        <div>
          {!cat.length && <div className="err">{t.loadFailed}</div>}
          {kit && (
            <button type="button" className={`boost-opt kit ${product === kit.key ? 'on' : ''} ${kit.available ? '' : 'off'}`} onClick={() => { haptic('light'); pickProduct(kit.key); }}>
              <b><BoltIcon size={16} filled /> {t.kitName}</b>
              <span className="hint">{kit.available ? t.kitDesc(kitDays, kit.bumps) : why(kit)}</span>
              <span className="from">{kit.durations[0].stars}★{apart > kit.durations[0].stars && <s>{apart}★</s>}</span>
            </button>
          )}
          <div className="kinds">
            {kinds.map((k) => (
              <button key={k} type="button" className={kind === k ? 'on' : ''} onClick={() => pickKind(k)}>
                <b>{t.boostKind[k]}</b><span>{k === 'bump' ? '' : `${t.boostFrom} `}{minPrice(k)}★</span>
              </button>
            ))}
          </div>
          {cur && kind !== 'kit' && <div className="kind-d">{kind === 'top' ? t.boostTopDesc : t.boostProduct[cur.key]}{kind !== 'top' && !cur.available ? ` ${why(cur)}` : ''}</div>}
          {zones.map((p) => (
            <button key={p.key} type="button" className={`boost-opt ${product === p.key ? 'on' : ''} ${p.available ? '' : 'off'}`} onClick={() => { haptic('light'); pickProduct(p.key); }}>
              <b>{t.zoneName[p.scope](p.scope === 'area' ? area : category)}</b>
              <span className="hint">{p.available ? t.zoneDesc[p.scope](category, area) : why(p)}</span>
              <span className="from">{t.boostFrom} {Math.min(...p.durations.map((d) => d.stars))}★</span>
            </button>
          ))}
          {cur?.available && ['top', 'highlight'].includes(cur.kind) && (
            <>
              <label>{t.promoDaysL}</label>
              <Pills clearable={false} options={cur.durations.map((d) => ({ key: String(d.days), label: `${d.days} ${t.promoDaysU} · ${d.stars}★` }))} value={days} onChange={setDays} />
            </>
          )}
          {cur?.available && ['top', 'kit'].includes(cur.kind) && <div className="hint" style={{ marginTop: 8 }}>{t.boostNote}</div>}
        </div>
      )}
      footer={(close) => <button className="grow block" disabled={busy || !cur?.available || !dur} onClick={() => pay(close)}>{dur ? `${t.boostPay} ${dur.stars} ★` : t.boostPick}</button>} />
  );
}

function PromoSheet({ l, t, onClose }) {
  const [kind, setKind] = useState('top');
  const [scope, setScope] = useState('all');
  const [days, setDays] = useState('1');
  const [busy, setBusy] = useState(false);
  const apply = async (close) => {
    setBusy(true);
    try {
      await api.addPromo({ listing_id: l.id, kind, scope, days: Number(days) });
      hapticNotify('success'); toast(t.promoDone); close();
    } catch (e) { hapticNotify('error'); toast(t.errors[e.code] || t.errGeneric); }
    setBusy(false);
  };
  return (
    <Sheet title={t.promo} onClose={onClose}
      body={() => (
        <div>
          <label>{t.promoKindL}</label>
          <Pills clearable={false} options={[{ key: 'top', label: t.promoKind.top }, { key: 'highlight', label: t.promoKind.highlight }]} value={kind} onChange={setKind} />
          {kind === 'top' && (
            <>
              <label>{t.promoScopeL}</label>
              <Pills clearable={false} options={['all', 'cat', 'area'].map((k) => ({ key: k, label: t.promoScope[k] }))} value={scope} onChange={setScope} />
              <div className="hint" style={{ marginTop: 4 }}>{t.promoScopeHint[scope]}</div>
            </>
          )}
          <label>{t.promoDaysL}</label>
          <Pills clearable={false} options={['1', '3', '7', '14', '30'].map((d) => ({ key: d, label: `${d} ${t.promoDaysU}` }))} value={days} onChange={setDays} />
        </div>
      )}
      footer={(close) => <button className="grow block" disabled={busy} onClick={() => apply(close)}>{t.promoApply}</button>} />
  );
}

// "Sold" and one question: did Duboard help?
function SoldSheet({ l, t, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const goods = isGoods(l.category);
  const go = async (close, via) => {
    setBusy(true);
    try { await api.setStatus(l.id, 'sold', via); hapticNotify('success'); toast(goods ? t.status.sold : t.closedStatus); close(); setTimeout(onDone, 220); }
    catch (e) { hapticNotify('error'); toast(t.errors[e.code] || t.errGeneric); setBusy(false); }
  };
  return (
    <Sheet title={goods ? t.soldAsk : t.closedAsk} onClose={onClose}
      body={(close) => (
        <div className="act-list">
          <div className="hint">{t.soldNote}</div>
          <button disabled={busy} onClick={() => go(close, 'duboard')}>{t.soldYes}</button>
          <button className="ghost" disabled={busy} onClick={() => go(close, 'other')}>{goods ? t.soldNo : t.closedNo}</button>
          <button className="link" disabled={busy} onClick={close}>{t.soldCancel}</button>
        </div>
      )} />
  );
}

const SAFE_KEY = 'duboard_safe_seen';
const safeSeen = () => { try { return localStorage.getItem(SAFE_KEY) === '1'; } catch { return false; } };
const markSafeSeen = () => { try { localStorage.setItem(SAFE_KEY, '1'); } catch { /* ignore */ } };

// Shown once, before the first message to a seller.
function SafetySheet({ t, onClose, onGo }) {
  return (
    <Sheet title={<><ShieldIcon size={19} /> {t.safeTitle}</>} onClose={onClose}
      body={() => (
        <ul className="safe-list">
          <li>{t.safe1}</li><li>{t.safe2}</li><li>{t.safe3}</li><li>{t.safe4}</li>
        </ul>
      )}
      footer={(close) => <button className="grow block" onClick={() => { markSafeSeen(); close(); setTimeout(onGo, 220); }}>{t.safeOk}</button>} />
  );
}

function ReportSheet({ l, t, onClose }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (close) => {
    setBusy(true);
    try { await api.report(l.id, reason); hapticNotify('success'); toast(t.reported); close(); }
    catch (e) { toast(t.errors[e.code] || t.errGeneric); setBusy(false); }
  };
  return (
    <Sheet title={<><FlagIcon size={19} /> {t.reportTitle}</>} onClose={onClose}
      body={() => (
        <div>
          <div className="hint" style={{ marginBottom: 8 }}>{t.reportPick}</div>
          <Pills clearable={false} options={Object.keys(t.reasons).map((k) => ({ key: k, label: t.reasons[k] }))} value={reason} onChange={setReason} />
        </div>
      )}
      footer={(close) => <button className="grow block" disabled={busy || !reason} onClick={() => send(close)}>{t.reportSend}</button>} />
  );
}

function ShareSheet({ l, t, me, shareUrl, onLink, onClose }) {
  const [blob, setBlob] = useState(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState(false);
  const cat = me.taxonomy.find((c) => c.key === l.category);
  useEffect(() => {
    let url = '';
    let dead = false;
    const lt = { ...dict[l.lang], lang: l.lang };
    makeShareCard({
      photoUrl: l.photos?.[0] || '',
      priceLabel: priceText(lt, l),
      title: l.title,
      place: placeOf(l, me.locations, lt),
      brand: l.lang === 'ru' ? 'Объявления Дубая' : 'Dubai classifieds',
      cta: lt.cardOpen,
      emoji: cat?.icon,
    }).then((b) => { if (dead) return; url = URL.createObjectURL(b); setBlob(b); setPreview(url); })
      .catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; if (url) URL.revokeObjectURL(url); };
  }, [l.id]);

  const send = async (close) => {
    setBusy('send');
    try {
      const { preparedId } = await api.shareCard(l.id, blob, true);
      if (preparedId && typeof tg?.shareMessage === 'function') {
        tg.shareMessage(preparedId, (ok) => { if (ok) { hapticNotify('success'); close(); } setBusy(''); });
        return;
      }
      // older Telegram: fall back to sharing the link
      close(); setTimeout(onLink, 220);
    } catch { hapticNotify('error'); toast(t.cardFail); setBusy(''); }
  };
  const story = async (close) => {
    const canStory = typeof tg?.shareToStory === 'function' && (!tg.isVersionAtLeast || tg.isVersionAtLeast('7.8'));
    if (!canStory) return toast(t.cardNoStory);
    setBusy('story');
    try {
      const { url } = await api.shareCard(l.id, blob, false);
      tg.shareToStory(url, { text: l.title, widget_link: { url: shareUrl, name: t.cardOpen } });
      hapticNotify('success'); close();
    } catch { hapticNotify('error'); toast(t.cardFail); }
    setBusy('');
  };
  return (
    <Sheet title={`↗ ${t.share}`} onClose={onClose}
      body={() => (
        <div className="share-prev">
          <div className="hint">{failed ? t.cardFail : t.shareCardIntro}</div>
          {preview ? <img src={preview} alt="" /> : !failed && <div className="center" style={{ padding: 40 }}>{t.cardMaking}</div>}
        </div>
      )}
      footer={(close) => (
        <div className="row">
          <button className="grow" disabled={!blob || !!busy} onClick={() => send(close)}>{t.shareSend}</button>
          <button className="ghost grow" disabled={!blob || !!busy} onClick={() => story(close)}>{t.shareStory}</button>
        </div>
      )} />
  );
}

// Day / week / month prices and the terms of a rental car.
function RentalBox({ l, t, tax }) {
  const a = l.attrs || {};
  const fields = tax.find((c) => c.key === RENTAL)?.fields || [];
  const cells = [[l.price, t.perDayL], [a.price_week, t.perWeekL], [a.price_month, t.perMonthL]].filter(([v]) => v > 0);
  return (
    <>
      <div className="rent-p">{cells.map(([v, n]) => <div key={n}><span>{n}</span><b>{fmt(v)}</b><i>AED</i></div>)}</div>
      <Facts l={l} t={t} fields={fields.filter((f) => !['model', 'price_week', 'price_month'].includes(f.key))} />
      <div className="rent-memo">
        <b>{t.rentMemoTitle}</b>
        <ul>{t.rentMemo.map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
    </>
  );
}
function Facts({ l, t, fields }) {
  const rows = fields.filter((f) => !f.hidden || l.category === RENTAL).map((f) => [f, fieldText(f, l.attrs?.[f.key], t, false)]).filter((x) => x[1]);
  if (!rows.length) return null;
  return <dl className="facts">{rows.map(([f, v]) => <div key={f.key}><dt>{L(f, t)}</dt><dd>{v}</dd></div>)}</dl>;
}

function Detail({ id, t, me, onBack, onSeller, onEdit, onOpen, onSale, autoBoost, onAutoBoost }) {
  const [l, setL] = useState(null);
  const [sim, setSim] = useState([]);
  const [viewer, setViewer] = useState(null);
  const [promoOpen, setPromoOpen] = useState(false);
  const [boostOpen, setBoostOpen] = useState(false);
  const [pop, setPop] = useState(false);
  const [safeOpen, setSafeOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [soldOpen, setSoldOpen] = useState(false);
  const [tr, setTr] = useState(null);        // machine translation of title and description
  const [trShow, setTrShow] = useState(false);
  const [trBusy, setTrBusy] = useState(false);
  const [loadErr, setLoadErr] = useState(false);
  const [reloadL, setReloadL] = useState(0);
  useEffect(() => {
    setL(null); setSim([]); setTr(null); setTrShow(false); setLoadErr(false);
    api.listing(id).then(setL).catch((e) => { if (e?.status === 404 || e?.status === 403) onBack(); else setLoadErr(true); });
  }, [id, reloadL]);
  useEffect(() => { if (autoBoost && l?.mine) { if (l.status === 'approved' && l.category !== RENTAL) setBoostOpen(true); onAutoBoost(); } }, [autoBoost, l]);
  useEffect(() => { api.similar(id).then(setSim).catch(() => {}); }, [id]);
  useEffect(() => {
    if (!tg) return;
    tg.BackButton.show();
    tg.BackButton.onClick(onBack);
    return () => { tg.BackButton.offClick(onBack); tg.BackButton.hide(); };
  }, [onBack]);
  if (loadErr) return <div className="detail"><ErrorBox t={t} onRetry={() => setReloadL((n) => n + 1)} /></div>;
  if (!l) return <DetailSkeleton />;

  const cat = me.taxonomy.find((c) => c.key === l.category);
  const shareUrl = me.botUsername && me.shortName
    ? `https://t.me/${me.botUsername}/${me.shortName}?startapp=listing_${l.id}`
    : `https://t.me/${me.botUsername}?start=listing_${l.id}`;
  const open = (url) => (tg ? tg.openTelegramLink(url) : window.open(url));
  const rental = l.category === RENTAL;
  const goods = isGoods(l.category);
  const share = () => open(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(l.title)}`);
  // Pre-filled message in the listing's language (rental companies: in the language of the app): greeting + title + price + link.
  const greeting = () => {
    const lang = rental ? t.lang : l.lang;
    const lt = { ...dict[lang], lang };
    return `${rental ? lt.hiRent : lt.hiWrite}\n${l.title} — ${priceText(lt, l)}\n${shareUrl}`;
  };
  const whatsApp = () => { api.contact(l.id).catch(() => {}); haptic('light'); openWhatsApp(l.partner.whatsapp, greeting()); };
  const doWrite = () => {
    const text = greeting();
    try { navigator.clipboard?.writeText(text); } catch { /* ignore */ }
    api.contact(l.id).catch(() => {});
    open(`https://t.me/${l.ownerUsername}?text=${encodeURIComponent(text)}`);
  };
  const write = () => { if (safeSeen()) doWrite(); else setSafeOpen(true); };
  const canTranslate = l.lang !== t.lang && (l.title || l.description);
  const translate = async () => {
    if (tr) { setTrShow(!trShow); return; }
    setTrBusy(true);
    try { setTr(await api.translate(l.id, t.lang)); setTrShow(true); }
    catch (e) { toast(t.errors[e.code] || t.errGeneric); }
    setTrBusy(false);
  };
  const fav = async () => {
    let r;
    try { r = await api.toggleFav(l.id); } catch { return toast(t.errGeneric); }
    setFav(l.id, r.favorite);
    setL({ ...l, favorite: r.favorite });
    setPop(true); setTimeout(() => setPop(false), 400);
    haptic('light');
    toast(r.favorite ? t.favAdded : t.favRemoved);
  };
  const reserve = async () => {
    try { await api.setStatus(l.id, l.reserved_at ? 'unreserve' : 'reserve'); hapticNotify('success'); toast(l.reserved_at ? t.unreserved : t.reservedDone); setL({ ...l, reserved_at: l.reserved_at ? null : new Date().toISOString() }); }
    catch (e) { hapticNotify('error'); toast(t.errors[e.code] || t.errGeneric); }
  };
  const setStatus = async (s) => {
    if (!(await confirmDialog(t.archiveConfirm))) return;
    try { await api.setStatus(l.id, s); hapticNotify('success'); onBack(); }
    catch (e) { toast(t.errors[e.code] || t.errGeneric); }
  };
  const republish = async () => {
    try { await api.setStatus(l.id, 'republish'); hapticNotify('success'); toast(t.republished); onBack(); }
    catch (e) { hapticNotify('error'); toast(e.code === 'no_username' ? t.needUsername : t.errors[e.code] || t.errGeneric); }
  };
  const del = async () => {
    if (!(await confirmDialog(t.delListingConfirm))) return;
    try { await api.remove(l.id); hapticNotify('warning'); toast(t.delListingDone); onBack(); }
    catch (e) { toast(t.errors[e.code] || t.errGeneric); }
  };
  const adminRemove = async () => {
    if (!(await confirmDialog(`${t.adminRemove}?`))) return;
    try { await api.moderate(l.id, 'reject', ''); hapticNotify('warning'); onBack(); }
    catch (e) { toast(t.errors[e.code] || t.errGeneric); }
  };

  return (
    <div className="detail" style={{ paddingBottom: l.mine && l.status !== 'approved' ? 130 : 90 }}>
      {l.photos?.length > 0
        ? <Gallery photos={l.photos} onOpen={setViewer} />
        : <div className="nophoto"><CatIcon k={l.category} size={72} fallback={cat?.icon} /></div>}
      <div className="dsheet">
      {!rental && <div className="d-price">{priceText(t, l)}</div>}
      <div className="d-title">{trShow && tr ? tr.title : l.title}</div>
      <div className="badges">
        <span className="badge"><CatIcon k={l.category} size={15} fallback={cat?.icon} className="inl" /> {L(cat, t)}</span>
        {!rental && placeOf(l, me.locations, t) && <span className="badge key"><PinIcon size={13} /> {placeOf(l, me.locations, t)}</span>}
        {(cat?.fieldsAll ? [L(subOf(cat, l.subcategory), t)].filter(Boolean) : tagsOf(l, me.taxonomy, t)).map((x) => <span key={x} className="badge">{x}</span>)}
        {l.status !== 'approved' && <span className={`badge ${l.status}`}>{statusText(t, l)}</span>}
      </div>
      {l.reserved_at && l.status === 'approved' && <div className="rsv-line"><LockIcon size={16} /> <span>{l.mine ? t.reservedMine : t.reservedHint}</span>{l.mine && <button className="ghost small" onClick={reserve}>{t.unreserve}</button>}</div>}
      {rental && <RentalBox l={l} t={t} tax={me.taxonomy} />}
      {!rental && cat?.fieldsAll && <Facts l={l} t={t} fields={cat.fields} />}
      {l.reject_reason && l.status === 'rejected' && <div className="err">{l.reject_reason}</div>}
      <div className="hint">{t.posted} {timeAgo(l.approved_at || l.created_at, t.lang)} · {l.views} {t.views}</div>
      {canTranslate && (
        <button className="link tr-btn" disabled={trBusy} onClick={translate}>
          <GlobeIcon size={14} /> {trBusy ? t.translating : trShow ? t.showOriginal : t.translate}{trShow && !trBusy ? ` · ${t.translatedAuto}` : ''}
        </button>
      )}
      {(trShow && tr ? tr.description : l.description) && <div className="desc">{trShow && tr ? tr.description : l.description}</div>}
      {l.mine && l.stats && (
        <div className="stats-box">
          <div className="hint">{t.statsTitle}</div>
          <div className="stats-row">
            <div><b>{l.stats.views}</b><span>{t.statViews}</span></div>
            <div><b>{l.stats.favs}</b><span>{t.statFavs}</span></div>
            <div><b>{l.stats.contacts}</b><span>{t.statContacts}</span></div>
          </div>
          {l.status === 'approved' && !rental && l.stats.views < 30 && <div className="hint" style={{ marginTop: 8 }}>{t.statsHint}</div>}
        </div>
      )}
      {l.phone && <PhoneRow phone={l.phone} t={t} onCopy={() => { if (!l.mine) api.contact(l.id).catch(() => {}); }} />}
      {l.sale && (
        <button className="house plain" onClick={() => { haptic('light'); onSale(l.sale.id); }}>
          <span className="house-m"><BoxIcon size={20} /></span>
          <span className="house-t"><b>{t.salePageTitle}</b><span>{t.saleMore(l.sale.more)}</span></span>
          <span className="chev">›</span>
        </button>
      )}
      {!l.mine && l.partner && (
        <div className="seller tap" onClick={() => { haptic('light'); onSeller(l.owner_id); }}>
          {l.partner.logo ? <img className="avatar" src={l.partner.logo} alt="" /> : <div className="avatar">{l.partner.name[0]}</div>}
          <div className="grow">
            <b>{l.partner.name}</b>
            <div className="hint">{t.partnerBadge}{l.partner.hours ? ` · ${l.partner.hours}` : ''}</div>
          </div>
          <span className="chev">›</span>
        </div>
      )}
      {!l.mine && !l.partner && l.ownerUsername && (
        <div className="seller tap" onClick={() => { haptic('light'); onSeller(l.owner_id); }}>
          <div className="avatar">{l.ownerUsername[0]}</div>
          <div className="grow">
            <div className="hint">{t.seller}</div>
            <b>@{l.ownerUsername}</b>
            {l.ownerBadges?.length > 0 && <div className="mini-badges"><Badges list={l.ownerBadges} t={t} /></div>}
          </div>
          <span className="chev">›</span>
        </div>
      )}
      {!l.mine && l.status === 'approved' && !l.ownerUsername && !l.phone && <div className="nocontact">{t.noContact}</div>}
      {!l.mine && <div className="safe-line"><ShieldIcon size={14} /> {t.safeLine}</div>}
      {!l.mine && <button className="link" onClick={() => setReportOpen(true)}><FlagIcon size={14} /> {t.report}</button>}
      {me.isStaff && !l.mine && l.status === 'approved' && (
        <div className="row">
          {me.isAdmin && !rental && <button className="small" onClick={() => setPromoOpen(true)}>★ {t.promo}</button>}
          <button className="danger small" onClick={adminRemove}>{t.adminRemove}</button>
        </div>
      )}
      {sim.length > 0 && (
        <div className="sim">
          <div className="sim-h">{t.similar}</div>
          <div className="sim-row">
            {sim.map((x) => (
              <div key={x.id} className="sim-c" onClick={() => { haptic('light'); onOpen(x.id); }}>
                <div className="sim-i">
                  {x.photos?.[0]
                    ? <img src={thumbUrl(x.photos[0])} onError={onThumbErr(x.photos[0])} alt="" loading="lazy" />
                    : <CatIcon k={x.category} size={34} fallback={me.taxonomy.find((c) => c.key === x.category)?.icon} />}
                </div>
                <div className="sim-p">{priceText(t, x)}</div>
                <div className="sim-t">{x.title}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      </div>
      <div className={`bar ${l.mine ? 'wrap' : ''}`}>
        {l.mine ? (
          <>
            {l.status === 'approved' && !rental && <button className="grow" onClick={() => setBoostOpen(true)}><StarIcon size={17} /> {t.boost}</button>}
            {l.status === 'approved' && !rental && <button className="ghost" onClick={() => setSoldOpen(true)}>{goods ? t.markSold : t.markClosed}</button>}
            {l.status === 'approved' && rental && <button className="grow" onClick={() => onEdit(l)}>{t.editListing}</button>}
            {l.status === 'approved' && <button className="ghost sq" onClick={() => setMoreOpen(true)} aria-label={t.moreActions}><MoreIcon size={22} /></button>}
            {['pending', 'rejected'].includes(l.status) && <button className="ghost" onClick={() => onEdit(l)}>{t.editListing}</button>}
            {['sold', 'archived'].includes(l.status) && <button className="grow" onClick={republish}><RefreshIcon size={16} /> {t.republish}</button>}
            {l.status !== 'approved' && <button className="ghost danger-t" onClick={del}>{t.delListing}</button>}
            {['pending', 'rejected'].includes(l.status) && <button className="ghost grow" onClick={onBack}>OK</button>}
          </>
        ) : (
          <>
            <button className={`ghost sq ${pop ? 'pop' : ''} ${l.favorite ? 'faved' : ''}`} onClick={fav} aria-label={t.favs}><StarIcon size={20} filled={!!l.favorite} /></button>
            {l.status === 'approved' && <button className="ghost sq" onClick={() => setShareOpen(true)} aria-label={t.share}><ShareIcon size={20} /></button>}
            {l.partner?.whatsapp && l.status === 'approved' && <button className="grow" onClick={whatsApp}>WhatsApp</button>}
            {l.ownerUsername && l.status === 'approved' && <button className={l.partner?.whatsapp ? 'ghost tgb' : 'grow'} onClick={rental ? doWrite : write} aria-label="Telegram"><ChatIcon size={18} /> <span>{l.partner?.whatsapp ? 'Telegram' : t.write}</span></button>}
          </>
        )}
      </div>
      {boostOpen && <BoostSheet l={l} t={t} me={me} onClose={() => setBoostOpen(false)} onPaid={() => {}} />}
      {safeOpen && <SafetySheet t={t} onClose={() => setSafeOpen(false)} onGo={doWrite} />}
      {reportOpen && <ReportSheet l={l} t={t} onClose={() => setReportOpen(false)} />}
      {moreOpen && (
        <Sheet title={t.moreActions} onClose={() => setMoreOpen(false)}
          body={(close) => (
            <div className="act-list">
              {goods && <button className="ghost" onClick={() => { close(); reserve(); }}><LockIcon size={18} /> {l.reserved_at ? t.unreserve : t.reserve}</button>}
              <button className="ghost" onClick={() => { close(); setTimeout(() => setShareOpen(true), 220); }}><ShareIcon size={18} /> {t.share}</button>
              {!rental && <button className="ghost" onClick={() => { close(); setTimeout(() => onEdit(l), 220); }}>{t.editListing}</button>}
              <button className="ghost" onClick={() => { close(); setTimeout(() => setStatus('archived'), 220); }}>{t.archive}</button>
            </div>
          )} />
      )}
      {shareOpen && <ShareSheet l={l} t={t} me={me} shareUrl={shareUrl} onLink={share} onClose={() => setShareOpen(false)} />}
      {soldOpen && <SoldSheet l={l} t={t} onClose={() => setSoldOpen(false)} onDone={onBack} />}
      {promoOpen && <PromoSheet l={l} t={t} onClose={() => setPromoOpen(false)} />}
      {viewer !== null && <Viewer photos={l.photos} start={viewer} onClose={() => setViewer(null)} />}
    </div>
  );
}

/* ---------------- New listing ---------------- */

// Asks Telegram for the user's own number (native confirmation). Resolves to "+971..." or null.
const canAskPhone = () => typeof tg?.requestContact === 'function' && !!tg.isVersionAtLeast?.('6.9');
const askPhone = () => new Promise((resolve) => {
  try {
    tg.requestContact((ok, r) => {
      const n = ok && (r?.responseUnsafe?.contact?.phone_number || r?.contact?.phone_number);
      resolve(n ? `+${String(n).replace(/\D/g, '')}` : null);
    });
  } catch { resolve(null); }
});

function PhotoPicker({ t, photos, setPhotos, setErr }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  const onPick = async (e) => {
    const picked = [...e.target.files].slice(0, MAX_PHOTOS - photos.length);
    e.target.value = '';
    if (!picked.length) return;
    setBusy(true);
    setErr('');
    const added = [];
    for (const file of picked) {
      try {
        const small = await compressImage(file);
        added.push({ file: small, url: URL.createObjectURL(small) });
      } catch {
        setErr(t.errors.bad_image);
      }
    }
    setPhotos((p) => [...p, ...added].slice(0, MAX_PHOTOS));
    setBusy(false);
  };
  const remove = (i) => { setSel(null); setPhotos((p) => { URL.revokeObjectURL(p[i].url); return p.filter((_, j) => j !== i); }); };
  const [sel, setSel] = useState(null); // url of the photo being moved
  const at = photos.findIndex((p) => p.url === sel);
  const moveTo = (to) => { haptic('light'); setPhotos((p) => { const a = [...p]; const [x] = a.splice(at, 1); a.splice(to, 0, x); return a; }); };

  return (
    <>
      <label className="counter-row"><span>{t.photos}</span><span>{t.photosCount(photos.length, MAX_PHOTOS)}</span></label>
      <div className="thumbs">
        {photos.map((p, i) => (
          <div key={p.url} className={`thumb ${sel === p.url ? 'sel' : ''}`} style={{ backgroundImage: `url(${p.url})` }} onClick={() => { if (photos.length > 1) { haptic('light'); setSel(sel === p.url ? null : p.url); } }}>
            {i === 0 && <span className="cover">{t.photoCover}</span>}
            <button className="x" onClick={(e) => { e.stopPropagation(); remove(i); }} aria-label={t.photoRemove}>×</button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS && (
          <div className="thumb add" onClick={() => !busy && input.current.click()}>{busy ? '…' : '+'}</div>
        )}
      </div>
      {at >= 0 && (
        <div className="ph-move">
          <button type="button" className="ghost small" disabled={at === 0} onClick={() => moveTo(at - 1)} aria-label={t.photoLeft}>←</button>
          <button type="button" className="ghost small grow" disabled={at === 0} onClick={() => moveTo(0)}>{t.photoMakeCover}</button>
          <button type="button" className="ghost small" disabled={at === photos.length - 1} onClick={() => moveTo(at + 1)} aria-label={t.photoRight}>→</button>
        </div>
      )}
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={onPick} />
      <div className="hint" style={{ marginTop: 6 }}>{busy ? t.processing : photos.length > 1 ? t.photoOrderTip : t.photoTip}</div>
    </>
  );
}

const useBack = (fn) => useEffect(() => {
  if (!tg || !fn) return undefined;
  tg.BackButton.show();
  tg.BackButton.onClick(fn);
  return () => { tg.BackButton.offClick(fn); tg.BackButton.hide(); };
}, [fn]);

function PlaceSelect({ t, locs, v, onChange }) {
  return (
    <div className="row" style={{ marginTop: 0 }}>
      <select value={v.emirate} onChange={(e) => onChange({ emirate: e.target.value, area: '' })}>
        <option value="">{t.chooseEmirate}</option>
        {locs.map((e) => <option key={e.key} value={e.key}>{L(e, t)}</option>)}
      </select>
      <select value={v.area} disabled={!v.emirate} onChange={(e) => onChange({ emirate: v.emirate, area: e.target.value })}>
        <option value="">{t.chooseArea}</option>
        {(locs.find((e) => e.key === v.emirate)?.areas || []).map((a) => <option key={a.key} value={a.key}>{L(a, t)}</option>)}
      </select>
    </div>
  );
}

function MoneyInput({ value, onChange, unit = 'AED', placeholder }) {
  return <div className="suffix"><input inputMode="decimal" value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} /><span>{unit}</span></div>;
}

// Inputs for the extra fields of a category (server/src/taxonomy.js describes them).
function FieldInputs({ fields, attrs, setAttr, t }) {
  return fields.filter((f) => !f.hidden && fieldOn(f, attrs)).map((f) => (
    <div key={f.key} id={`f-${f.key}`}>
      <label>{L(f, t)}{!f.req && <span className="opt"> ({t.optionalWord})</span>}</label>
      {f.type === 'select' && <Pills options={f.options.map((o) => ({ key: o.key, label: L(o, t) }))} value={attrs[f.key] || ''} onChange={(v) => setAttr(f.key, v)} />}
      {f.type === 'multi' && (
        <div className="pills">
          {f.options.map((o) => {
            const cur = attrs[f.key] || [];
            const on = cur.includes(o.key);
            return <button key={o.key} type="button" className={`pl ${on ? 'on' : ''}`} onClick={() => { haptic('light'); setAttr(f.key, on ? cur.filter((k) => k !== o.key) : [...cur, o.key]); }}>{L(o, t)}</button>;
          })}
        </div>
      )}
      {f.type === 'text' && <input placeholder={placeholderOf(f, t)} maxLength={f.max} value={attrs[f.key] || ''} onChange={(e) => setAttr(f.key, e.target.value)} />}
      {f.type === 'number' && <MoneyInput value={attrs[f.key]} unit={unitOf(f, t)} onChange={(v) => setAttr(f.key, v)} />}
      {f.hint && <div className="hint" style={{ marginTop: 4 }}>{L(f.hint, t)}</div>}
    </div>
  ));
}

// edit = change a listing; sale = add a thing to a moving-out sale (place and phone come from the sale).
function NewListing({ t, me, lang, onMy, edit = null, sale = null, onDone, onPartner }) {
  const locs = me.locations;
  const partner = me.rental?.partner?.active ? me.rental.partner : null;
  const tax = me.taxonomy.filter((c) => (edit?.category === RENTAL ? c.key === RENTAL : c.partner ? partner && !sale && !edit : !sale || isGoods(c.key)));
  const prefLoc = () => { const p = loadPostLoc(); return locOk(locs, p.emirate, p.area) ? p : { emirate: p.emirate && locs.some((e) => e.key === p.emirate) ? p.emirate : '', area: '' }; };
  const blank = () => ({ title: '', description: '', price: '', category: '', subcategory: '', phone: '', condition: '', brand: '', year: '', mileage: '', attrs: {}, ...prefLoc() });
  const useDraft = !edit && !sale;
  const [f, setF] = useState(() => {
    if (edit) {
      return { ...blank(), title: edit.title, description: edit.description || '', price: edit.price ?? '', phone: edit.phone || '', category: edit.category,
        subcategory: edit.subcategory || '', condition: edit.condition || '', brand: edit.brand || '', year: edit.year ?? '',
        mileage: edit.mileage ?? '', attrs: edit.attrs || {}, emirate: edit.emirate || '', area: edit.area || '' };
    }
    const d = useDraft && loadDraft();
    if (!d) return blank();
    const m = { ...blank(), ...d };
    if (!tax.some((c) => c.key === m.category)) Object.assign(m, { category: '', subcategory: '', attrs: {} });
    if (!m.attrs || typeof m.attrs !== 'object') m.attrs = {};
    if (!locOk(locs, m.emirate, m.area)) Object.assign(m, prefLoc());
    return m;
  });
  const [restored] = useState(() => useDraft && !!loadDraft());
  const [showRestored, setShowRestored] = useState(restored);
  const [photos, setPhotos] = useState(() => (edit ? (edit.photos || []).map((u) => ({ url: u, existing: true })) : []));
  const [byHand, setByHand] = useState(() => !!f.category); // the category was chosen by the person, not guessed
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [errCode, setErrCode] = useState('');
  const [ok, setOk] = useState(false);
  const [noPm, setNoPm] = useState(false); // the seller did not let the bot write
  const cat = tax.find((c) => c.key === f.category);
  const rental = f.category === RENTAL;
  const job = f.category === 'jobs';
  const fields = cat && hasFields(cat, f.subcategory) ? cat.fields : [];
  const veh = isVeh(cat, f.subcategory);
  const brands = brandsOf(cat, f.subcategory);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pickCat = (key, subKey) => {
    const c = tax.find((x) => x.key === key);
    setF((p) => ({ ...p, category: key, subcategory: subKey || c?.subs[0]?.key || '', condition: '', brand: '', year: '', mileage: '', attrs: {} }));
  };
  const setTitle = (e) => {
    const title = e.target.value;
    setF((p) => ({ ...p, title }));
    if (byHand) return;
    const g = guessCategory(title);
    if (g && tax.some((c) => c.key === g.category) && (g.category !== f.category || g.subcategory !== f.subcategory)) pickCat(g.category, g.subcategory);
    else if (!g && f.category) pickCat('', '');
  };
  const setSub = (e) => {
    const k = e.target.value;
    setByHand(true);
    setF({ ...f, subcategory: k, brand: '', ...(hasFields(cat, k) ? {} : { year: '', mileage: '', attrs: {} }) });
  };
  const setAttr = (k, v) => setF((p) => { const attrs = { ...p.attrs, [k]: v }; for (const fl of cat?.fields || []) if (fl.when && attrs[fl.key] && !fieldOn(fl, attrs)) delete attrs[fl.key]; return { ...p, attrs }; });

  useEffect(() => {
    if (!useDraft) return undefined;
    const h = setTimeout(() => { if (f.title || f.description) saveDraft(byHand ? f : { ...f, category: '' }); }, 500);
    return () => clearTimeout(h);
  }, [f]);

  const reset = () => { if (useDraft) clearDraft(); setF(blank()); setPhotos([]); setOk(false); setErr(''); setErrCode(''); setShowRestored(false); setByHand(false); window.scrollTo(0, 0); };
  const fail = (msg, code = '') => { hapticNotify('error'); setErr(msg); setErrCode(code); };

  const submit = async () => {
    setErr(''); setErrCode('');
    if (!rental && f.title.trim().length < 3) return fail(t.errTitle);
    if (!f.category) return fail(t.errCategory);
    if (!rental && !sale && !locOk(locs, f.emirate, f.area)) return fail(t.errLocation);
    const miss = fields.find((x) => x.req && fieldOn(x, f.attrs) && (f.attrs[x.key] === undefined || f.attrs[x.key] === ''));
    if (miss) { document.getElementById(`f-${miss.key}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return fail(t.errField(L(miss, t))); }
    if (rental && (!f.brand || !f.year || !(Number(f.price) > 0))) return fail(t.errField(!f.brand ? t.brand : !f.year ? t.year : t.perDayL));
    if (rental && !photos.length) return fail(t.errCarPhoto);
    setBusy(true);
    try {
      let uploaded = [];
      const fresh = photos.filter((p) => !p.existing);
      if (fresh.length) {
        const files = fresh.map((p) => p.file);
        let thumbs = [];
        try { thumbs = await Promise.all(files.map(makeThumb)); } catch { thumbs = []; } // thumbs are optional
        uploaded = (await api.uploadPhotos(files, thumbs)).urls;
      }
      let k = 0;
      const urls = photos.map((p) => (p.existing ? p.url : uploaded[k++]));
      const body = { ...f, lang, photos: urls }; // lang is only a hint for titles like "iPhone 13"
      if (edit) {
        const r = await api.update(edit.id, body);
        hapticNotify('success');
        toast(r.status === 'pending' ? t.savedReview : t.savedLive);
        onDone();
        return;
      }
      await api.create(sale ? { ...body, sale_id: sale.id } : body);
      if (useDraft) { clearDraft(); if (!rental) savePostLoc({ emirate: f.emirate, area: f.area }); }
      hapticNotify('success');
      setOk(true);
      window.scrollTo(0, 0);
      askWriteAccess().then((w) => setNoPm(!w)); // so the bot can tell the seller about moderation and reminders
    } catch (e) {
      const fl = e.code === 'field' && fields.find((x) => x.key === e.field);
      fail(e.code === 'no_username' ? t.needUsername : e.code === 'field' ? t.errField(fl ? L(fl, t) : t[e.field] || e.field) : t.errors[e.code] || t.errGeneric, e.code);
    } finally { setBusy(false); }
  };

  useBack(edit || sale ? onDone : null);

  if (ok) {
    return (
      <div className="success">
        <div className="ok">✓</div>
        <h2 style={{ margin: '0 0 6px' }}>{t.submitted}</h2>
        <div className="hint">{noPm ? t.submittedNoPm : t.submittedHint}</div>
        {noPm && <button className="ghost small" style={{ marginTop: 12 }} onClick={() => askWriteAccess().then((w) => setNoPm(!w))}><BellIcon size={15} /> {t.allowPm}</button>}
        <div className="row" style={{ marginTop: 24 }}>
          <button className="ghost" onClick={sale ? onDone : onMy}>{sale ? t.saleToPage : t.goMy}</button>
          <button onClick={reset}>{sale ? t.saleAddMore : t.postAnother}</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {(edit || sale) && (
        <>
          <div className="row" style={{ alignItems: 'center', marginBottom: 6 }}>
            <button className="ghost small" style={{ flex: 'none' }} onClick={onDone} aria-label={t.back}>←</button>
            <b style={{ flex: 1 }}>{sale ? t.saleAddTitle : t.editTitle}</b>
          </div>
          {edit && <div className="banner"><span><HelpIcon size={15} /> {rental ? t.editRentHint : t.editReviewHint}</span></div>}
          {sale && <div className="hint">{t.saleAddHint(placeOf(sale, locs, t))}</div>}
        </>
      )}
      {showRestored && (
        <div className="banner">
          <span><PencilIcon size={15} /> {t.draftRestored}</span>
          <button onClick={reset}>{t.clearDraft}</button>
        </div>
      )}
      <PhotoPicker t={t} photos={photos} setPhotos={setPhotos} setErr={setErr} />

      {!rental && (
        <>
          <label>{t.title}</label>
          <input value={f.title} maxLength={100} placeholder={job ? t.titlePhJob : f.category === 'services' ? t.titlePhService : t.titlePh} onChange={setTitle} />
        </>
      )}

      {!(edit && rental) && (
        <>
          <label>{t.category}</label>
          <select className={f.category ? '' : 'unset'} value={f.category} onChange={(e) => { setByHand(!!e.target.value); pickCat(e.target.value); }}>
            <option value="">{t.chooseCategory}</option>
            {tax.map((c) => <option key={c.key} value={c.key}>{L(c, t)}</option>)}
          </select>
          {!byHand && f.category && <div className="guess"><CheckIcon size={14} /> {t.guessed}</div>}
        </>
      )}
      {cat?.subs.length > 0 && (
        <>
          <label>{t.subcategory}</label>
          <select value={f.subcategory} onChange={setSub}>
            {cat.subs.map((s) => <option key={s.key} value={s.key}>{L(s, t)}</option>)}
          </select>
        </>
      )}
      {rental && partner && <div className="hintbox">{partner.whatsapp || partner.phone ? t.rentFormHint(partner.name) : t.rentFormNoContact}</div>}
      {cat?.condition && (
        <>
          <label>{t.condition} <span className="opt">({t.optionalWord})</span></label>
          <div className="seg" style={{ display: 'flex' }}>
            {['new', 'used'].map((c) => (
              <button key={c} type="button" style={{ flex: 1 }} className={f.condition === c ? 'on' : ''} onClick={() => setF({ ...f, condition: f.condition === c ? '' : c })}>{t.cond[c]}</button>
            ))}
          </div>
        </>
      )}
      {brands && (
        <>
          <label>{t.brand}</label>
          <select value={f.brand} onChange={set('brand')}>
            <option value="">{t.choose}</option>
            {brands.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </>
      )}
      {rental && <FieldInputs fields={fields.filter((x) => x.key === 'model')} attrs={f.attrs} setAttr={setAttr} t={t} />}
      {(cat?.year && (veh || cat.fieldsAll)) && (
        <div className="row" style={{ marginTop: 0 }}>
          <div><label>{t.year}</label><input inputMode="numeric" placeholder={rental ? '2025' : '2018'} value={f.year} onChange={set('year')} /></div>
          {cat.mileage && <div><label>{t.mileage}</label><input inputMode="numeric" value={f.mileage} onChange={set('mileage')} /></div>}
        </div>
      )}

      {rental ? (
        <>
          <div className="row three">
            {[['price', t.perDayL], ['price_week', t.perWeekL], ['price_month', t.perMonthL]].map(([k, n]) => (
              <div key={k}><label>{n}</label><MoneyInput value={k === 'price' ? f.price : f.attrs[k]} onChange={(v) => (k === 'price' ? setF({ ...f, price: v }) : setAttr(k, v))} /></div>
            ))}
          </div>
          <div className="hint" style={{ marginTop: 4 }}>{t.rentPriceHint}</div>
        </>
      ) : job ? (
        <>
          <FieldInputs fields={fields.filter((x) => x.key === 'kind')} attrs={f.attrs} setAttr={setAttr} t={t} />
          <div className="row" style={{ marginTop: 0 }}>
            <div><label>{t.salaryFrom}</label><MoneyInput value={f.price} onChange={(v) => setF({ ...f, price: v })} /></div>
            <div><label>{t.salaryTo}</label><MoneyInput value={f.attrs.salary_to} onChange={(v) => setAttr('salary_to', v)} /></div>
          </div>
          <div style={{ marginTop: 8 }}><Pills options={fields.find((x) => x.key === 'per').options.map((o) => ({ key: o.key, label: L(o, t) }))} value={f.attrs.per || ''} onChange={(v) => setAttr('per', v)} /></div>
          <div className="hint" style={{ marginTop: 6 }}>{t.salaryHint}</div>
        </>
      ) : (
        <>
          <label>{t.priceShort}</label>
          <div className="suffix">
            <input inputMode="decimal" value={f.price} onChange={set('price')} />
            <span>{f.price !== '' && Number(f.price) > 0 ? `${fmt(f.price)} AED` : 'AED'}</span>
          </div>
          {f.category === 'services' && <div style={{ marginTop: 8 }}><Pills options={fields.find((x) => x.key === 'unit').options.map((o) => ({ key: o.key, label: L(o, t) }))} value={f.attrs.unit || ''} onChange={(v) => setAttr('unit', v)} /></div>}
          <div className="hint" style={{ marginTop: 4 }}>{f.category === 'services' ? t.priceHintService : t.priceHint}</div>
        </>
      )}

      <FieldInputs fields={fields.filter((x) => !(rental && x.key === 'model') && !(job && x.key === 'kind'))} attrs={f.attrs} setAttr={setAttr} t={t} />

      {!rental && !sale && (
        <>
          <label>{t.phone}</label>
          <PhoneInput t={t} value={f.phone} onChange={(v) => setF((p) => ({ ...p, phone: v }))} />
          <div className="hint" style={{ marginTop: 4 }}>{t.phoneHint}</div>

          <label>{t.where}</label>
          <PlaceSelect t={t} locs={locs} v={f} onChange={(v) => setF({ ...f, ...v })} />
          <div className="hint" style={{ marginTop: 4 }}>{t.locHint}</div>
        </>
      )}

      <label className="counter-row"><span>{t.description}</span><span>{f.description.length}/2000</span></label>
      <textarea value={f.description} maxLength={2000} onChange={set('description')} />

      {err && <div className="err">{err}</div>}
      {errCode === 'rentcar' && onPartner && <button type="button" className="ghost small" style={{ marginTop: 8 }} onClick={onPartner}>{t.partnerAskTitle}</button>}
      <button className="block" style={{ marginTop: 20 }} disabled={busy} onClick={submit}>{busy ? t.loading : edit ? t.saveChanges : t.submit}</button>
    </div>
  );
}

function PhoneInput({ t, value, onChange }) {
  return (
    <>
      <input type="tel" inputMode="tel" autoComplete="tel" placeholder="+971 50 123 4567" maxLength={20} value={value || ''} onChange={(e) => onChange(e.target.value)} />
      {canAskPhone() && !value && (
        <button type="button" className="ghost small" style={{ marginTop: 8 }} onClick={async () => { const n = await askPhone(); if (n) { onChange(n); haptic('light'); } }}><PhoneIcon size={14} /> {t.phoneFromTg}</button>
      )}
    </>
  );
}

/* ---------------- Moving-out sale ---------------- */

function SaleRow({ sale, t, max, onClick }) {
  return (
    <button className="house plain sale-row" onClick={() => { haptic('light'); onClick(); }}>
      <span className="house-m"><BoxIcon size={22} /></span>
      <span className="house-t"><b>{t.saleMine}</b><span>{t.saleCount(sale.items, max)}</span></span>
      <span className="chev">›</span>
    </button>
  );
}
function SaleBanner({ t, me, onNew, onOpen }) {
  if (!me.saleOn) return null;
  if (me.sale) return <SaleRow sale={me.sale} t={t} max={me.saleMax} onClick={() => onOpen(me.sale.id)} />;
  return (
    <button className="house plain sale-row" onClick={() => { haptic('light'); onNew(); }}>
      <span className="house-m"><BoxIcon size={22} /></span>
      <span className="house-t"><b>{t.saleBanner}</b><span>{t.saleBannerText(me.saleMax)}</span></span>
      <span className="chev">›</span>
    </button>
  );
}

function SaleForm({ sale, t, me, onBack, onDone }) {
  const [f, setF] = useState(() => {
    const p = loadPostLoc();
    return sale ? { emirate: sale.emirate, area: sale.area, phone: sale.phone || '', note: sale.note || '' }
      : { ...(locOk(me.locations, p.emirate, p.area) ? { emirate: p.emirate, area: p.area } : { emirate: '', area: '' }), phone: '', note: '' };
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useBack(onBack);
  const save = async () => {
    setErr('');
    if (!locOk(me.locations, f.emirate, f.area)) { hapticNotify('error'); return setErr(t.errLocation); }
    setBusy(true);
    try { const r = await api.saveSale(f, sale?.id); savePostLoc({ emirate: f.emirate, area: f.area }); hapticNotify('success'); onDone(sale?.id || r.id); }
    catch (e) { hapticNotify('error'); setErr(e.code === 'no_username' ? t.needUsername : t.errors[e.code] || t.errGeneric); setBusy(false); }
  };
  return (
    <div>
      <div className="row" style={{ alignItems: 'center', marginBottom: 6 }}>
        <button className="ghost small" style={{ flex: 'none' }} onClick={onBack} aria-label={t.back}>←</button>
        <b style={{ flex: 1 }}>{t.salePageTitle}</b>
      </div>
      {!sale && <ul className="safe-list">{t.saleHow(me.saleMax).map((x) => <li key={x}>{x}</li>)}</ul>}
      <label>{t.where}</label>
      <PlaceSelect t={t} locs={me.locations} v={f} onChange={(v) => setF({ ...f, ...v })} />
      <label>{t.phone}</label>
      <PhoneInput t={t} value={f.phone} onChange={(v) => setF((p) => ({ ...p, phone: v }))} />
      <label>{t.saleNote} <span className="opt">({t.optionalWord})</span></label>
      <textarea style={{ minHeight: 80 }} maxLength={300} placeholder={t.saleNotePh} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      {err && <div className="err">{err}</div>}
      <button className="block" style={{ marginTop: 18 }} disabled={busy} onClick={save}>{busy ? t.loading : sale ? t.saveChanges : t.saleCreate}</button>
    </div>
  );
}

function Sale({ id, t, me, onBack, onOpen, onSeller, onAdd, onEdit, onEnded }) {
  const [s, setS] = useState(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [more, setMore] = useState(false);
  useEffect(() => { setFailed(false); api.sale(id).then(setS).catch((e) => { if (e.status === 404) { toast(t.saleGone); onBack(); } else setFailed(true); }); }, [id, reload]);
  useBack(onBack);
  if (failed) return <div className="detail"><ErrorBox t={t} onRetry={() => setReload((n) => n + 1)} /></div>;
  if (!s) return <Skeletons />;
  const live = s.items.filter((x) => x.status === 'approved').length;
  const used = s.items.filter((x) => x.status !== 'rejected').length;
  const wait = s.items.filter((x) => x.status === 'pending').length;
  const link = me.botUsername && me.shortName ? `https://t.me/${me.botUsername}/${me.shortName}?startapp=sale_${s.id}` : `https://t.me/${me.botUsername}?start=sale_${s.id}`;
  const share = () => {
    haptic('light');
    const text = `${t.salePageTitle}: ${t.things(live)}, ${areaName(s, me.locations, t)}`;
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    if (tg) tg.openTelegramLink(url); else window.open(url);
  };
  const end = async () => {
    if (!(await confirmDialog(t.saleEndConfirm))) return;
    try { await api.endSale(s.id); hapticNotify('success'); toast(t.saleEnded); onEnded(); } catch { hapticNotify('error'); toast(t.errGeneric); }
  };
  return (
    <div className="detail sale-page">
      <div className="sale-head">
        <span className="sale-ic"><BoxIcon size={26} /></span>
        <h2>{t.salePageTitle}</h2>
        <div className="hint">{s.name && <b>{s.name}</b>} <PinIcon size={12} /> {placeOf(s, me.locations, t)}</div>
        {s.ended && <div className="sale-day">{t.saleEnded}</div>}
      </div>
      {s.note && <div className="desc">{s.note}</div>}
      {s.mine && !s.ended && (
        <>
          <div className="hint center-t">{t.saleCount(used, s.max)}{wait ? ` · ${t.saleWait(wait)}` : ''}</div>
          <div className={`sp-actions ${live > 0 ? 'two' : ''}`}>
            <button className="grow" disabled={used >= s.max} onClick={() => { haptic('light'); onAdd(s); window.scrollTo(0, 0); }}>+ {t.saleAdd}</button>
            {live > 0 && <button className="ghost grow" onClick={share}><ShareIcon size={18} /> {t.saleShare}</button>}
            <button className="ghost sq" onClick={() => setMore(true)} aria-label={t.moreActions}><MoreIcon size={20} /></button>
          </div>
        </>
      )}
      {!s.mine && (
        <div className="sp-actions">
          {s.username && !s.ended && <button className="grow" onClick={() => { const u = `https://t.me/${s.username}?text=${encodeURIComponent(`${t.hiSale}\n${link}`)}`; if (tg) tg.openTelegramLink(u); else window.open(u); }}><ChatIcon size={18} /> {t.write}</button>}
          <button className="ghost" onClick={share}><ShareIcon size={18} /> {t.share}</button>
        </div>
      )}
      <ListView items={s.items} t={t} tax={me.taxonomy} locs={me.locations} onOpen={onOpen}
        empty={<Empty art="box" title={s.mine ? t.saleEmpty : t.noActive} hint={s.mine ? t.saleEmptyHint : null} />} />
      {!s.mine && <button className="link" onClick={() => onSeller(s.owner_id)}>{t.sellerTitle}</button>}
      {more && (
        <Sheet title={t.moreActions} onClose={() => setMore(false)}
          body={(close) => (
            <div className="act-list">
              <button className="ghost" onClick={() => { close(); setTimeout(() => onEdit(s), 220); }}><PencilIcon size={18} /> {t.saleEdit}</button>
              <button className="ghost danger-t" onClick={() => { close(); setTimeout(end, 220); }}>{t.saleEnd}</button>
            </div>
          )} />
      )}
    </div>
  );
}

/* ---------------- Car-rental companies ---------------- */

function CompanyCard({ p, t, max, onEdit }) {
  return (
    <div className="company">
      {p.logo ? <img className="avatar" src={p.logo} alt="" /> : <div className="avatar">{p.name[0]}</div>}
      <div className="grow">
        <b>{p.name}</b>
        <div className={p.active ? 'hint' : 'err'} style={{ margin: 0 }}>{p.active ? t.companyLine(p.cars, max) : t.companyOff}{p.active && !p.whatsapp && !p.phone ? ` · ${t.companyAddContact}` : ''}</div>
      </div>
      <button className="ghost small" onClick={() => { haptic('light'); onEdit(); }}>{t.editListing}</button>
    </div>
  );
}

function CompanySheet({ p, t, me, onClose, onDone }) {
  const [f, setF] = useState({ phone: p.phone || '', whatsapp: p.whatsapp || '', hours: p.hours || '', about: p.about || '', emirate: p.emirate || '', area: p.area || '' });
  const [logo, setLogo] = useState(p.logo ? { url: p.logo } : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pick = async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try { const small = await compressImage(file); setLogo({ file: small, url: URL.createObjectURL(small) }); } catch { setErr(t.errors.bad_image); }
  };
  const save = async (close) => {
    setBusy(true); setErr('');
    try {
      let url = logo ? logo.url : null;
      if (logo?.file) [url] = (await api.uploadPhotos([logo.file])).urls;
      await api.savePartner({ ...f, logo: url });
      hapticNotify('success'); toast(t.savedLive); close(); onDone();
    } catch (e) { hapticNotify('error'); setErr(t.errors[e.code] || t.errGeneric); setBusy(false); }
  };
  return (
    <Sheet title={p.name} onClose={onClose}
      body={() => (
        <>
          <label>{t.companyLogo}</label>
          <div className="thumbs">
            {logo ? <div className="thumb" style={{ backgroundImage: `url(${logo.url})` }} onClick={() => input.current.click()}><button className="x" onClick={(e) => { e.stopPropagation(); setLogo(null); }} aria-label={t.photoRemove}>×</button></div>
              : <div className="thumb add" onClick={() => input.current.click()}>+</div>}
          </div>
          <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
          <label>WhatsApp</label><input type="tel" placeholder="+971 50 123 4567" maxLength={20} value={f.whatsapp} onChange={set('whatsapp')} />
          <label>{t.phoneShort}</label><input type="tel" placeholder="+971 50 123 4567" maxLength={20} value={f.phone} onChange={set('phone')} />
          <label>{t.companyHours}</label><input maxLength={80} placeholder={t.companyHoursPh} value={f.hours} onChange={set('hours')} />
          <label>{t.where} <span className="opt">({t.optionalWord})</span></label><PlaceSelect t={t} locs={me.locations} v={f} onChange={(v) => setF({ ...f, ...v })} />
          <label>{t.companyAbout}</label><textarea style={{ minHeight: 90 }} maxLength={500} value={f.about} onChange={set('about')} />
          {err && <div className="err">{err}</div>}
        </>
      )}
      footer={(close) => <button className="block" disabled={busy} onClick={() => save(close)}>{busy ? t.loading : t.saveChanges}</button>} />
  );
}

function PartnerAsk({ t, onClose }) {
  const [f, setF] = useState({ name: '', phone: '', cars: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async (close) => {
    setErr('');
    if (f.name.trim().length < 2) { hapticNotify('error'); return setErr(t.errors.partner_name); }
    setBusy(true);
    try { await api.askPartner(f); hapticNotify('success'); toast(t.partnerSent); close(); }
    catch (e) { hapticNotify('error'); setErr(t.errors[e.code] || t.errGeneric); setBusy(false); }
  };
  return (
    <Sheet title={t.partnerAskTitle} onClose={onClose}
      body={() => (
        <>
          <div className="hint">{t.partnerAskHint}</div>
          <label>{t.companyName}</label><input maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <label>{t.phoneShort}</label><PhoneInput t={t} value={f.phone} onChange={(v) => setF((p) => ({ ...p, phone: v }))} />
          <label>{t.partnerCars}</label><input inputMode="numeric" value={f.cars} onChange={(e) => setF({ ...f, cars: e.target.value.replace(/\D/g, '') })} />
          {err && <div className="err">{err}</div>}
        </>
      )}
      footer={(close) => <button className="block" disabled={busy} onClick={() => send(close)}>{t.partnerSend}</button>} />
  );
}

function AdminPartners({ t }) {
  const [d, setD] = useState(null);
  const [failed, setFailed] = useState(false);
  const [f, setF] = useState({ name: '', who: '' });
  const [err, setErr] = useState('');
  const load = useCallback(() => api.partners().then((x) => { setD(x); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);
  if (failed) return <ErrorBox t={t} onRetry={load} />;
  if (!d) return <div className="center">…</div>;
  const add = async (body) => {
    setErr('');
    try { const r = await api.addPartner(body); hapticNotify('success'); toast(r.waiting ? t.apAddedWait : t.apAdded); setF({ name: '', who: '' }); load(); }
    catch (e) { hapticNotify('error'); setErr(t.errors[e.code] || t.errGeneric); }
  };
  const act = async (p, action, ask) => {
    if (ask && !(await confirmDialog(ask))) return;
    try { await api.partnerDo(p.id, action); hapticNotify('success'); } catch (e) { hapticNotify('error'); toast(t.errors[e.code] || t.errGeneric); }
    load();
  };
  return (
    <div className="ast">
      <h3>{t.apAdd}</h3>
      <label>{t.companyName}</label><input maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <label>{t.apWho}</label><input autoCapitalize="off" autoCorrect="off" placeholder="@username" value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })} />
      {err && <div className="err">{err}</div>}
      <button className="block" style={{ marginTop: 14 }} onClick={() => add(f)}>{t.apAddBtn}</button>
      {d.requests.length > 0 && <h3>{t.apReqs}</h3>}
      {d.requests.map((r) => (
        <div className="item" key={r.user_id}>
          <b>{r.name}</b> <span className="hint">{r.username ? `@${r.username}` : `ID ${r.user_id}`}</span>
          <div className="hint">{[r.phone, r.cars ? t.apCars(r.cars) : ''].filter(Boolean).join(' · ')}</div>
          <button className="small" style={{ marginTop: 8 }} onClick={async () => { if (await confirmDialog(t.apAddAsk(r.name))) add({ name: r.name, who: String(r.user_id) }); }}>{t.apAddBtn}</button>
        </div>
      ))}
      <h3>{t.apTitle(d.active, d.max)}</h3>
      {!d.partners.length && <div className="hint">{t.apEmpty}</div>}
      {d.partners.map((p) => (
        <div className="item" key={p.id}>
          <b>{p.name}</b> <span className="hint">{p.username ? `@${p.username}` : `ID ${p.owner_id}`}</span>
          <div className={p.active ? 'hint' : 'err'} style={{ margin: '2px 0' }}>{!p.active ? t.apOff : p.waiting ? t.apWaiting : t.apStats(p.stats || { live: 0, views: 0, contacts: 0 })}</div>
          <div className="row">
            {p.waiting ? <button className="ghost small danger-t" onClick={() => act(p, 'remove', t.apRemoveAsk(p.name))}>{t.delListing}</button>
              : p.active ? <button className="ghost small" onClick={() => act(p, 'off', t.apStopAsk(p.name))}>{t.apStop}</button>
                : <><button className="small" onClick={() => act(p, 'on')}>{t.apOn}</button><button className="ghost small danger-t" onClick={() => act(p, 'remove', t.apRemoveAsk(p.name))}>{t.delListing}</button></>}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- My / Favorites / Alerts ---------------- */

function My({ t, me, onOpen, onPost, onLegal, onDelete, onSale, onReload }) {
  const [tab, setTab] = useState('mine');
  const [boostL, setBoostL] = useState(null);
  const [soldL, setSoldL] = useState(null);
  const [company, setCompany] = useState(false);
  const [canHome, addHome] = useHome();
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let dead = false;
    setItems(null);
    setFailed(false);
    (tab === 'mine' ? api.myListings() : tab === 'favs' ? api.myFavs() : api.searches())
      .then((d) => { if (!dead) setItems(d); })
      .catch(() => { if (!dead) { setItems([]); setFailed(true); } });
    return () => { dead = true; };
  }, [tab, reload]);
  const retry = () => setReload((n) => n + 1);
  const dropSearch = async (id) => {
    await api.deleteSearch(id).catch(() => {});
    setItems((p) => p.filter((x) => x.id !== id));
    toast(t.subRemoved);
  };
  const act = async (e, l, status, msg) => {
    e.stopPropagation();
    try { await api.setStatus(l.id, status); hapticNotify('success'); toast(msg); }
    catch (x) { hapticNotify('error'); toast(x.code === 'no_username' ? t.needUsername : t.errors[x.code] || t.errGeneric); }
    retry();
  };
  const tax = me.taxonomy;
  const shareApp = () => {
    haptic('light');
    const url = me.botUsername && me.shortName ? `https://t.me/${me.botUsername}/${me.shortName}` : `https://t.me/${me.botUsername}`;
    const link = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(t.shareAppText)}`;
    if (tg) tg.openTelegramLink(link); else window.open(link);
  };
  return (
    <>
      <div className="seg wide" style={{ display: 'flex', margin: '4px 0 8px' }}>
        <button style={{ flex: 1 }} className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>{t.my}</button>
        <button style={{ flex: 1 }} className={tab === 'favs' ? 'on' : ''} onClick={() => setTab('favs')}>{t.favs}</button>
        <button style={{ flex: 1 }} className={tab === 'subs' ? 'on' : ''} onClick={() => setTab('subs')}><BellIcon size={15} /> {t.subTab}</button>
      </div>
      {tab === 'mine' && me.rental?.partner && <CompanyCard p={me.rental.partner} t={t} max={me.rental.maxCars} onEdit={() => setCompany(true)} />}
      {tab === 'mine' && me.sale && <SaleRow sale={me.sale} t={t} max={me.saleMax} onClick={() => onSale(me.sale.id)} />}
      {tab === 'subs' ? (
        !items ? <Skeletons /> : failed ? <ErrorBox t={t} onRetry={retry} /> : !items.length
          ? <Empty art="bell" title={t.emptySubs} hint={t.emptySubsHint} />
          : items.map((s, i) => (
            <div key={s.id} className="li" style={{ '--i': i, cursor: 'default', alignItems: 'center' }}>
              <div className="in"><div style={{ whiteSpace: 'normal', lineHeight: 1.35 }}>{describeSearch(s.params, tax, me.locations, t)}</div></div>
              <button className="ghost small" onClick={() => dropSearch(s.id)} aria-label="delete">✕</button>
            </div>
          ))
      ) : tab === 'mine' ? (
        !items ? <Skeletons /> : failed ? <ErrorBox t={t} onRetry={retry} /> : !items.length
          ? <Empty art="doc" title={t.emptyMy} action={t.add} onAction={onPost} />
          : items.map((l, i) => {
            const cat = tax.find((c) => c.key === l.category);
            return (
              <div key={l.id} className="li" style={{ '--i': i }} onClick={() => onOpen(l.id)}>
                <div className="im" style={l.photos?.[0] ? { backgroundImage: `url(${l.photos[0]})` } : {}}>{!l.photos?.[0] && <CatIcon k={l.category} size={30} fallback={cat?.icon} />}</div>
                <div className="in">
                  <div className="t">{l.title}</div>
                  <div style={{ fontWeight: 700 }}>{priceText(t, l)}</div>
                  <div style={{ marginTop: 4 }}>
                    <span className={`badge ${l.reserved_at && l.status === 'approved' ? 'pending' : l.status}`}>{l.reserved_at && l.status === 'approved' ? t.reservedBadge : statusText(t, l)}</span>
                    {l.status === 'approved' && <span className="hint"> · <EyeIcon size={13} /> {l.views}</span>}
                  </div>
                  {l.status === 'approved' && l.category !== RENTAL && <button className="ghost small boost-mini" onClick={(e) => { e.stopPropagation(); setBoostL(l); }}><StarIcon size={13} /> {t.boost}</button>}
                  {l.status === 'approved' && l.reminded_at && (
                    <div className="still">
                      <div>{t.stillQ}</div>
                      <button className="small" onClick={(e) => act(e, l, 'renew', t.stillDone)}>{t.stillYes}</button>
                      <button className="ghost small" onClick={(e) => { e.stopPropagation(); setSoldL(l); }}>{isGoods(l.category) ? t.markSold : t.markClosed}</button>
                    </div>
                  )}
                  {['sold', 'archived'].includes(l.status) && <button className="ghost small boost-mini plain" onClick={(e) => act(e, l, 'republish', t.republished)}><RefreshIcon size={13} /> {t.republish}</button>}
                </div>
              </div>
            );
          })
      ) : (
        <ListView items={items} t={t} tax={tax} locs={me.locations} onOpen={onOpen} empty={failed ? <ErrorBox t={t} onRetry={retry} /> : <Empty art="star" title={t.emptyFavs} />} />
      )}
      {tab === 'mine' && (
        <button className="ghost block" style={{ marginTop: 16 }} onClick={shareApp}>{t.shareApp}</button>
      )}
      {soldL && <SoldSheet l={soldL} t={t} onClose={() => setSoldL(null)} onDone={retry} />}
      {company && <CompanySheet p={me.rental.partner} t={t} me={me} onClose={() => setCompany(false)} onDone={onReload} />}
      {boostL && <BoostSheet l={boostL} t={t} me={me} onClose={() => setBoostL(null)} />}
      <button className="ghost block" style={{ marginTop: 10 }} onClick={() => onLegal('guide')}><HelpIcon size={17} /> {t.guideLink}</button>
      {canHome && <button className="ghost block" style={{ marginTop: 10 }} onClick={addHome}>{t.homeLong}</button>}
      <div className="foot">
        <button className="link" onClick={() => onLegal('terms')}>{t.legalTerms}</button>
        <button className="link" onClick={() => onLegal('privacy')}>{t.legalPrivacy}</button>
        <button className="link" style={{ color: 'var(--danger)' }} onClick={onDelete}>{t.deleteAccount}</button>
      </div>
    </>
  );
}

/* ---------------- Admin ---------------- */

function AdminItem({ l, t, me, onOpen, reload }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const act = async (action) => {
    try { await api.moderate(l.id, action, reason, l.rev); hapticNotify(action === 'approve' ? 'success' : 'warning'); }
    catch (e) { hapticNotify('error'); toast(t.errors[e.code] || t.errGeneric); }
    reload();
  };
  const ban = async () => {
    if (!(await confirmDialog(t.banConfirm))) return;
    await api.ban(l.owner_id);
    reload();
  };
  const tags = tagsOf(l, me.taxonomy, t);
  const place = placeOf(l, me.locations, t);
  return (
    <div className="item">
      <div onClick={() => onOpen(l.id)}>
        {l.photos?.[0] && <img className="cover" src={l.photos[0]} alt="" />}
        <b>{l.title}</b> <span className="hint">{priceText(t, l)}</span>
        <div className="hint">{[L(me.taxonomy.find((c) => c.key === l.category), t), ...tags, place].filter(Boolean).join(' · ')}</div>
        <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0' }}>{l.description}</p>
      </div>
      {rejecting ? (
        <>
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            {t.rejectPresets.map((x) => <span key={x} className={`chip ${reason === x ? 'on' : ''}`} onClick={() => setReason(x)}>{x}</span>)}
          </div>
          <input placeholder={t.rejectReason} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="row">
            <button className="ghost" onClick={() => setRejecting(false)}>←</button>
            <button className="danger" onClick={() => act('reject')}>{t.reject}</button>
          </div>
        </>
      ) : (
        <div className="row">
          <button onClick={() => act('approve')}>{t.approve}</button>
          <button className="ghost" onClick={() => setRejecting(true)}>{t.reject}</button>
        </div>
      )}
      {me.isAdmin && <div className="row"><button className="ghost small" onClick={ban}>{t.banAuthor}</button></div>}
    </div>
  );
}

function AdminPromos({ t, me, onOpen }) {
  const [rows, setRows] = useState(null);
  const load = useCallback(() => api.adminPromos().then(setRows).catch(() => setRows([])), []);
  useEffect(() => { load(); }, [load]);
  if (!rows?.length) return null;
  const left = (iso) => { const h = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 36e5)); return h >= 24 ? `${Math.round(h / 24)} ${t.promoDaysU}` : `${h} h`; };
  return (
    <div className="promos">
      <h3>{t.adminPromos}</h3>
      {rows.map((r) => (
        <div className="item" key={r.id}>
          <div onClick={() => onOpen(r.listing_id)}>
            <b>{r.title}</b>
            <div className="hint">{t.promoKind[r.kind]}{r.kind === 'top' ? ` · ${t.promoScope[r.scope] || r.scope}` : ''}{r.area ? ` · ${placeOf(r, me.locations, t)}` : ''}{r.category ? ` · ${L(me.taxonomy.find((c) => c.key === r.category), t)}` : ''} · {t.promoLeft} {left(r.ends_at)}</div>
          </div>
          <div className="row"><button className="ghost small" onClick={async () => { await api.delPromo(r.id); load(); }}>{t.promoRemove}</button></div>
        </div>
      ))}
    </div>
  );
}

function AdminStats({ t, me }) {
  const [days, setDays] = useState('7');
  const [s, setS] = useState(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('');
  useEffect(() => {
    let dead = false;
    setFailed(false);
    api.adminStats(days).then((d) => { if (!dead) setS(d); }).catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; };
  }, [days]);
  const slug = name.toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  const link = slug && (me.shortName ? `https://t.me/${me.botUsername}/${me.shortName}?startapp=src_${slug}` : `https://t.me/${me.botUsername}?start=src_${slug}`);
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast(t.linkCopied); } catch { toast(link); } };
  const cells = s && [[s.users, t.stUsers], [s.listings, t.stListings], [s.sellers, t.stSellers], [s.contacts, t.stContacts], [s.stars, t.stStars], [s.live, t.stLive]];
  const noAnswer = s && s.sold != null ? s.sold - s.sold_duboard - s.sold_other : 0;
  const srcName = (x) => (x === '' ? t.srcNone : x === 'share' ? t.srcShare : x);
  return (
    <div className="ast">
      <Pills clearable={false} options={['1', '7', '30'].map((k) => ({ key: k, label: t.stPeriod[k] }))} value={days} onChange={setDays} />
      {failed ? <div className="err">{t.loadFailed}</div> : !s ? <div className="center">…</div> : (
        <>
          <div className="ast-g">{cells.map(([n, l]) => <div key={l}><b>{fmt(n)}</b><span>{l}</span></div>)}</div>
          <div className="hint">{t.stTotal}: {fmt(s.users_total)}</div>
          {s.sold != null && <div className="hint">{t.stSold(s.sold, s.sold_duboard, s.sold_other, noAnswer)}</div>}
          <h3>{t.srcTitle}</h3>
          {s.sources.length ? (
            <table>
              <thead><tr><th>{t.srcCol}</th><th>{t.srcUsers}</th><th>{t.srcSellers}</th><th>{t.srcBuyers}</th></tr></thead>
              <tbody>{s.sources.map((x) => <tr key={x.source}><td>{srcName(x.source)}</td><td>{x.users}</td><td>{x.sellers}</td><td>{x.buyers}</td></tr>)}</tbody>
            </table>
          ) : <div className="hint">{t.srcEmpty}</div>}
        </>
      )}
      <label>{t.srcMake}</label>
      <input placeholder={t.srcPh} value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="off" autoCorrect="off" />
      {name && !slug && <div className="err">{t.srcBad}</div>}
      {link && <div className="src-link"><span>{link}</span><button className="small" onClick={copy}><CopyIcon size={14} /> {t.phoneCopy}</button></div>}
    </div>
  );
}
function Admin({ t, me, onOpen }) {
  const [view, setView] = useState('mod');
  const [items, setItems] = useState(null);
  const load = useCallback(() => api.pending().then(setItems).catch(() => setItems([])), []);
  useEffect(() => { load(); }, [load]);
  const seg = me.isAdmin && (
    <div className="seg wide" style={{ display: 'flex', margin: '4px 0 12px' }}>
      <button style={{ flex: 1 }} className={view === 'mod' ? 'on' : ''} onClick={() => setView('mod')}>{t.adminMod}</button>
      <button style={{ flex: 1 }} className={view === 'stats' ? 'on' : ''} onClick={() => setView('stats')}>{t.adminStats}</button>
      <button style={{ flex: 1 }} className={view === 'rent' ? 'on' : ''} onClick={() => setView('rent')}>{t.adminRent}</button>
    </div>
  );
  if (view === 'rent' && me.isAdmin) return <>{seg}<AdminPartners t={t} /></>;
  if (view === 'stats' && me.isAdmin) return <>{seg}<AdminStats t={t} me={me} /></>;
  if (!items) return <>{seg}<Skeletons /></>;
  return (
    <>
      {seg}
      {items.length ? items.map((l) => <AdminItem key={l.id} l={l} t={t} me={me} onOpen={onOpen} reload={load} />) : <Empty art="check" title={t.emptyAdmin} />}
      {me.isAdmin && <AdminPromos t={t} me={me} onOpen={onOpen} />}
    </>
  );
}

/* ---------------- Legal / consent ---------------- */

function Legal({ kind, t, me, onBack }) {
  useEffect(() => {
    if (!tg) return;
    tg.BackButton.show();
    tg.BackButton.onClick(onBack);
    return () => { tg.BackButton.offClick(onBack); tg.BackButton.hide(); };
  }, [onBack]);
  const doc = LEGAL[kind][t.lang];
  return (
    <div className="legal">
      <h2>{doc.title}</h2>
      {kind !== 'guide' && <div className="hint">{t.updated} {UPDATED}</div>}
      {doc.sections.map(([h, p], i) => (
        <div key={h}>
          <h3>{kind === 'guide' ? h : `${i + 1}. ${h}`}</h3>
          <p>{fillLegal(p, { bot: me.botUsername, support: me.support })}</p>
        </div>
      ))}
      <button className="ghost block" style={{ marginTop: 20 }} onClick={onBack}>{t.back}</button>
    </div>
  );
}

function Consent({ t, onLegal, onAccept }) {
  const [busy, setBusy] = useState(false);
  const accept = async () => {
    setBusy(true);
    try { await onAccept(); } finally { setBusy(false); }
  };
  return (
    <div className="consent">
      <div className="consent-mark">D</div>
      <h2>{t.consentTitle}</h2>
      <ul className="consent-list">
        <li><GlobeIcon size={20} /><span>{t.consentV1}</span></li>
        <li><PinIcon size={20} /><span>{t.consentV2}</span></li>
        <li><ChatIcon size={20} /><span>{t.consentV3}</span></li>
      </ul>
      <div className="hint consent-text">{t.consentText}</div>
      <div className="hint consent-links">
        {t.consentLead}{' '}
        <button className="link" style={{ padding: 0 }} onClick={() => onLegal('terms')}>{t.legalTerms}</button>
        {' '}{t.consentAnd}{' '}
        <button className="link" style={{ padding: 0 }} onClick={() => onLegal('privacy')}>{t.legalPrivacy}</button>
      </div>
      <button className="block" style={{ marginTop: 18 }} disabled={busy} onClick={accept}>{t.consentBtn}</button>
    </div>
  );
}

/* ---------------- App shell ---------------- */

function Toast() {
  const [msg, setMsg] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    let h;
    registerToast((m) => { setMsg(m); setN((x) => x + 1); clearTimeout(h); h = setTimeout(() => setMsg(''), 2200); });
    return () => clearTimeout(h);
  }, []);
  return msg ? <div key={n} className="toast">{msg}</div> : null;
}

// A mouse has no sideways swipe: let the wheel move horizontal strips.
document.addEventListener('wheel', (e) => {
  const el = e.target.closest?.('.tiles, .chips, .sim-row, .sales-row');
  if (!el || el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  const end = e.deltaY > 0 ? el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 : el.scrollLeft <= 0;
  if (end) return;
  e.preventDefault();
  el.scrollLeft += e.deltaY;
}, { passive: false });

export default function App() {
  const [me, setMe] = useState(null);
  const [lang, setLang] = useState('ru');
  const [tab, setTab] = useState('feed');
  const [openId, setOpenId] = useState(null);
  const [sellerId, setSellerId] = useState(null);
  const [saleId, setSaleId] = useState(null);
  const [saleForm, setSaleForm] = useState(null); // {} = new sale, or the sale being edited
  const [saleAdd, setSaleAdd] = useState(null); // the sale a new thing is added to
  const [askPartner, setAskPartner] = useState(false);
  const [startCat, setStartCat] = useState('');
  const [prevOpen, setPrevOpen] = useState(null); // listing to return to from a seller page
  const [error, setError] = useState(false);
  const [tryN, setTryN] = useState(0);
  const [legal, setLegal] = useState(null);
  const [deleted, setDeleted] = useState(false);
  const [autoBoost, setAutoBoost] = useState(false); // opened from the bot's "Extend" button
  const endAutoBoost = useCallback(() => setAutoBoost(false), []);
  const [editL, setEditL] = useState(null); // listing being edited
  const [splashDone, setSplashDone] = useState(false);
  useEffect(() => { const h = setTimeout(() => setSplashDone(true), 400); return () => clearTimeout(h); }, []);
  const trailRef = useRef([]); // listings we came from when jumping between similar ones
  const scrollY = useRef(0);
  const [dk, setDk] = useState(0); // bumps to reload the detail page after an edit

  useEffect(() => {
    const dark = tg?.colorScheme === 'dark';
    document.documentElement.classList.toggle('dark', dark);
    try { tg?.setHeaderColor?.('bg_color'); tg?.setBackgroundColor?.('bg_color'); } catch { /* ignore */ }
    const sp = tg?.initDataUnsafe?.start_param || new URLSearchParams(window.location.search).get('startapp') || '';
    api.me(sp).then((m) => {
      favs.ids = new Set(m.favs || []); favs.me = m.id;
      setMe(m); setLang(m.lang);
      if (sp === 'admin' && m.isStaff) setTab('admin');
      const mt = sp.match(/^(?:listing|boost)_(\d+)$/);
      if (/^boost_/.test(sp)) setAutoBoost(true);
      if (mt) setOpenId(Number(mt[1]));
      const ms = sp.match(/^(seller|sale)_(\d+)$/);
      if (ms) (ms[1] === 'sale' ? setSaleId : setSellerId)(Number(ms[2]));
      if (sp === 'rental' && m.rental?.on) setStartCat(RENTAL);
    }).catch((e) => setError(e.code === 'banned' ? 'banned' : e.status === 401 ? true : 'load'));
  }, [tryN]);

  const back = useCallback(() => {
    const tr = trailRef.current;
    setOpenId(tr.length ? tr.pop() : null);
  }, []);
  const reloadMe = useCallback(() => api.me().then(setMe).catch(() => {}), []);
  const inSale = !!(saleId || saleForm || saleAdd);
  const feedVisible = tab === 'feed' && !openId && !sellerId && !inSale && !legal && !editL && !deleted;
  useLayoutEffect(() => { if (feedVisible) window.scrollTo(0, scrollY.current); }, [feedVisible]);
  const openListing = (id) => { if (feedVisible) scrollY.current = window.scrollY; trailRef.current = []; setOpenId(id); };
  const openSale = (id) => { if (feedVisible) scrollY.current = window.scrollY; trailRef.current = []; setOpenId(null); setSaleId(id); window.scrollTo(0, 0); };
  const backSale = useCallback(() => setSaleId(null), []);
  const openSimilar = (id) => { trailRef.current.push(openId); setOpenId(id); window.scrollTo(0, 0); };
  const doneEdit = useCallback(() => { setEditL(null); setDk((x) => x + 1); }, []);
  const backSeller = useCallback(() => { setSellerId(null); setOpenId(prevOpen); setPrevOpen(null); }, [prevOpen]);
  const openSeller = (sid) => { setPrevOpen(openId); setOpenId(null); setSellerId(sid); window.scrollTo({ top: 0 }); };
  if (error === 'banned') return <div className="center">Account blocked.<br />Аккаунт заблокирован.</div>;
  if (error === 'load') return <ErrorBox t={{ ...dict[/^ru/.test(tg?.initDataUnsafe?.user?.language_code || '') ? 'ru' : 'en'] }} onRetry={() => { setError(false); setTryN((n) => n + 1); }} />;
  if (error) return <div className="center">Open Duboard from Telegram.<br />Откройте Duboard из Telegram.</div>;
  if (!me || !splashDone) {
    return (
      <div className="splash">
        <div className="mark">D</div>
        <div className="wm">Du<i>board</i></div>
        <div className="sub">Dubai classifieds</div>
      </div>
    );
  }
  const t = { ...dict[lang], lang };

  const switchLang = (n) => {
    if (n === lang) return;
    haptic('light');
    setLang(n);
    api.setLang(n).catch(() => {});
  };
  const acceptTerms = async () => { await api.accept(); setMe({ ...me, accepted: true }); hapticNotify('success'); };
  const deleteAccount = async () => {
    if (!(await confirmDialog(t.deleteConfirm))) return;
    try { await api.deleteMe(); hapticNotify('warning'); setDeleted(true); } catch { toast(t.errGeneric); }
  };
  const go = (k) => { scrollY.current = 0; trailRef.current = []; setOpenId(null); setSellerId(null); setSaleId(null); setSaleForm(null); setSaleAdd(null); setTab(k); window.scrollTo({ top: 0 }); };
  const tabs = [['feed', t.feed], ['add', t.add], ['my', t.profile]];
  if (me.isStaff) tabs.push(['admin', me.isAdmin ? t.adminTab : t.admin]);

  return (
    <div className="app">
      <div className="bgfx" aria-hidden="true" />
      <div className="head">
        <div className="logo"><span className="mark">D</span><span>Du<i>board</i></span></div>
        <div className="seg">
          <button className={lang === 'ru' ? 'on' : ''} onClick={() => switchLang('ru')}>RU</button>
          <button className={lang === 'en' ? 'on' : ''} onClick={() => switchLang('en')}>EN</button>
        </div>
      </div>
      {deleted ? (
        <div className="success"><div className="ok">✓</div><h2>{t.deleted}</h2><div className="hint">{t.deletedHint}</div></div>
      ) : legal ? (
        <Legal kind={legal} t={t} me={me} onBack={() => setLegal(null)} />
      ) : !me.accepted ? (
        <Consent t={t} onLegal={setLegal} onAccept={acceptTerms} />
      ) : editL ? (
        <NewListing key={editL.id} t={t} me={me} lang={lang} edit={editL} onDone={doneEdit} />
      ) : openId ? (
        <Detail key={dk} id={openId} t={t} me={me} onBack={back} onSeller={openSeller} onEdit={setEditL} onOpen={openSimilar} onSale={openSale} autoBoost={autoBoost} onAutoBoost={endAutoBoost} />
      ) : sellerId ? (
        <Seller id={sellerId} t={t} me={me} onBack={backSeller} onOpen={setOpenId} />
      ) : saleForm ? (
        <SaleForm sale={saleForm.id ? saleForm : null} t={t} me={me} onBack={() => setSaleForm(null)} onDone={(id) => { setSaleForm(null); setSaleId(id); reloadMe(); window.scrollTo(0, 0); }} />
      ) : saleAdd ? (
        <NewListing key={`sale${saleAdd.id}`} t={t} me={me} lang={lang} sale={saleAdd} onDone={() => { setSaleAdd(null); reloadMe(); }} />
      ) : saleId ? (
        <Sale id={saleId} t={t} me={me} onBack={backSale} onOpen={(x) => { trailRef.current = []; setOpenId(x); window.scrollTo(0, 0); }} onSeller={openSeller} onAdd={setSaleAdd} onEdit={setSaleForm} onEnded={() => { setSaleId(null); reloadMe(); }} />
      ) : (
        tab === 'feed' ? null : (
          <div className="view" key={tab}>
            {tab === 'add' && <><SaleBanner t={t} me={me} onNew={() => { setSaleForm({}); window.scrollTo(0, 0); }} onOpen={openSale} /><NewListing t={t} me={me} lang={lang} onMy={() => go('my')} onPartner={() => setAskPartner(true)} /></>}
            {tab === 'my' && <My t={t} me={me} onOpen={openListing} onPost={() => go('add')} onLegal={setLegal} onDelete={deleteAccount} onSale={openSale} onReload={reloadMe} />}
            {tab === 'admin' && me.isStaff && <Admin t={t} me={me} onOpen={openListing} />}
          </div>
        )
      )}
      {me.accepted && !deleted && (
        <div className="view" style={feedVisible ? undefined : { display: 'none' }}>
          <Feed key={startCat} start={startCat} t={t} me={me} onOpen={openListing} onPost={() => go('add')} onPromote={() => go('my')} onSale={openSale} onPartner={() => setAskPartner(true)} />
        </div>
      )}
      {!openId && !editL && !sellerId && !inSale && !legal && !deleted && me.accepted && (
        <div className="tabs">
          {tabs.map(([k, label]) => (
            <button key={k} className={`${tab === k ? 'on' : ''} ${k === 'add' ? 'plus' : ''}`} onClick={() => { haptic('light'); go(k); }}>
              <span className="ti"><TabIcon k={k} size={k === 'add' ? 22 : 24} /></span>{label}
            </button>
          ))}
        </div>
      )}
      {askPartner && <PartnerAsk t={t} onClose={() => setAskPartner(false)} />}
      <Toast />
    </div>
  );
}
