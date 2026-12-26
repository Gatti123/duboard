// Moving-out sales: one page with everything a person sells before leaving. Every thing is an ordinary listing
// (moderated, visible in the feed) that also belongs to the sale.
import { validLocation } from './taxonomy.js';
import { checkContent, isCarRental, LIMITS } from './rules.js';

const SALES_ON = process.env.SALES !== 'off'; // SALES=off in Railway hides the whole feature
const LIVE = ['approved', 'pending', 'sold'];

export function setupSales({ app, db, auth, wrap, PUBLIC_FIELDS }) {
  const count = async (id, statuses) => (await db.from('listings').select('id', { count: 'exact', head: true }).eq('sale_id', id).in('status', statuses)).count ?? 0;
  const active = async (uid) => {
    if (!SALES_ON) return null;
    const { data: s } = await db.from('sales').select('*').eq('owner_id', uid).is('ended_at', null).maybeSingle();
    return s ? { id: s.id, note: s.note, emirate: s.emirate, area: s.area, phone: s.phone, items: await count(s.id, LIVE) } : null;
  };
  // Things already used up: in this sale, and in all sales of this person over 24 hours (so a new sale does not reset the limit).
  const used = async (id, uid) => {
    const since = new Date(Date.now() - 864e5).toISOString();
    const [n, { count: day }] = await Promise.all([count(id, LIVE), db.from('listings').select('id', { count: 'exact', head: true }).eq('owner_id', uid).not('sale_id', 'is', null).gte('created_at', since)]);
    return Math.max(n, day ?? 0);
  };
  // Line on a listing page: "3 more things from this sale".
  const brief = async (id, exceptId) => {
    if (!SALES_ON) return null;
    const { data: s } = await db.from('sales').select('id,ended_at').eq('id', id).maybeSingle();
    if (!s || s.ended_at) return null;
    const { count: more } = await db.from('listings').select('id', { count: 'exact', head: true }).eq('sale_id', id).eq('status', 'approved').neq('id', exceptId);
    return more ? { id, more } : null;
  };

  function clean(b) {
    if (!validLocation(b?.emirate, b?.area)) return { error: 'location' };
    const note = String(b.note || '').trim().slice(0, 300) || null;
    const bad = isCarRental('other', note, '') ? 'rentcar' : checkContent(note);
    if (bad) return { error: bad };
    let phone = null;
    if (String(b.phone || '').trim()) {
      const d = String(b.phone).replace(/[\s\-().]/g, '').replace(/^00/, '+');
      phone = d.startsWith('+') ? d : `+${d}`;
      if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) return { error: 'phone' };
    }
    return { row: { note, phone, emirate: b.emirate, area: b.area } };
  }

  app.post('/api/sales', auth, wrap(async (req, res) => {
    if (!SALES_ON) return res.status(404).json({ error: 'not_found' });
    if (!req.user.accepted) return res.status(403).json({ error: 'terms' });
    if (!req.user.username) return res.status(400).json({ error: 'no_username' });
    const { row, error } = clean(req.body);
    if (error) return res.status(400).json({ error });
    const cur = await active(req.user.id);
    if (cur) return res.json({ id: cur.id, existed: true });
    const { data, error: e } = await db.from('sales').insert({ ...row, owner_id: req.user.id }).select('id').single();
    if (e) throw e;
    res.json({ id: data.id });
  }));

  app.patch('/api/sales/:id', auth, wrap(async (req, res) => {
    const { row, error } = clean(req.body);
    if (error) return res.status(400).json({ error });
    const { data } = await db.from('sales').update(row).eq('id', Number(req.params.id)).eq('owner_id', req.user.id).is('ended_at', null).select('id').maybeSingle();
    if (!data) return res.status(404).json({ error: 'not_found' });
    // the things are at the seller's place
    await db.from('listings').update({ emirate: row.emirate, area: row.area, phone: row.phone }).eq('sale_id', data.id).in('status', ['approved', 'pending', 'rejected']);
    res.json({ ok: true });
  }));

  // Sales to show in the feed: at least three things live.
  app.get('/api/sales', auth, wrap(async (_req, res) => {
    if (!SALES_ON) return res.json([]);
    const { data: rows } = await db.from('sales').select('id,emirate,area').is('ended_at', null).order('created_at', { ascending: false }).limit(40);
    if (!rows?.length) return res.json([]);
    const { data: items } = await db.from('listings').select('sale_id,photos').in('sale_id', rows.map((r) => r.id)).eq('status', 'approved').order('id').limit(800);
    const by = new Map();
    for (const l of items || []) by.set(l.sale_id, [...(by.get(l.sale_id) || []), l]);
    res.json(rows.map((r) => { const a = by.get(r.id) || []; return { ...r, count: a.length, photos: a.map((x) => x.photos?.[0]).filter(Boolean).slice(0, 3) }; }).filter((r) => r.count >= 3).slice(0, 10));
  }));

  app.get('/api/sales/:id', auth, wrap(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id)) return res.status(404).json({ error: 'not_found' });
    const { data: s } = await db.from('sales').select('*,users(username,first_name,is_banned)').eq('id', id).maybeSingle();
    if (!s || s.users?.is_banned) return res.status(404).json({ error: 'not_found' });
    const mine = s.owner_id === req.user.id;
    const { data: rows } = await db.from('listings').select(`${PUBLIC_FIELDS}${mine ? ',reject_reason' : ''}`).eq('sale_id', id).in('status', mine ? ['approved', 'pending', 'rejected', 'sold'] : s.ended_at ? ['sold'] : ['approved', 'sold']).order('id', { ascending: false }).limit(60);
    const rank = { rejected: 0, pending: 1, approved: 2, sold: 3 };
    res.json({
      id, mine, owner_id: s.owner_id, name: s.users?.first_name || s.users?.username || '', username: s.users?.username ?? null, ended: !!s.ended_at,
      note: s.note, emirate: s.emirate, area: s.area, phone: mine ? s.phone : undefined, max: LIMITS.saleItems,
      items: (rows || []).sort((a, b) => rank[a.status] - rank[b.status] || b.id - a.id),
    });
  }));

  // Closing a sale closes only its page: the things stay in the feed as ordinary listings.
  app.post('/api/sales/:id/end', auth, wrap(async (req, res) => {
    const { data: s } = await db.from('sales').update({ ended_at: new Date().toISOString() }).eq('id', Number(req.params.id)).eq('owner_id', req.user.id).is('ended_at', null).select('id').maybeSingle();
    if (!s) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
  }));

  return { active, used, brief, on: SALES_ON };
}
