const tg = window.Telegram?.WebApp;
const initData = tg?.initData || '';

async function req(path, opts = {}) {
  const headers = { 'x-init-data': initData, ...(opts.headers || {}) };
  if (opts.body && !(opts.body instanceof FormData)) {
    headers['content-type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  const r = await fetch(`/api${path}`, { ...opts, headers });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'error'), { code: data.error, field: data.field, status: r.status });
  return data;
}

export const api = {
  me: (start = '') => req(`/me${start ? `?start=${encodeURIComponent(start)}` : ''}`),
  accept: () => req('/me/accept', { method: 'POST' }),
  deleteMe: () => req('/me/delete', { method: 'POST' }),
  setLang: (lang) => req('/me/lang', { method: 'POST', body: { lang } }),
  listings: (p) => req(`/listings?${new URLSearchParams(p)}`),
  listing: (id) => req(`/listings/${id}`),
  similar: (id) => req(`/listings/${id}/similar`),
  create: (body) => req('/listings', { method: 'POST', body }),
  update: (id, body) => req(`/listings/${id}`, { method: 'PATCH', body }),
  remove: (id) => req(`/listings/${id}`, { method: 'DELETE' }),
  uploadPhotos: (files, thumbs = []) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('photos', f));
    thumbs.forEach((f) => fd.append('thumbs', f));
    return req('/photos', { method: 'POST', body: fd });
  },
  setStatus: (id, status, via) => req(`/listings/${id}/status`, { method: 'POST', body: { status, via } }),
  sales: () => req('/sales'),
  sale: (id) => req(`/sales/${id}`),
  saveSale: (body, id) => req(id ? `/sales/${id}` : '/sales', { method: id ? 'PATCH' : 'POST', body }),
  endSale: (id) => req(`/sales/${id}/end`, { method: 'POST' }),
  savePartner: (body) => req('/partner', { method: 'PATCH', body }),
  askPartner: (body) => req('/partner/request', { method: 'POST', body }),
  partners: () => req('/admin/partners'),
  addPartner: (body) => req('/admin/partners', { method: 'POST', body }),
  partnerDo: (id, action) => req(`/admin/partners/${id}/${action}`, { method: 'POST' }),
  toggleFav: (id) => req(`/favorites/${id}`, { method: 'POST' }),
  myListings: () => req('/my/listings'),
  myFavs: () => req('/my/favorites'),
  seller: (id) => req(`/sellers/${id}`),
  report: (id, reason) => req(`/listings/${id}/report`, { method: 'POST', body: { reason } }),
  contact: (id) => req(`/listings/${id}/contact`, { method: 'POST', body: {} }),
  translate: (id, to) => req(`/listings/${id}/translate?to=${to}`),
  shareCard: (id, blob, prepare) => {
    const fd = new FormData();
    fd.append('card', blob, 'card.jpg');
    if (prepare) fd.append('prepare', '1');
    return req(`/listings/${id}/share-card`, { method: 'POST', body: fd });
  },
  searches: () => req('/searches'),
  saveSearch: (params) => req('/searches', { method: 'POST', body: { params } }),
  deleteSearch: (id) => req(`/searches/${id}`, { method: 'DELETE' }),
  pending: () => req('/admin/pending'),
  topPromos: (params) => req('/promos/top?' + new URLSearchParams(params)),
  promoCatalog: (id) => req(`/promos/catalog/${id}`),
  promoInvoice: (body) => req('/promos/invoice', { method: 'POST', body }),
  adminPromos: () => req('/admin/promos'),
  addPromo: (body) => req('/admin/promo', { method: 'POST', body }),
  delPromo: (id) => req(`/admin/promo/${id}`, { method: 'DELETE' }),
  ban: (tgId) => req(`/admin/users/${tgId}/ban`, { method: 'POST' }),
  moderate: (id, action, reason, rev) => req(`/admin/${id}/${action}`, { method: 'POST', body: { reason, rev } }),
  adminStats: (days) => req(`/admin/stats?days=${days}`),
};
