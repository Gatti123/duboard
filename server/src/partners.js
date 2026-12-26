// Car-rental partners: only they post in the "Car rental" category.
// An admin adds a company name and a @username (Admin -> Rental) and that person can post at once.
// If the person has never opened Duboard, access starts the moment they do. Payment happens outside the bot.
import { InlineKeyboard } from 'grammy';
import { RENTAL, validLocation } from './taxonomy.js';
import { checkRentalContent } from './rules.js';

const MAX_PARTNERS = 10;
const MAX_CARS = 20;      // live and waiting cars of one company
const DAY = 864e5;
const M = {
  ru: {
    added: (n) => `🔑 ${n} теперь партнёр Duboard в разделе «Аренда авто».\n\nНажмите «+» в приложении и выберите «Аренда авто»: можно разместить до ${MAX_CARS} машин. В «Профиле» добавьте WhatsApp, телефон, логотип и часы работы, чтобы клиентам было проще написать.`,
    on: (n) => `✅ ${n}: машины снова в разделе «Аренда авто».`,
    off: (n) => `📦 ${n}: размещение в разделе «Аренда авто» остановлено. Машины скрыты, но не удалены.`,
    report: (n, s) => `📊 ${n}: отчёт за 30 дней\n\nМашин в ленте: ${s.live}\nПросмотров: ${s.views}\nОбращений: ${s.contacts}\nРазных людей обратилось: ${s.people}`,
    open: 'Открыть Duboard',
  },
  en: {
    added: (n) => `🔑 ${n} is now a Duboard partner in “Car rental”.\n\nTap “+” in the app and choose “Car rental”: you can post up to ${MAX_CARS} cars. Add your WhatsApp, phone, logo and working hours in “Profile” so that clients can reach you easily.`,
    on: (n) => `✅ ${n}: your cars are back in “Car rental”.`,
    off: (n) => `📦 ${n}: your place in “Car rental” is switched off. The cars are hidden, not deleted.`,
    report: (n, s) => `📊 ${n}: report for 30 days\n\nCars live: ${s.live}\nViews: ${s.views}\nContacts: ${s.contacts}\nDifferent people who contacted you: ${s.people}`,
    open: 'Open Duboard',
  },
};

export function setupPartners({ app, db, auth, adminOnly, wrap, notify, userLang, admins, webappUrl, ownPhoto, claimPhotos }) {
  const isActive = (p) => !!p && !p.stopped_at;
  const byOwner = async (uid) => (await db.from('partners').select('*').eq('owner_id', uid).maybeSingle()).data;
  const activeOf = async (uid) => { const p = await byOwner(uid); return isActive(p) ? p : null; };
  const carCount = async (uid) => (await db.from('listings').select('id', { count: 'exact', head: true }).eq('owner_id', uid).eq('category', RENTAL).in('status', ['approved', 'pending'])).count ?? 0;
  const activeCount = async () => (await db.from('partners').select('id', { count: 'exact', head: true }).is('stopped_at', null)).count ?? 0;
  const pub = (p) => ({ name: p.name, about: p.about, logo: p.logo, phone: p.phone, whatsapp: p.whatsapp, hours: p.hours, emirate: p.emirate, area: p.area });
  const publicCard = async (uid) => { const p = await activeOf(uid); return p ? pub(p) : null; };
  const appKb = (lang) => ({ reply_markup: new InlineKeyboard().webApp(M[lang].open, webappUrl) });
  const tell = async (p, key, arg) => { if (!p.owner_id) return; const lang = await userLang(p.owner_id); await notify(p.owner_id, lang, M[lang][key](p.name, arg), appKb(lang)); };
  const tellAdmins = async (text) => { for (const a of admins) await notify(a, 'ru', text); };

  // A company added by @username before the person had ever opened Duboard gets its owner now.
  async function link(user) {
    if (!user.username) return null;
    const { data } = await db.from('partners').update({ owner_id: user.id }).is('owner_id', null).ilike('username', user.username.replace(/_/g, '\\_')).select('*').maybeSingle();
    if (data && isActive(data)) tell(data, 'added');
    return data;
  }

  // The section appears for everyone once at least one car is live.
  async function forMe(user) {
    const [{ count }, own] = await Promise.all([
      db.from('listings').select('id', { count: 'exact', head: true }).eq('category', RENTAL).eq('status', 'approved'),
      byOwner(user.id),
    ]);
    const p = own || (await link(user));
    const active = isActive(p);
    return { on: (count ?? 0) > 0 || active || user.isAdmin, maxCars: MAX_CARS, partner: p ? { ...pub(p), active, cars: await carCount(user.id) } : null };
  }

  // Hide or bring back the company's cars when it is switched off or on.
  async function hideCars(uid) {
    await db.from('listings').update({ status: 'archived', partner_paused: true }).eq('owner_id', uid).eq('category', RENTAL).eq('status', 'approved');
  }
  async function showCars(uid) {
    const now = new Date().toISOString();
    await db.from('listings').update({ status: 'approved', partner_paused: false, renewed_at: now, reminded_at: null }).eq('owner_id', uid).eq('category', RENTAL).eq('status', 'archived').eq('partner_paused', true);
  }

  const digits = (v) => { const d = String(v || '').replace(/[\s\-().]/g, '').replace(/^00/, '+'); if (!d) return null; const n = d.startsWith('+') ? d : `+${d}`; return /^\+[1-9][0-9]{7,14}$/.test(n) ? n : undefined; };
  // Contacts and texts of the company card. Returns { error } or { patch }.
  function contactPatch(b, uid) {
    const phone = digits(b.phone), whatsapp = digits(b.whatsapp);
    if (phone === undefined || whatsapp === undefined) return { error: 'phone' };
    const about = String(b.about || '').trim().slice(0, 500) || null;
    const hours = String(b.hours || '').trim().slice(0, 80) || null;
    const bad = checkRentalContent(about, hours);
    if (bad) return { error: bad };
    const place = !!(b.emirate || b.area); // optional
    if (place && !validLocation(b.emirate, b.area)) return { error: 'location' };
    const patch = { phone, whatsapp, about, hours, emirate: place ? b.emirate : null, area: place ? b.area : null };
    if (b.logo === null) patch.logo = null;
    else if (ownPhoto(b.logo, uid)) patch.logo = b.logo;
    return { patch };
  }

  // ---- the company edits its own card ----
  app.patch('/api/partner', auth, wrap(async (req, res) => {
    const p = await byOwner(req.user.id);
    if (!p) return res.status(404).json({ error: 'not_found' });
    const { patch, error } = contactPatch(req.body || {}, req.user.id);
    if (error) return res.status(400).json({ error });
    const { error: e } = await db.from('partners').update(patch).eq('id', p.id);
    if (e) throw e;
    if (patch.logo) await claimPhotos([patch.logo]);
    // cars show the place and the phone of the company
    await db.from('listings').update({ emirate: patch.emirate, area: patch.area, phone: patch.phone }).eq('owner_id', req.user.id).eq('category', RENTAL);
    if (patch.about !== p.about || (patch.logo ?? p.logo) !== p.logo) tellAdmins(`✏️ ${p.name} изменили карточку компании${patch.about ? `:\n${patch.about}` : ''}`);
    res.json({ ok: true });
  }));

  // ---- "Become a partner" ----
  app.post('/api/partner/request', auth, wrap(async (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const phone = digits(req.body?.phone);
    const cars = Math.min(Math.max(Math.round(Number(req.body?.cars)) || 0, 0), 9999);
    if (name.length < 2) return res.status(400).json({ error: 'partner_name' });
    if (phone === undefined || (!phone && !req.user.username)) return res.status(400).json({ error: 'phone' });
    const { data: old } = await db.from('partner_requests').select('created_at').eq('user_id', req.user.id).maybeSingle();
    const { error } = await db.from('partner_requests').upsert({ user_id: req.user.id, name, phone, cars, created_at: new Date().toISOString() });
    if (error) throw error;
    // the same person cannot flood the admins
    if (!old || Date.now() - new Date(old.created_at).getTime() > 10 * 60_000) tellAdmins(`🔑 Заявка: аренда авто\n${name}\nМашин: ${cars || 'не указано'}\nТелефон: ${phone || 'не указан'}\nTelegram: ${req.user.username ? `@${req.user.username}` : 'без имени пользователя'} (ID ${req.user.id})\n\nДобавить: Админ → Аренда.`);
    res.json({ ok: true });
  }));

  // ---- admin ----
  app.get('/api/admin/partners', auth, adminOnly, wrap(async (req, res) => {
    const [{ data: rows, error }, { data: reqs }] = await Promise.all([
      db.from('partners').select('*,users(username)').order('created_at'),
      db.from('partner_requests').select('*,users(username)').order('created_at', { ascending: false }).limit(50),
    ]);
    if (error) throw error;
    const since = new Date(Date.now() - 30 * DAY).toISOString();
    const list = await Promise.all(rows.map(async (p) => {
      const { data: stats } = p.owner_id ? await db.rpc('owner_stats', { p_owner: p.owner_id, p_category: RENTAL, p_since: since }) : {};
      return { ...pub(p), id: p.id, owner_id: p.owner_id, username: p.users?.username ?? p.username, since: p.created_at, active: isActive(p), waiting: !p.owner_id, stats };
    }));
    const have = new Set(rows.map((p) => p.owner_id));
    res.json({ max: MAX_PARTNERS, active: list.filter((p) => p.active).length, partners: list, requests: (reqs || []).filter((r) => !have.has(r.user_id)).map((r) => ({ ...r, username: r.users?.username ?? null, users: undefined })) });
  }));

  // name + @username (or a Telegram ID of someone who already uses Duboard)
  app.post('/api/admin/partners', auth, adminOnly, wrap(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const who = String(req.body?.who || '').trim().replace(/^https?:\/\/t\.me\//, '').replace(/^@/, '').replace(/\/$/, '');
    if (name.length < 2 || name.length > 60) return res.status(400).json({ error: 'partner_name' });
    const byId = /^\d+$/.test(who);
    if (!byId && !/^[a-z]\w{2,31}$/i.test(who)) return res.status(400).json({ error: 'partner_username' });
    const like = who.replace(/_/g, '\\_');
    const q = db.from('users').select('tg_id,username,is_banned').limit(1);
    const { data: u } = await (byId ? q.eq('tg_id', Number(who)) : q.ilike('username', like)).maybeSingle();
    if ((byId && !u) || u?.is_banned) return res.status(404).json({ error: 'partner_user' });
    const { data: waiting } = await db.from('partners').select('id').is('owner_id', null).ilike('username', byId ? u.username?.replace(/_/g, '\\_') || '-' : like).limit(1);
    if (waiting?.length || (u && (await byOwner(u.tg_id)))) return res.status(409).json({ error: 'partner_exists' });
    if ((await activeCount()) >= MAX_PARTNERS) return res.status(409).json({ error: 'partner_full' });
    const { data: r } = u ? await db.from('partner_requests').select('phone').eq('user_id', u.tg_id).maybeSingle() : {};
    const { data: p, error } = await db.from('partners').insert({ owner_id: u?.tg_id ?? null, username: u?.username ?? (byId ? null : who), name, phone: r?.phone ?? null, whatsapp: r?.phone ?? null }).select('*').single();
    if (error) throw error;
    if (u) await db.from('partner_requests').delete().eq('user_id', u.tg_id);
    tell(p, 'added');
    res.json({ ok: true, waiting: !u });
  }));

  // off: hide the cars right away; on: bring them back; remove: delete a company that is switched off
  app.post('/api/admin/partners/:id/:action', auth, adminOnly, wrap(async (req, res) => {
    const { data: p } = await db.from('partners').select('*').eq('id', Number(req.params.id)).maybeSingle();
    if (!p) return res.status(404).json({ error: 'not_found' });
    if (req.params.action === 'on') {
      if (isActive(p)) return res.json({ ok: true });
      if ((await activeCount()) >= MAX_PARTNERS) return res.status(409).json({ error: 'partner_full' });
      const { error } = await db.from('partners').update({ stopped_at: null }).eq('id', p.id);
      if (error) throw error;
      if (p.owner_id) await showCars(p.owner_id);
      tell(p, 'on');
    } else if (req.params.action === 'off') {
      await db.from('partners').update({ stopped_at: new Date().toISOString() }).eq('id', p.id);
      if (p.owner_id) await hideCars(p.owner_id);
      tell(p, 'off');
    } else if (req.params.action === 'remove') {
      if (isActive(p) && p.owner_id) return res.status(409).json({ error: 'partner_active' });
      await db.from('partners').delete().eq('id', p.id);
      if (p.owner_id) await db.from('listings').update({ partner_paused: false }).eq('owner_id', p.owner_id).eq('partner_paused', true);
    } else return res.status(400).json({ error: 'action' });
    res.json({ ok: true });
  }));

  // ---- every hour: a report for every company once in 30 days; the admins get a copy ----
  async function tick() {
    const { data: rows } = await db.from('partners').select('*').is('stopped_at', null).not('owner_id', 'is', null).lt('reported_at', new Date(Date.now() - 30 * DAY).toISOString());
    for (const p of rows || []) {
      const { data: s } = await db.rpc('owner_stats', { p_owner: p.owner_id, p_category: RENTAL, p_since: new Date(Date.now() - 30 * DAY).toISOString() });
      const { data: claimed } = await db.from('partners').update({ reported_at: new Date().toISOString() }).eq('id', p.id).eq('reported_at', p.reported_at).select('id');
      if (!s || !claimed?.length) continue;
      await tell(p, 'report', s);
      await tellAdmins(`${M.ru.report(p.name, s)}\n\n💳 Прошёл месяц: время выставить счёт.`);
    }
  }

  return { MAX_CARS, activeOf, carCount, publicCard, forMe, tick };
}
