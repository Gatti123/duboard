import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { Bot, InlineKeyboard } from 'grammy';
import { createClient } from '@supabase/supabase-js';
import { validateInitData } from './auth.js';
import { TAXONOMY, CATEGORY_MAP, LOCATIONS, LOCATION_MAP, RENTAL, validLocation, subOf, isVehicle, hasFields, isGoods, brandsOf, cleanAttrs, missingField, filterValid, priceLabel } from './taxonomy.js';
import { PRODUCTS, POOL_SIZE, TOP_EVERY, priceOf } from './promoCatalog.js';
import { cleanParams, sigOf, matchesSearch } from './searches.js';
import { PROFILE, COMMANDS } from './botProfile.js';
import { legalPage } from './legalPages.js';
import { termGroups } from './searchTerms.js';
import { checkContent, checkRentalContent, checkCategoryRules, isCarRental, textLang, LIMITS } from './rules.js';
import { setupPartners } from './partners.js';
import { setupSales } from './sales.js';

const {
  BOT_TOKEN, WEBAPP_URL, BOT_USERNAME, MINIAPP_SHORT_NAME,
  SUPABASE_URL, SUPABASE_SERVICE_KEY, ADMIN_IDS = '', MODERATOR_IDS = '', PORT = 3000,
  TG_API_ROOT = 'https://api.telegram.org', // only changed in tests or with a self-hosted Bot API server
  SUPPORT_USERNAME = '', ADS_USERNAME = '', // contacts shown in the welcome message, e.g. @duboard_support
} = process.env;

for (const [k, v] of Object.entries({ BOT_TOKEN, WEBAPP_URL, SUPABASE_URL, SUPABASE_SERVICE_KEY })) {
  if (!v) { console.error(`Missing env: ${k}`); process.exit(1); }
}

const idSet = (v) => new Set(v.split(',').map((s) => Number(s.trim())).filter(Boolean));
const admins = idSet(ADMIN_IDS);          // everything: moderation, bans, promotion, refunds, broadcast, statistics
const moderators = idSet(MODERATOR_IDS);  // only approve / reject
const staff = new Set([...admins, ...moderators]);
const bot = new Bot(BOT_TOKEN, { client: { apiRoot: TG_API_ROOT } });

// ---------- Errors -> message to the admins ----------
// The same error at most once in 30 minutes, 10 messages an hour in total. Secrets are cut out.
const errSeen = new Map(); // key -> { at, skipped }
let errSent = [];
async function reportError(where, e) {
  console.error(where, e);
  const now = Date.now();
  const msg = String(e?.description || e?.message || e).split(BOT_TOKEN).join('***').split(SUPABASE_SERVICE_KEY).join('***').replace(/\s+/g, ' ').slice(0, 400);
  const key = `${where}|${msg.replace(/\d+/g, '#')}`;
  const seen = errSeen.get(key);
  if (seen && now - seen.at < 30 * 60_000) { seen.skipped++; return; }
  errSent = errSent.filter((t) => now - t < 3600_000);
  if (errSent.length >= 10) return;
  errSent.push(now);
  if (errSeen.size > 200) errSeen.clear();
  errSeen.set(key, { at: now, skipped: 0 });
  const text = `🔧 Ошибка на сервере Duboard\n${where}\n${msg}${seen?.skipped ? `\nПовторялась ещё: ${seen.skipped}` : ''}`;
  await Promise.all([...admins].map((a) => bot.api.sendMessage(a, text, { link_preview_options: { is_disabled: true } }).catch(() => {})));
}
// Every failed database request is reported, even where the code goes on without its result.
async function dbFetch(url, init) {
  const u = new URL(String(url?.url || url));
  const what = `База: ${init?.method || 'GET'} ${u.pathname.replace(/^\/(rest|storage)\/v1/, '').replace(/\/(object\/listings)\/.*/, '/$1')}`;
  let r;
  try { r = await fetch(url, init); } catch (e) { reportError(what, e.cause?.code ? new Error(`нет связи (${e.cause.code})`) : e); throw e; }
  // 409 is a normal duplicate, 406 is "no such row"
  if (r.status >= 500 || (r.status >= 400 && u.pathname.startsWith('/rest/') && ![406, 409].includes(r.status))) {
    const t = await r.clone().text().catch(() => '');
    let m = t; try { m = JSON.parse(t).message || t; } catch { /* not json */ }
    reportError(what, new Error(`${r.status} ${m}`));
  }
  return r;
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false }, global: { fetch: dbFetch } });
for (const ev of ['uncaughtException', 'unhandledRejection']) {
  process.on(ev, async (e) => {
    await Promise.race([reportError('Сервер упал и перезапускается', e), new Promise((r) => setTimeout(r, 4000))]);
    process.exit(1);
  });
}


const CATEGORIES = TAXONOMY.map((c) => c.key);
const REMIND_DAYS = 14;               // ask the seller "still relevant?" after this many days
const ARCHIVE_AFTER_REMIND_DAYS = 4;  // archive if there was no answer
const REFRESH_DAYS = 14;              // a listing published again after this many days goes to the top of the feed
const MAX_SAVED_SEARCHES = 5;
const PHOTOS_PER_DAY = 60;
const PHOTOS_PER_DAY_BIG = 130;       // for a moving-out sale or a rental company
const RESERVE_DAYS = 3;               // a reservation is lifted by itself after this many days
const ORPHAN_HOURS = 24;              // uploaded photos that no listing uses are deleted after this time
const DAY = 24 * 3600 * 1000;
const T = {
  ru: {
    start: 'Duboard — доска объявлений Дубая 🇦🇪\n\nПокупайте, продавайте и находите услуги прямо в Telegram. Подать объявление можно бесплатно.\n\n🧪 Мы работаем в тестовом режиме. Если что-то не так или есть идея, напишите нам.',
    support: 'Вопросы и предложения', ads: 'Реклама и сотрудничество',
    open: 'Открыть Duboard',
    approved: (t) => `✅ Ваше объявление «${t}» опубликовано.`,
    rejected: (t, r) => `❌ Объявление «${t}» отклонено${r ? `: ${r}` : '.'}`,
    remind: (t) => `⏰ Объявление «${t}» всё ещё актуально?\n\nЕсли не ответить, через ${ARCHIVE_AFTER_REMIND_DAYS} дня оно уйдёт в архив.`,
    btnRenew: '✅ Актуально', btnSold: '💰 Продано', btnOff: '🗑 Снять',
    renewed: (t) => `✅ «${t}» продлено ещё на ${REMIND_DAYS} дней.`,
    soldDone: (t) => `💰 «${t}» отмечено как проданное. Поздравляем!`,
    offDone: (t) => `🗑 «${t}» снято с публикации.`,
    soldQ: 'Продали через Duboard?', soldY: 'Да, через Duboard', soldN: 'В другом месте', soldThx: 'Спасибо!',
    freed: (t) => `🔓 Бронь с «${t}» снята: прошло ${RESERVE_DAYS} дня. Объявление снова доступно всем.`,
    expired: (t) => `📦 Объявление «${t}» убрано в архив: не было ответа на напоминание. Вернуть его можно в приложении: Профиль → объявление → «Опубликовать снова».`,
    promoEnd: (t, v, c) => `📊 Продвижение «${t}» закончилось.\n\nНовых просмотров: ${v}, обратились к вам: ${c}.`, btnExtend: '⭐ Продлить',
    subHit: (t, price, place) => `🔔 Новое по вашей подписке:\n${t}\n${price}${place ? ` · 📍 ${place}` : ''}`,
    openAd: 'Открыть объявление',
  },
  en: {
    start: 'Duboard — Dubai classifieds 🇦🇪\n\nBuy, sell and find services right inside Telegram. Posting is free.\n\n🧪 We are in test mode. If something is off or you have an idea, write to us.',
    support: 'Questions and suggestions', ads: 'Advertising and partnerships',
    open: 'Open Duboard',
    approved: (t) => `✅ Your listing "${t}" is now live.`,
    rejected: (t, r) => `❌ Your listing "${t}" was rejected${r ? `: ${r}` : '.'}`,
    remind: (t) => `⏰ Is your listing "${t}" still available?\n\nIf you don't reply, it will be archived in ${ARCHIVE_AFTER_REMIND_DAYS} days.`,
    btnRenew: '✅ Still available', btnSold: '💰 Sold', btnOff: '🗑 Remove',
    renewed: (t) => `✅ "${t}" renewed for another ${REMIND_DAYS} days.`,
    soldDone: (t) => `💰 "${t}" marked as sold. Congratulations!`,
    offDone: (t) => `🗑 "${t}" has been unpublished.`,
    soldQ: 'Did you sell it through Duboard?', soldY: 'Yes, through Duboard', soldN: 'Somewhere else', soldThx: 'Thank you!',
    freed: (t) => `🔓 "${t}" is no longer reserved: ${RESERVE_DAYS} days have passed. Everyone can see it as available again.`,
    expired: (t) => `📦 Your listing "${t}" was archived because there was no reply to the reminder. You can bring it back in the app: Profile → listing → “Publish again”.`,
    promoEnd: (t, v, c) => `📊 The promotion of "${t}" has ended.\n\nDuring it: ${v} new views, ${c} people contacted you.`, btnExtend: '⭐ Extend',
    subHit: (t, price, place) => `🔔 New match for your saved search:\n${t}\n${price}${place ? ` · 📍 ${place}` : ''}`,
    openAd: 'Open listing',
  },
};

// ---------- Bot ----------
const handle = (v) => String(v || '').trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\//, '');
function welcome(lang, payload, isPrivate) {
  const L = T[lang];
  const sup = handle(SUPPORT_USERNAME), ads = handle(ADS_USERNAME);
  const lines = [L.start];
  if (sup || ads) lines.push('');
  if (sup) lines.push(`💬 ${L.support}: @${sup}`);
  if (ads) lines.push(`📢 ${L.ads}: @${ads}`);
  const url = payload ? `${WEBAPP_URL}?startapp=${encodeURIComponent(payload)}` : WEBAPP_URL;
  const kb = new InlineKeyboard();
  // web_app buttons only work in private chats; groups get a plain t.me link
  if (isPrivate || !BOT_USERNAME) kb.webApp(L.open, url);
  else kb.url(L.open, `https://t.me/${BOT_USERNAME}${MINIAPP_SHORT_NAME ? `/${MINIAPP_SHORT_NAME}` : ''}`);
  if (sup) kb.row().url(`💬 ${lang === 'ru' ? 'Поддержка' : 'Support'}`, `https://t.me/${sup}`);
  if (ads) (sup ? kb : kb.row()).url(`📢 ${lang === 'ru' ? 'Реклама' : 'Advertising'}`, `https://t.me/${ads}`);
  return { text: lines.join('\n'), kb };
}
bot.command('start', async (ctx) => {
  const lang = ctx.from?.language_code?.startsWith('ru') ? 'ru' : 'en';
  const w = welcome(lang, ctx.match, ctx.chat?.type === 'private');
  await ctx.reply(w.text, { reply_markup: w.kb });
});
bot.command('help', async (ctx) => {
  const lang = ctx.from?.language_code?.startsWith('ru') ? 'ru' : 'en';
  const w = welcome(lang, '', ctx.chat?.type === 'private');
  await ctx.reply(w.text, { reply_markup: w.kb });
});
// News on/off. Messages about the person's own listings and alerts are not affected.
const newsKb = (lang) => new InlineKeyboard().text(lang === 'ru' ? 'Включить новости' : 'Turn news on', 'news_on');
bot.command('stop', async (ctx) => {
  if (ctx.chat?.type !== 'private') return;
  const lang = await userLang(ctx.from.id, ctx.from.language_code);
  const { error } = await db.from('users').update({ no_broadcast: true }).eq('tg_id', ctx.from.id);
  if (error) return ctx.reply(lang === 'ru' ? 'Не получилось, попробуйте позже.' : 'That did not work, please try later.');
  await ctx.reply(lang === 'ru'
    ? 'Новости Duboard отключены. Сообщения о ваших объявлениях и подписках продолжат приходить.\n\nУдалить подписки можно в приложении: Профиль → Подписки. Там же, внизу, можно удалить аккаунт.'
    : 'Duboard news is off. You will still get messages about your own listings and alerts.\n\nYou can remove alerts in the app: Profile → Alerts. Account deletion is at the bottom of the same screen.', { reply_markup: newsKb(lang) });
});
bot.callbackQuery('news_on', async (ctx) => {
  const lang = await userLang(ctx.from.id, ctx.from.language_code);
  const { error } = await db.from('users').update({ no_broadcast: false }).eq('tg_id', ctx.from.id);
  await ctx.answerCallbackQuery({ text: error ? 'Error' : lang === 'ru' ? 'Новости включены' : 'News is on' });
  if (!error) await ctx.editMessageReplyMarkup().catch(() => {});
});
const siteUrl = (p) => `${String(WEBAPP_URL).replace(/\/+$/, '')}${p}`;
bot.command('privacy', async (ctx) => {
  const lang = await userLang(ctx.from?.id, ctx.from?.language_code);
  await ctx.reply(lang === 'ru' ? 'Какие данные мы храним и по каким правилам работает Duboard:' : 'What data we keep and the rules of Duboard:', {
    reply_markup: new InlineKeyboard().url(lang === 'ru' ? 'Конфиденциальность' : 'Privacy Policy', siteUrl(`/privacy?lang=${lang}`)).row().url(lang === 'ru' ? 'Условия' : 'Terms of Use', siteUrl(`/terms?lang=${lang}`)),
  });
});
// Admin: /setup writes the bot's description, "about" text and command list in both languages.
bot.command('setup', async (ctx) => {
  if (!ctx.from || !admins.has(ctx.from.id) || ctx.chat?.type !== 'private') return;
  try {
    // no language code = everyone whose app is not in Russian
    for (const [lang, opt] of [['en', {}], ['ru', { language_code: 'ru' }]]) {
      await bot.api.setMyDescription(PROFILE[lang].description, opt);
      await bot.api.setMyShortDescription(PROFILE[lang].about, opt);
      await bot.api.setMyCommands(COMMANDS[lang].map(([command, description]) => ({ command, description })), opt);
    }
    await ctx.reply(`Готово: описание, «О боте» и команды обновлены на русском и английском.\n\nСсылка для BotFather (Privacy Policy):\n${siteUrl('/privacy')}`, { link_preview_options: { is_disabled: true } });
  } catch (e) { await ctx.reply(`Не получилось: ${e.description || e.message}`); }
});
bot.catch((e) => reportError('Бот', e.error || e));
// ---------- Broadcast (admins only) ----------
// /broadcast [ru|en|all] text   -> preview with Send / Cancel buttons
const pendingBroadcast = new Map(); // adminId -> { text, lang }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
bot.command('broadcast', async (ctx) => {
  if (!admins.has(ctx.from?.id) || ctx.chat?.type !== 'private') return;
  let rest = (ctx.match || '').trim();
  let lang = 'all';
  const m = rest.match(/^(ru|en|all)\s+/i);
  if (m) { lang = m[1].toLowerCase(); rest = rest.slice(m[0].length).trim(); }
  if (!rest) return ctx.reply('Usage: /broadcast [ru|en|all] text\nExample: /broadcast ru Новые категории уже в приложении!');
  let q = db.from('users').select('tg_id', { count: 'exact', head: true }).eq('is_banned', false).eq('no_broadcast', false);
  if (lang !== 'all') q = q.eq('lang', lang);
  const { count } = await q;
  rest += `\n\n${lang === 'ru' ? 'Отключить новости: /stop' : lang === 'en' ? 'Turn off news: /stop' : 'Отключить новости / Turn off news: /stop'}`;
  pendingBroadcast.set(ctx.from.id, { text: rest, lang });
  await ctx.reply(`Preview (${lang}, ~${count ?? '?'} recipients):\n\n${rest}`, {
    reply_markup: new InlineKeyboard().text('✅ Send', 'bc_send').text('✖ Cancel', 'bc_cancel'),
  });
});
bot.callbackQuery('bc_cancel', async (ctx) => {
  pendingBroadcast.delete(ctx.from.id);
  await ctx.answerCallbackQuery({ text: 'Cancelled' });
  await ctx.editMessageReplyMarkup().catch(() => {});
});
bot.callbackQuery('bc_send', async (ctx) => {
  if (!admins.has(ctx.from.id)) return ctx.answerCallbackQuery();
  const job = pendingBroadcast.get(ctx.from.id);
  if (!job) return ctx.answerCallbackQuery({ text: 'Nothing to send' });
  pendingBroadcast.delete(ctx.from.id);
  await ctx.answerCallbackQuery({ text: 'Sending…' });
  await ctx.editMessageReplyMarkup().catch(() => {});
  let sent = 0, failed = 0, last = 0;
  const page = 500;
  const kb = new InlineKeyboard().webApp(job.lang === 'ru' ? 'Открыть Duboard' : 'Open Duboard', WEBAPP_URL);
  for (;;) {
    let q = db.from('users').select('tg_id').eq('is_banned', false).eq('no_broadcast', false).gt('tg_id', last).order('tg_id').limit(page);
    if (job.lang !== 'all') q = q.eq('lang', job.lang);
    const { data } = await q;
    if (!data?.length) break;
    for (const u of data) {
      try { await bot.api.sendMessage(u.tg_id, job.text, { reply_markup: kb }); sent++; }
      catch (e) {
        if (e.error_code === 429) { await sleep(((e.parameters?.retry_after) || 5) * 1000); try { await bot.api.sendMessage(u.tg_id, job.text, { reply_markup: kb }); sent++; } catch { failed++; } }
        else failed++; // blocked the bot / deactivated
      }
      await sleep(50); // ~20 msg/s, under Telegram's ~30/s limit
    }
    last = data[data.length - 1].tg_id;
  }
  await bot.api.sendMessage(ctx.from.id, `Broadcast done: ${sent} delivered, ${failed} failed.`);
});


async function notify(tgId, lang, text, extra) {
  try { await bot.api.sendMessage(tgId, text, extra); return true; } catch (e) { console.warn('notify failed', tgId, e.description || e.message); return false; }
}
// The language chosen in the app; for people who never opened it, the language of their Telegram.
const userLang = async (tgId, code) => {
  const { data } = await db.from('users').select('lang').eq('tg_id', tgId).maybeSingle();
  if (!data && code) return code.startsWith('ru') ? 'ru' : 'en';
  return data?.lang === 'ru' ? 'ru' : 'en';
};
const placeName = (l, lang) => {
  const e = LOCATION_MAP[l.emirate];
  const ar = e?.areas.find((x) => x.key === l.area);
  return [ar?.[lang], e?.[lang]].filter(Boolean).join(', ');
};

// "Still relevant?" buttons under the reminder message.
bot.callbackQuery(/^rel:(\d+):(renew|sold|off)$/, async (ctx) => {
  const id = Number(ctx.match[1]);
  const act = ctx.match[2];
  const lang = await userLang(ctx.from.id);
  const tt = T[lang];
  const patch = act === 'renew' ? { renewed_at: new Date().toISOString(), reminded_at: null } : { status: act === 'sold' ? 'sold' : 'archived' };
  const { data } = await db.from('listings').update(patch).eq('id', id).eq('owner_id', ctx.from.id).eq('status', 'approved').select('title').maybeSingle();
  if (!data) { await ctx.answerCallbackQuery(); return ctx.editMessageReplyMarkup().catch(() => {}); }
  await ctx.answerCallbackQuery();
  const text = act === 'renew' ? tt.renewed(data.title) : act === 'sold' ? tt.soldDone(data.title) : tt.offDone(data.title);
  const ask = act === 'sold';
  await ctx.editMessageText(ask ? `${text}\n\n${tt.soldQ}` : text, ask ? { reply_markup: new InlineKeyboard().text(tt.soldY, `via:${id}:duboard`).row().text(tt.soldN, `via:${id}:other`) } : {}).catch(() => {});
});
// "Did you sell it through Duboard?"
bot.callbackQuery(/^via:(\d+):(duboard|other)$/, async (ctx) => {
  const tt = T[await userLang(ctx.from.id)];
  const { data } = await db.from('listings').update({ sold_via: ctx.match[2] }).eq('id', Number(ctx.match[1])).eq('owner_id', ctx.from.id).eq('status', 'sold').select('title').maybeSingle();
  await ctx.answerCallbackQuery({ text: tt.soldThx });
  if (data) await ctx.editMessageText(`${tt.soldDone(data.title)}\n\n${tt.soldThx}`).catch(() => {});
  else await ctx.editMessageReplyMarkup().catch(() => {});
});

// ---------- API ----------
const app = express();
app.use(express.json({ limit: '100kb' }));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 5 } });

async function auth(req, res, next) {
  const u = validateInitData(req.get('x-init-data'), BOT_TOKEN);
  if (!u) return res.status(401).json({ error: 'unauthorized' });
  const lang = u.language_code?.startsWith('ru') ? 'ru' : 'en';
  let existing;
  try {
    const r = await db.from('users').select('*').eq('tg_id', u.id).maybeSingle();
    if (r.error) throw r.error;
    existing = r.data;
  } catch { return res.status(503).json({ error: 'server' }); } // already reported by dbFetch
  if (existing?.is_banned) return res.status(403).json({ error: 'banned' });
  if (!existing) {
    await db.from('users').insert({ tg_id: u.id, username: u.username ?? null, first_name: u.first_name ?? null, lang });
  } else if (existing.username !== (u.username ?? null)) {
    await db.from('users').update({ username: u.username ?? null }).eq('tg_id', u.id);
  }
  req.user = { id: u.id, username: u.username, lang: existing?.lang ?? lang, isAdmin: admins.has(u.id), isStaff: staff.has(u.id), isNew: !existing, accepted: !!existing?.accepted_terms_at };
  next();
}
const adminOnly = (req, res, next) => (req.user.isAdmin ? next() : res.status(403).json({ error: 'forbidden' }));
const staffOnly = (req, res, next) => (req.user.isStaff ? next() : res.status(403).json({ error: 'forbidden' }));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  // database errors were already reported by dbFetch
  if (e && 'details' in e && 'hint' in e) console.error(req.method, req.path, e.message);
  else reportError(`${req.method} ${req.route?.path || req.path}`, e);
  if (!res.headersSent) res.status(500).json({ error: 'server' }); });

const PUBLIC_FIELDS = 'id,title,description,price,category,subcategory,condition,brand,year,mileage,lang,photos,created_at,approved_at,views,status,owner_id,emirate,area,attrs,sale_id,reserved_at';

app.get('/api/me', auth, wrap(async (req, res) => {
  // where a new user came from: src_<name> in the link, or a shared listing / seller page
  if (req.user.isNew) {
    const sp = String(req.query.start || '');
    const src = /^src_([a-z0-9_-]{1,40})$/i.exec(sp)?.[1]?.toLowerCase() ?? (/^(listing|seller|sale)_\d+$/.test(sp) ? 'share' : null);
    if (src) await db.from('users').update({ source: src }).eq('tg_id', req.user.id).is('source', null);
  }
  const [{ data: favs }, rental, sale] = await Promise.all([
    db.from('favorites').select('listing_id').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(1000),
    partners.forMe(req.user), sales.active(req.user.id),
  ]);
  res.json({ rental, sale, saleOn: sales.on, topEvery: TOP_EVERY, saleMax: LIMITS.saleItems, id: req.user.id, favs: (favs || []).map((f) => f.listing_id), lang: req.user.lang, isAdmin: req.user.isAdmin, isStaff: req.user.isStaff, accepted: req.user.accepted, taxonomy: TAXONOMY, locations: LOCATIONS, limits: { photos: 5 }, botUsername: BOT_USERNAME, shortName: MINIAPP_SHORT_NAME, support: handle(SUPPORT_USERNAME) });
}));

// Consent to Terms and Privacy Policy (recorded with a timestamp).
app.post('/api/me/accept', auth, wrap(async (req, res) => {
  await db.from('users').update({ accepted_terms_at: new Date().toISOString() }).eq('tg_id', req.user.id);
  res.json({ ok: true });
}));

// Delete the account and all personal data: listings, favorites, reports, photos.
app.post('/api/me/delete', auth, wrap(async (req, res) => {
  const id = req.user.id;
  const { data: files } = await db.storage.from('listings').list(String(id), { limit: 1000 });
  if (files?.length) await db.storage.from('listings').remove(files.map((f) => `${id}/${f.name}`));
  const { data: cards } = await db.storage.from('listings').list(`cards/${id}`, { limit: 1000 });
  if (cards?.length) await db.storage.from('listings').remove(cards.map((f) => `cards/${id}/${f.name}`));
  await db.from('users').delete().eq('tg_id', id);
  res.json({ ok: true });
}));

app.post('/api/me/lang', auth, wrap(async (req, res) => {
  const lang = req.body?.lang === 'ru' ? 'ru' : 'en';
  await db.from('users').update({ lang }).eq('tg_id', req.user.id);
  res.json({ ok: true });
}));

// Ids of live listings that match the text, null when there is nothing to search for.
async function searchIds(q) {
  const groups = termGroups(q);
  if (!groups.length) return null;
  let { data: found, error } = await db.rpc('search_listings', { p_groups: groups });
  if (!error && !found.length) ({ data: found, error } = await db.rpc('search_listings', { p_groups: termGroups(q, true) }));
  if (error) throw error;
  return found.map((x) => x.id);
}

// Filters shared by the ordinary feed and the car-rental section.
function applyFilters(query, p) {
  const { category, sub, brand, condition, price_min, price_max, year_min, year_max, mileage_max, lang, emirate, area } = p;
  const num = (v) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  if (category && CATEGORIES.includes(category)) {
    query = query.eq('category', category);
    if (sub && CATEGORY_MAP[category].subs.some((x) => x.key === sub)) query = query.eq('subcategory', sub);
    // category-specific fields: a_<key>=value (e.g. a_specs=gcc, a_model=land)
    const cat = CATEGORY_MAP[category];
    if (cat.fields && (cat.fieldsAll || !sub || isVehicle(cat, sub))) {
      for (const f of cat.fields) {
        const v = p[`a_${f.key}`];
        if (!v || !filterValid(f, v)) continue;
        if (f.type === 'text') query = query.ilike(`attrs->>${f.key}`, `%${String(v).slice(0, 40).replace(/[%,()_]/g, ' ')}%`);
        else if (f.type === 'multi') query = query.contains('attrs', { [f.key]: [v] });
        else query = query.eq(`attrs->>${f.key}`, v);
      }
    }
  }
  if (brand) query = query.eq('brand', String(brand).slice(0, 40));
  if (condition === 'new' || condition === 'used') query = query.eq('condition', condition);
  if (num(price_min) !== null) query = query.gte('price', num(price_min));
  if (num(price_max) !== null) query = query.lte('price', num(price_max));
  if (num(year_min) !== null) query = query.gte('year', num(year_min));
  if (num(year_max) !== null) query = query.lte('year', num(year_max));
  if (num(mileage_max) !== null) query = query.lte('mileage', num(mileage_max));
  if (lang === 'ru' || lang === 'en') query = query.eq('lang', lang);
  if (emirate && LOCATION_MAP[emirate]) {
    query = query.eq('emirate', emirate);
    if (area && validLocation(emirate, area)) query = query.eq('area', area);
  }
  return query;
}

// Car rental: companies take turns, so nobody owns the top. The order changes every hour.
// Place and language filters are ignored: the cars are delivered and there are few companies.
async function rentalFeed(p, found, off, lim) {
  const { lang: _l, emirate: _e, area: _a, ...rest } = p;
  let q = applyFilters(db.from('listings').select(PUBLIC_FIELDS).eq('status', 'approved'), rest).order('feed_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).limit(400);
  if (found) q = q.in('id', found);
  const { data, error } = await q;
  if (error) throw error;
  const val = { price_asc: (l) => Number(l.price), price_desc: (l) => -Number(l.price), month_asc: (l) => l.attrs?.price_month ?? null, year_desc: (l) => -l.year }[p.sort];
  if (val) return data.filter((l) => val(l) !== null).sort((x, y) => val(x) - val(y) || y.id - x.id).slice(off, off + lim);
  const hour = Math.floor(Date.now() / 3600_000);
  const byOwner = new Map();
  for (const l of data) byOwner.set(l.owner_id, [...(byOwner.get(l.owner_id) || []), l]);
  const seat = (id) => crypto.createHash('sha1').update(`${id}:${hour}`).digest('hex');
  const queues = [...byOwner].sort((x, y) => (seat(x[0]) < seat(y[0]) ? -1 : 1)).map((x) => x[1]);
  const out = [];
  for (let i = 0; queues.some((x) => i < x.length); i++) for (const x of queues) if (i < x.length) out.push(x[i]);
  return out.slice(off, off + lim);
}

app.get('/api/listings', auth, wrap(async (req, res) => {
  const { category, q, sort, offset = 0, limit = 20 } = req.query;
  const lim = Math.min(Number(limit) || 20, 50);
  const off = Math.max(Number(offset) || 0, 0);
  const found = await searchIds(q);
  if (found && !found.length) return res.json([]);
  if (category === RENTAL) return res.json(await rentalFeed(req.query, found, off, lim));
  let query = applyFilters(db.from('listings').select(PUBLIC_FIELDS).eq('status', 'approved'), req.query);
  if (!category && !found) query = query.neq('category', RENTAL); // rental cars live in their own section and in search
  if (sort === 'price_asc') query = query.not('price', 'is', null).order('price', { ascending: true }).order('id', { ascending: false });
  else if (sort === 'price_desc') query = query.not('price', 'is', null).order('price', { ascending: false }).order('id', { ascending: false });
  else if (sort === 'old') query = query.order('approved_at', { ascending: true }).order('id', { ascending: true });
  else if (sort === 'year_asc') query = query.not('year', 'is', null).order('year', { ascending: true }).order('id', { ascending: false });
  else if (sort === 'mileage_desc') query = query.not('mileage', 'is', null).order('mileage', { ascending: false }).order('id', { ascending: false });
  else if (sort === 'year_desc') query = query.not('year', 'is', null).order('year', { ascending: false }).order('id', { ascending: false });
  else if (sort === 'mileage_asc') query = query.not('mileage', 'is', null).order('mileage', { ascending: true }).order('id', { ascending: false });
  else query = query.order('feed_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false });
  if (found) query = query.in('id', found);
  const { data, error } = await query.range(off, off + lim - 1);
  if (error) throw error;
  res.json(await markHighlights(data));
}));

// ---- Promotions: paid "top" listings and highlighted cards ----
const nowIso = () => new Date().toISOString();

// Adds hl:true to rows that have an active highlight. Never breaks the feed if the table is missing.
async function markHighlights(rows) {
  if (!rows?.length) return rows;
  const t = nowIso();
  const { data, error } = await db.from('promotions').select('listing_id').eq('kind', 'highlight').is('paused_at', null).lte('starts_at', t).gt('ends_at', t).in('listing_id', rows.map((r) => r.id));
  if (error || !data?.length) return rows;
  const hl = new Set(data.map((x) => x.listing_id));
  return rows.map((r) => (hl.has(r.id) ? { ...r, hl: true } : r));
}

// Which tops belong in the current view. The listing itself must fit every filter that is on (matchesSearch),
// so a suit never shows above cars. On top of that:
//   all      - anywhere it fits            cat  - only when its category is open
//   area     - only when its area is open  area_cat (old) - both
function topShows(pr, l, view) {
  if (!matchesSearch(l, view)) return false;
  if (pr.scope === 'cat') return !!view.category;
  if (pr.scope === 'area') return !!view.area;
  if (pr.scope === 'area_cat') return !!view.area && !!view.category;
  return pr.scope === 'all';
}

app.get('/api/promos/top', auth, wrap(async (req, res) => {
  const view = cleanParams(req.query);
  if (view.category === RENTAL) return res.json([]); // companies there are equal
  const t = nowIso();
  const { data, error } = await db.from('promotions')
    .select(`listing_id,scope,listings!inner(${PUBLIC_FIELDS})`)
    .eq('kind', 'top').is('paused_at', null).lte('starts_at', t).gt('ends_at', t).eq('listings.status', 'approved');
  if (error) return res.json([]); // promotions are optional: never break the feed
  const seen = new Set();
  const pool = [];
  for (const pr of data || []) {
    const l = pr.listings;
    if (!l || seen.has(l.id) || !topShows(pr, l, view)) continue;
    seen.add(l.id); pool.push({ ...l, top: true });
  }
  // a new random order every time: over many views everyone gets the same share
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  res.json(await markHighlights(pool.slice(0, 40)));
}));

// Trust badges are switched off for now; set to true to bring them back.
const SHOW_BADGES = false;

// Seller trust data: counts + badges computed from the listing history.
async function sellerStats(ownerId) {
  const { data: rows } = await db.from('listings').select('id,status,approved_at').eq('owner_id', ownerId).in('status', ['approved', 'sold', 'archived']).not('approved_at', 'is', null);
  const list = rows || [];
  const sold = list.filter((x) => x.status === 'sold').length;
  const active = list.filter((x) => x.status === 'approved').length;
  let reports = 0;
  if (list.length) {
    const { count } = await db.from('reports').select('id', { count: 'exact', head: true }).in('listing_id', list.map((x) => x.id));
    reports = count || 0;
  }
  const badges = [];
  if (SHOW_BADGES && list.length >= 3 && reports < 2) badges.push('verified');
  if (SHOW_BADGES && sold >= 5) badges.push('top');
  return { total: list.length, sold, active, badges };
}

app.get('/api/sellers/:id', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id)) return res.status(404).json({ error: 'not_found' });
  const { data: u } = await db.from('users').select('tg_id,username,first_name,created_at,is_banned').eq('tg_id', id).maybeSingle();
  if (!u || u.is_banned) return res.status(404).json({ error: 'not_found' });
  const [stats, partner] = await Promise.all([sellerStats(id), partners.publicCard(id)]);
  const { data: listings } = await db.from('listings').select(PUBLIC_FIELDS).eq('owner_id', id).eq('status', 'approved').order('approved_at', { ascending: false }).limit(50);
  res.json({ partner, id: u.tg_id, name: u.first_name || u.username || '', username: u.username, since: u.created_at, sold: stats.sold, active: stats.active, badges: stats.badges, listings: listings || [] });
}));

app.get('/api/listings/:id', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { data } = await db.from('listings').select(PUBLIC_FIELDS + ',reject_reason,phone').eq('id', id).maybeSingle();
  if (!data) return res.status(404).json({ error: 'not_found' });
  const mine = data.owner_id === req.user.id;
  if (data.status !== 'approved' && data.status !== 'sold' && !mine && !req.user.isStaff) return res.status(404).json({ error: 'not_found' });
  const { data: owner } = await db.from('users').select('username').eq('tg_id', data.owner_id).maybeSingle();
  const { data: fav } = await db.from('favorites').select('listing_id').eq('user_id', req.user.id).eq('listing_id', id).maybeSingle();
  if (!mine && data.status === 'approved') db.rpc('bump_view', { p_listing: id, p_user: req.user.id }).then(() => {}, () => {});
  const seller = mine ? null : await sellerStats(data.owner_id);
  const [partner, sale] = await Promise.all([
    data.category === RENTAL ? partners.publicCard(data.owner_id) : null,
    data.sale_id ? sales.brief(data.sale_id, id) : null,
  ]);
  // Owner-only stats: how many people saved the listing and tapped "write to seller".
  let stats = null;
  if (mine) {
    const [{ count: favs }, { count: contacts }] = await Promise.all([
      db.from('favorites').select('listing_id', { count: 'exact', head: true }).eq('listing_id', id),
      db.from('listing_contacts').select('listing_id', { count: 'exact', head: true }).eq('listing_id', id),
    ]);
    stats = { views: data.views, favs: favs ?? 0, contacts: contacts ?? 0 };
  }
  res.json({ ...data, partner, sale, ownerUsername: owner?.username ?? null, mine, favorite: !!fav, ownerBadges: seller?.badges ?? [], stats });
}));

// Similar listings: same category (and subcategory), scored by brand / place / price closeness.
app.get('/api/listings/:id/similar', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { data: base } = await db.from('listings').select('id,category,subcategory,brand,price,emirate,area,status').eq('id', id).maybeSingle();
  if (!base) return res.json([]);
  let q = db.from('listings').select(PUBLIC_FIELDS).eq('status', 'approved').eq('category', base.category).neq('id', id)
    .order('approved_at', { ascending: false }).limit(40);
  if (base.subcategory) q = q.eq('subcategory', base.subcategory);
  const { data } = await q;
  const score = (x) => {
    let n = 0;
    if (base.brand && x.brand === base.brand) n += 3;
    if (base.emirate && x.emirate === base.emirate) n += 1;
    if (base.area && x.area === base.area) n += 2;
    if (base.price && x.price && x.price >= base.price * 0.5 && x.price <= base.price * 1.5) n += 2;
    return n;
  };
  const out = (data || []).map((x, i) => ({ x, s: score(x), i })).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, 8).map((o) => o.x);
  res.json(out);
}));

// Only photos this user uploaded through /api/photos: <public bucket url>/<user id>/<uuid>.<ext>
const PHOTO_BASE = db.storage.from('listings').getPublicUrl('').data.publicUrl.replace(/\/?$/, '/');
const ownPhoto = (u, uid) => typeof u === 'string' && u.startsWith(`${PHOTO_BASE}${uid}/`) && /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(u.slice(`${PHOTO_BASE}${uid}/`.length));
const claimPhotos = async (urls) => {
  const paths = urls.filter((u) => u.startsWith(PHOTO_BASE)).map((u) => u.slice(PHOTO_BASE.length));
  if (paths.length) await db.from('photo_uploads').update({ claimed_at: new Date().toISOString() }).in('path', paths);
};

const partners = setupPartners({ app, db, auth, adminOnly, wrap, notify, userLang, admins, webappUrl: WEBAPP_URL, ownPhoto, claimPhotos });
const sales = setupSales({ app, db, auth, wrap, PUBLIC_FIELDS });

app.post('/api/photos', auth, upload.fields([{ name: 'photos', maxCount: 5 }, { name: 'thumbs', maxCount: 5 }]), wrap(async (req, res) => {
  const photos = req.files?.photos || [];
  const thumbs = req.files?.thumbs || [];
  const since = new Date(Date.now() - DAY).toISOString();
  const { count: today } = await db.from('photo_uploads').select('path', { count: 'exact', head: true }).eq('user_id', req.user.id).gte('created_at', since);
  const big = (today ?? 0) + photos.length > PHOTOS_PER_DAY && ((await sales.active(req.user.id)) || (await partners.activeOf(req.user.id)));
  if (!req.user.isAdmin && (today ?? 0) + photos.length > (big ? PHOTOS_PER_DAY_BIG : PHOTOS_PER_DAY)) return res.status(429).json({ error: 'photo_limit' });
  const urls = [];
  for (let i = 0; i < photos.length; i++) {
    const f = photos[i];
    if (!/^image\/(jpeg|png|webp)$/.test(f.mimetype)) return res.status(400).json({ error: 'bad_image' });
    const ext = f.mimetype === 'image/png' ? 'png' : f.mimetype === 'image/webp' ? 'webp' : 'jpg';
    const base = `${req.user.id}/${crypto.randomUUID()}`;
    await db.from('photo_uploads').insert({ path: `${base}.${ext}`, user_id: req.user.id });
    const { error } = await db.storage.from('listings').upload(`${base}.${ext}`, f.buffer, { contentType: f.mimetype });
    if (error) throw error;
    // Optional feed thumbnail stored as <base>_t.jpg (clients fall back to the full photo if it is missing).
    const th = thumbs.length === photos.length ? thumbs[i] : null;
    if (th && th.mimetype === 'image/jpeg' && th.size <= 300 * 1024) {
      const { error: te } = await db.storage.from('listings').upload(`${base}_t.jpg`, th.buffer, { contentType: 'image/jpeg' });
      if (te) console.warn('thumb upload failed', te.message);
    }
    urls.push(db.storage.from('listings').getPublicUrl(`${base}.${ext}`).data.publicUrl);
  }
  res.json({ urls });
}));

// Shared validation for create and edit. Returns { error } or { title, description, p, lang, category, emirate, area, extra }.
function validateListing(body, user) {
  const { title, description = '', price, category, subcategory, condition, brand, year, mileage, emirate, area, attrs, photos = [] } = body || {};
  if (!CATEGORIES.includes(category)) return { error: 'category' };
  const cat = CATEGORY_MAP[category];
  const rental = category === RENTAL;
  if (!rental && (typeof title !== 'string' || title.trim().length < 3 || title.length > 100)) return { error: 'title' };
  if (cat.subs.length && !cat.subs.some((x) => x.key === subcategory)) return { error: 'subcategory' };
  const noPlace = rental && !emirate && !area; // a rental company may leave its place empty
  if (!noPlace && !validLocation(emirate, area)) return { error: 'location' };
  if (!user.username) return { error: 'no_username' }; // buyers contact via @username
  // optional phone: keep digits, expect international format (+971...)
  let phone = null;
  const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  if (rawPhone) {
    const digits = rawPhone.replace(/[\s\-().]/g, '').replace(/^00/, '+');
    const norm = digits.startsWith('+') ? digits : `+${digits}`;
    if (!/^\+[1-9][0-9]{7,14}$/.test(norm)) return { error: 'phone' };
    phone = norm;
  }
  const p = price === '' || price == null ? null : Number(price);
  if (p != null && (!Number.isFinite(p) || p < 0 || p > 1e9)) return { error: 'price' };

  // extra fields, only those the category supports
  const extra = { subcategory: cat.subs.length ? subcategory : null, condition: null, brand: null, year: null, mileage: null, attrs: {} };
  const veh = isVehicle(cat, subcategory);
  if (cat.condition && (condition === 'new' || condition === 'used')) extra.condition = condition;
  const brandList = brandsOf(cat, subcategory);
  if (brandList && brand && brandList.includes(brand)) extra.brand = brand;
  if (hasFields(cat, subcategory)) extra.attrs = cleanAttrs(cat, attrs);
  if (cat.year && (veh || cat.fieldsAll) && year !== '' && year != null) {
    const y = Number(year);
    if (!Number.isInteger(y) || y < 1950 || y > new Date().getFullYear() + 1) return { error: 'year' };
    extra.year = y;
  }
  if (cat.mileage && veh && mileage !== '' && mileage != null) {
    const m = Number(mileage);
    if (!Number.isInteger(m) || m < 0 || m > 2_000_000) return { error: 'mileage' };
    extra.mileage = m;
  }

  const miss = missingField(cat, extra.attrs);
  if (miss) return { error: 'field', field: miss };
  if (extra.attrs.salary_to != null && p && extra.attrs.salary_to <= p) delete extra.attrs.salary_to;
  // rental cars are named by the form fields, so all of them look the same way
  if (rental && (!p || !extra.brand || !extra.year)) return { error: 'field', field: !p ? 'price' : !extra.brand ? 'brand' : 'year' };
  const name = rental ? [extra.brand === 'Other' ? '' : extra.brand, extra.attrs.model, extra.year].filter(Boolean).join(' ') : title.trim();
  const lang = textLang(name, description, body.lang ?? user.lang);

  // anti-spam: content rules
  const texts = [name, description, ...(cat.fields || []).filter((f) => f.type === 'text').map((f) => extra.attrs[f.key])];
  if (isCarRental(category, name, description)) return { error: 'rentcar' };
  const bad = (rental ? checkRentalContent : checkContent)(...texts) || checkCategoryRules(category, ...texts);
  if (bad) return { error: bad };
  return { title: name, description: String(description).slice(0, 2000), p, phone, lang, category, emirate: noPlace ? null : emirate, area: noPlace ? null : area, extra, photos };
}

// Listings that count towards the everyday limits: not from a sale, not rental cars.
const ordinary = (uid) => db.from('listings').select('id', { count: 'exact', head: true }).eq('owner_id', uid).is('sale_id', null).neq('category', RENTAL);

// A listing may belong to a moving-out sale (place and phone come from the sale) or to a rental company.
// Returns { body, sale?, partner? } or { error, status }.
async function sourceOf(req, old = null) {
  const body = { ...(req.body || {}) };
  if (body.category === RENTAL) {
    const partner = await partners.activeOf(req.user.id);
    if (!partner) return { error: 'partner_only', status: 403 };
    if (!old && (await partners.carCount(req.user.id)) >= partners.MAX_CARS) return { error: 'cars_limit', status: 429 };
    return { partner, body: { ...body, emirate: partner.emirate || '', area: partner.area || '', phone: partner.phone || '' } };
  }
  if (old?.category === RENTAL) return { error: 'partner_only', status: 403 }; // a rental car stays a rental car
  if (!old && body.sale_id) {
    const sale = await sales.active(req.user.id);
    if (!sale || sale.id !== Number(body.sale_id)) return { error: 'sale_ended', status: 409 };
    if (!isGoods(body.category)) return { error: 'sale_goods', status: 400 };
    if ((await sales.used(sale.id, req.user.id)) >= LIMITS.saleItems) return { error: 'sale_limit', status: 429 };
    return { sale, body: { ...body, emirate: sale.emirate, area: sale.area, phone: sale.phone || '' } };
  }
  return { body };
}

app.post('/api/listings', auth, wrap(async (req, res) => {
  if (!req.user.accepted) return res.status(403).json({ error: 'terms' });
  const from = await sourceOf(req);
  if (from.error) return res.status(from.status).json({ error: from.error });
  const v = validateListing(from.body, req.user);
  if (v.error) return res.status(400).json({ error: v.error, field: v.field });
  const { title, description, p, phone, lang, category, emirate, area, extra } = v;
  const photos = v.photos;
  // anti-spam: limits (admins are exempt; sales and rental companies have their own limits, checked in sourceOf)
  if (!req.user.isAdmin && !from.sale && !from.partner) {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count: day } = await ordinary(req.user.id).gte('created_at', since);
    if ((day ?? 0) >= LIMITS.perDay) return res.status(429).json({ error: 'daily_limit' });
    const { count: pend } = await ordinary(req.user.id).eq('status', 'pending');
    if ((pend ?? 0) >= LIMITS.pendingMax) return res.status(429).json({ error: 'pending_limit' });
  }
  if (!req.user.isAdmin && !from.partner) { // a company may have two equal cars
    const { data: dup } = await db.from('listings').select('id').eq('owner_id', req.user.id).eq('title', title.trim()).in('status', ['pending', 'approved']).limit(1);
    if (dup?.length) return res.status(409).json({ error: 'duplicate' });
  }

  const photoList = (Array.isArray(photos) ? photos : []).filter((u) => ownPhoto(u, req.user.id)).slice(0, 5);
  const { data, error } = await db.from('listings').insert({
    owner_id: req.user.id, title, description,
    price: p, phone, category, lang, emirate, area, photos: photoList, ...extra, sale_id: from.sale?.id ?? null,
  }).select('id').single();
  if (error) throw error;
  await claimPhotos(photoList);
  sendToStaff(data.id, from.sale ? '📦 Распродажа, новая вещь' : from.partner ? `🔑 Аренда авто, ${from.partner.name}` : '🆕 Новое объявление');
  res.json({ id: data.id });
}));

// Storage object paths (<owner>/<uuid>.<ext> and its _t.jpg thumb) behind a list of public photo URLs.
// Files outside the owner's folder are never touched.
const storagePaths = (urls, owner) => urls.flatMap((u) => {
  const m = String(u).match(/\/listings\/(.+)$/);
  if (!m) return [];
  const path = decodeURIComponent(m[1]);
  if (!path.startsWith(`${owner}/`) || path.includes('..')) return [];
  return [path, path.replace(/\.[a-z]+$/i, '_t.jpg')];
});

// Edit own listing. Text/photo/category changes send it back to moderation; price/location/details do not.
app.patch('/api/listings/:id', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { data: old } = await db.from('listings').select('*').eq('id', id).eq('owner_id', req.user.id).maybeSingle();
  if (!old) return res.status(404).json({ error: 'not_found' });
  if (!['approved', 'pending', 'rejected'].includes(old.status)) return res.status(400).json({ error: 'not_editable' });
  const from = await sourceOf(req, old);
  if (from.error) return res.status(from.status).json({ error: from.error });
  const v = validateListing(from.body, req.user);
  if (v.error) return res.status(400).json({ error: v.error, field: v.field });
  const photoList = (Array.isArray(v.photos) ? v.photos : [])
    .filter((u) => typeof u === 'string' && (old.photos.includes(u) || ownPhoto(u, req.user.id))).slice(0, 5);
  const changedPhotos = photoList.length !== old.photos.length || photoList.some((u, i) => u !== old.photos[i]);
  const review = old.status !== 'approved'
    || v.title !== old.title || v.description !== old.description
    || v.category !== old.category || v.extra.subcategory !== old.subcategory || changedPhotos
    || (v.phone ?? null) !== (old.phone ?? null);
  const status = old.status === 'approved' && !review ? 'approved' : 'pending';
  const { error } = await db.from('listings').update({
    title: v.title, description: v.description, price: v.p, phone: v.phone, category: v.category, lang: v.lang,
    emirate: v.emirate, area: v.area, photos: photoList, ...v.extra, reserved_at: isGoods(v.category) ? old.reserved_at : null,
    status, reject_reason: status === 'pending' ? null : old.reject_reason,
  }).eq('id', id).eq('owner_id', req.user.id);
  if (error) throw error;
  await claimPhotos(photoList);
  const dropped = old.photos.filter((u) => !photoList.includes(u));
  if (dropped.length) db.storage.from('listings').remove(storagePaths(dropped, req.user.id)).then(() => {}, () => {});
  if (status === 'pending' && old.status !== 'pending') sendToStaff(id, '✏️ Объявление изменено');
  res.json({ ok: true, status });
}));

// Delete own listing (not while it is live: unpublish first).
app.delete('/api/listings/:id', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { data: old } = await db.from('listings').select('id,status,photos').eq('id', id).eq('owner_id', req.user.id).maybeSingle();
  if (!old) return res.status(404).json({ error: 'not_found' });
  if (old.status === 'approved') return res.status(400).json({ error: 'unpublish_first' });
  const { error } = await db.from('listings').delete().eq('id', id).eq('owner_id', req.user.id);
  if (error) throw error;
  if (old.photos?.length) db.storage.from('listings').remove(storagePaths(old.photos, req.user.id)).then(() => {}, () => {});
  res.json({ ok: true });
}));

// sold / archived: take a live listing down. renew: "still relevant". republish: sold or archived -> moderation again.
app.post('/api/listings/:id/status', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status;
  const mine = (patch, from) => db.from('listings').update(patch).eq('id', id).eq('owner_id', req.user.id).in('status', from).select('id');
  let r;
  if (status === 'sold') {
    r = await mine({ status }, ['approved']);
    // saved separately: the database clears the old answer when the status changes
    if (r.data?.length && ['duboard', 'other'].includes(req.body?.via)) r = await mine({ sold_via: req.body.via }, ['sold']);
  } else if (status === 'archived') r = await mine({ status }, ['approved']);
  else if (status === 'reserve' || status === 'unreserve') {
    const { data: l } = await db.from('listings').select('category').eq('id', id).maybeSingle();
    if (!l || !isGoods(l.category)) return res.status(400).json({ error: 'status' });
    r = await mine({ reserved_at: status === 'reserve' ? new Date().toISOString() : null }, ['approved']);
  }
  else if (status === 'renew') r = await mine({ renewed_at: new Date().toISOString(), reminded_at: null }, ['approved']);
  else if (status === 'republish') {
    if (!req.user.username) return res.status(400).json({ error: 'no_username' });
    const { data: l } = await db.from('listings').select('category').eq('id', id).eq('owner_id', req.user.id).maybeSingle();
    if (l?.category === RENTAL) {
      if (!(await partners.activeOf(req.user.id))) return res.status(403).json({ error: 'partner_only' });
      if ((await partners.carCount(req.user.id)) >= partners.MAX_CARS) return res.status(429).json({ error: 'cars_limit' });
    } else {
      const { count } = await ordinary(req.user.id).eq('status', 'pending');
      if (!req.user.isAdmin && (count ?? 0) >= LIMITS.pendingMax) return res.status(429).json({ error: 'pending_limit' });
    }
    r = await mine({ status: 'pending', reject_reason: null }, ['sold', 'archived']);
    if (r.data?.length) sendToStaff(id, '♻️ Публикуют снова');
  } else return res.status(400).json({ error: 'status' });
  if (r.error) throw r.error;
  if (!r.data?.length) return res.status(409).json({ error: 'status_changed' });
  res.json({ ok: true });
}));

app.post('/api/favorites/:id', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { data } = await db.from('favorites').select('listing_id').eq('user_id', req.user.id).eq('listing_id', id).maybeSingle();
  if (data) await db.from('favorites').delete().eq('user_id', req.user.id).eq('listing_id', id);
  else await db.from('favorites').insert({ user_id: req.user.id, listing_id: id });
  res.json({ favorite: !data });
}));

app.get('/api/my/listings', auth, wrap(async (req, res) => {
  const { data } = await db.from('listings').select(PUBLIC_FIELDS + ',reject_reason,reminded_at').eq('owner_id', req.user.id).order('created_at', { ascending: false });
  res.json(data);
}));

app.get('/api/my/favorites', auth, wrap(async (req, res) => {
  const { data: favs } = await db.from('favorites').select('listing_id').eq('user_id', req.user.id).order('created_at', { ascending: false });
  const ids = (favs || []).map((f) => f.listing_id);
  if (!ids.length) return res.json([]);
  const { data } = await db.from('listings').select(PUBLIC_FIELDS).in('id', ids).in('status', ['approved', 'sold']);
  const rank = new Map(ids.map((x, i) => [x, i]));
  // newest favourites first, sold ones at the end
  res.json((data || []).sort((a, b) => (a.status === 'sold') - (b.status === 'sold') || rank.get(a.id) - rank.get(b.id)));
}));

// Counts one contact ("write to seller" or "copy phone") per user per listing (shown to the owner only).
app.post('/api/listings/:id/contact', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id)) return res.status(404).json({ error: 'not_found' });
  const { data: l } = await db.from('listings').select('owner_id,status').eq('id', id).maybeSingle();
  if (!l || l.status !== 'approved' || l.owner_id === req.user.id) return res.json({ ok: true });
  await db.from('listing_contacts').upsert({ listing_id: id, user_id: req.user.id }, { onConflict: 'listing_id,user_id', ignoreDuplicates: true });
  res.json({ ok: true });
}));

const REPORT_REASONS = {
  scam: { ru: 'Мошенничество', en: 'Scam' },
  prohibited: { ru: 'Запрещённый товар или услуга', en: 'Prohibited item or service' },
  wrong: { ru: 'Неверная категория или цена', en: 'Wrong category or price' },
  gone: { ru: 'Неактуально', en: 'No longer available' },
  other: { ru: 'Другое', en: 'Other' },
};
app.post('/api/listings/:id/report', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id)) return res.status(404).json({ error: 'not_found' });
  const reason = Object.hasOwn(REPORT_REASONS, req.body?.reason) ? req.body.reason : 'other';
  // one report per user per listing (unique constraint); duplicates are ignored
  const { data: added } = await db.from('reports').upsert(
    { listing_id: id, reporter_id: req.user.id, reason },
    { onConflict: 'listing_id,reporter_id', ignoreDuplicates: true },
  ).select('id');
  const { count } = await db.from('reports').select('id', { count: 'exact', head: true }).eq('listing_id', id).is('resolved_at', null);
  const { data: lst } = await db.from('listings').select('title').eq('id', id).maybeSingle();
  if (added?.length && reason === 'scam' && lst) {
    // scam reports reach the admins right away, other reasons only when the threshold is hit
    for (const a of staff) notify(a, 'ru', `🚩 Жалоба «${REPORT_REASONS.scam.ru}»: «${lst.title}» (#${id}), всего жалоб: ${count}`);
  }
  if ((count ?? 0) >= LIMITS.reportsToHide) {
    // send back to moderation until an admin looks at it
    const { data } = await db.from('listings').update({ status: 'pending' }).eq('id', id).eq('status', 'approved').select('title').maybeSingle();
    if (data) sendToStaff(id, `🚩 Снято с публикации, жалоб: ${count}`);
  }
  res.json({ ok: true });
}));

// ---- Translation (cached) ----
// Uses Google's public web endpoint (no key). It is unofficial and can change or rate-limit,
// so failures are reported to the client instead of being retried; swap this function for the Claude API if needed.
async function machineTranslate(text, to) {
  if (!text.trim()) return '';
  const body = new URLSearchParams({ client: 'gtx', sl: 'auto', tl: to, dt: 't', q: text });
  const r = await fetch('https://translate.googleapis.com/translate_a/single', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`translate http ${r.status}`);
  const j = await r.json();
  const out = Array.isArray(j?.[0]) ? j[0].map((x) => x?.[0] || '').join('') : '';
  if (!out) throw new Error('translate empty');
  return out;
}
const tlHits = new Map(); // user id -> timestamps, simple in-memory limiter
function tlAllowed(uid) {
  const now = Date.now();
  const arr = (tlHits.get(uid) || []).filter((x) => now - x < 60_000);
  if (arr.length >= 20) { tlHits.set(uid, arr); return false; }
  arr.push(now); tlHits.set(uid, arr);
  return true;
}
app.get('/api/listings/:id/translate', auth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const to = req.query.to === 'ru' ? 'ru' : 'en';
  const { data: l } = await db.from('listings').select('title,description,status,owner_id,lang').eq('id', id).maybeSingle();
  if (!l || (l.status !== 'approved' && l.owner_id !== req.user.id && !req.user.isStaff)) return res.status(404).json({ error: 'not_found' });
  if (l.lang === to) return res.json({ title: l.title, description: l.description || '', cached: true });
  const hash = crypto.createHash('sha1').update(`${l.title}\n${l.description || ''}`).digest('hex');
  const { data: c } = await db.from('listing_translations').select('title,description,src_hash').eq('listing_id', id).eq('to_lang', to).maybeSingle();
  if (c && c.src_hash === hash) return res.json({ title: c.title, description: c.description, cached: true });
  if (!tlAllowed(req.user.id)) return res.status(429).json({ error: 'translate_limit' });
  let title; let description;
  try {
    [title, description] = await Promise.all([machineTranslate(l.title, to), machineTranslate(l.description || '', to)]);
  } catch (e) {
    console.warn('translate failed', e.message);
    return res.status(502).json({ error: 'translate_failed' });
  }
  await db.from('listing_translations').upsert({ listing_id: id, to_lang: to, src_hash: hash, title, description }, { onConflict: 'listing_id,to_lang' });
  res.json({ title, description, cached: false });
}));

// ---- Share card ----
// The client draws the card on a canvas (system fonts, so Cyrillic always renders) and uploads the JPEG here.
// We keep the newest card per user and listing in storage under cards/. With prepare=1 we also save a
// "prepared inline message" (photo + open-the-listing button) so the client can call Telegram's shareMessage,
// which lets the user pick any chat to send the card to.
async function tgCall(method, payload) {
  const r = await fetch(`${TG_API_ROOT}/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.description || `telegram http ${r.status}`);
  return j.result;
}
app.post('/api/listings/:id/share-card', auth, upload.single('card'), wrap(async (req, res) => {
  const id = Number(req.params.id);
  const f = req.file;
  if (!Number.isSafeInteger(id) || !f || f.mimetype !== 'image/jpeg' || f.size > 1_500_000) return res.status(400).json({ error: 'bad_image' });
  const { data: l } = await db.from('listings').select('title,price,category,attrs,emirate,area,status,lang').eq('id', id).maybeSingle();
  if (!l || l.status !== 'approved') return res.status(404).json({ error: 'not_found' });
  // keep only the newest card per user and listing
  const { data: old } = await db.storage.from('listings').list(`cards/${req.user.id}`, { limit: 1000, search: `${id}_` });
  const stale = (old || []).filter((x) => x.name.startsWith(`${id}_`)).map((x) => `cards/${req.user.id}/${x.name}`);
  if (stale.length) await db.storage.from('listings').remove(stale);
  const key = `cards/${req.user.id}/${id}_${Date.now()}.jpg`;
  const { error } = await db.storage.from('listings').upload(key, f.buffer, { contentType: 'image/jpeg' });
  if (error) throw error;
  const url = db.storage.from('listings').getPublicUrl(key).data.publicUrl;
  let preparedId = null;
  if (req.body?.prepare === '1') {
    const link = BOT_USERNAME && MINIAPP_SHORT_NAME
      ? `https://t.me/${BOT_USERNAME}/${MINIAPP_SHORT_NAME}?startapp=listing_${id}`
      : `https://t.me/${BOT_USERNAME}?start=listing_${id}`;
    const place = placeName(l, l.lang);
    const caption = [l.title, `${priceLabel(l, l.lang)}${place ? ` · 📍 ${place}` : ''}`].join('\n');
    try {
      const r = await tgCall('savePreparedInlineMessage', {
        user_id: req.user.id,
        result: {
          type: 'photo', id: crypto.randomUUID().slice(0, 16), photo_url: url, thumbnail_url: url,
          title: l.title.slice(0, 64), caption: caption.slice(0, 1000),
          reply_markup: { inline_keyboard: [[{ text: T[l.lang].openAd, url: link }]] },
        },
        allow_user_chats: true, allow_bot_chats: true, allow_group_chats: true, allow_channel_chats: true,
      });
      preparedId = r.id;
    } catch (e) { console.warn('prepared message failed', e.message); }
  }
  res.json({ url, preparedId });
}));

// ---- Admin ----
app.get('/api/admin/pending', auth, staffOnly, wrap(async (req, res) => {
  const { data } = await db.from('listings').select(PUBLIC_FIELDS).eq('status', 'pending').order('created_at');
  res.json((data || []).map((l) => ({ ...l, rev: revOf(l) })));
}));

// Ban an author: blocks the account and removes all of their live/pending listings.
app.post('/api/admin/users/:tgId/ban', auth, adminOnly, wrap(async (req, res) => {
  const tgId = Number(req.params.tgId);
  if (staff.has(tgId)) return res.status(400).json({ error: 'cannot_ban_admin' });
  await db.from('users').update({ is_banned: true }).eq('tg_id', tgId);
  await db.from('partners').update({ stopped_at: new Date().toISOString() }).eq('owner_id', tgId).is('stopped_at', null);
  await db.from('listings').update({ status: 'archived' }).eq('owner_id', tgId).in('status', ['pending', 'approved']);
  res.json({ ok: true });
}));

// Fingerprint of what the moderator saw: if the seller edits the text meanwhile, the old buttons stop working.
const revOf = (l) => crypto.createHash('sha1').update(JSON.stringify([l.title, l.description, l.photos, l.category, l.subcategory, Number(l.price ?? -1), l.category === RENTAL ? l.attrs : 0])).digest('hex').slice(0, 8);

// Approve or reject. from: statuses it may act on. Returns { listing } or { error: 'not_found' | 'done' | 'changed' }.
async function moderate(id, action, { reason = '', rev = null, from = ['pending'] } = {}) {
  const { data: old } = await db.from('listings').select(PUBLIC_FIELDS + ',feed_at').eq('id', id).maybeSingle();
  if (!old) return { error: 'not_found' };
  if (!from.includes(old.status)) return { error: 'done' };
  if (rev && rev !== revOf(old)) return { error: 'changed' };
  const now = new Date().toISOString();
  let patch = { status: 'rejected', reject_reason: String(reason || '').slice(0, 300) || null };
  if (action === 'approve') {
    patch = { status: 'approved', renewed_at: now, reminded_at: null, reject_reason: null };
    // an edit keeps the old place in the feed; new and long-forgotten listings start at the top
    if (!old.approved_at || !old.feed_at || Date.now() - new Date(old.feed_at).getTime() > REFRESH_DAYS * DAY) Object.assign(patch, { approved_at: now, feed_at: now });
  }
  const { data, error } = await db.from('listings').update(patch).eq('id', id).eq('status', old.status).select(PUBLIC_FIELDS + ',reject_reason').maybeSingle();
  if (error) throw error;
  if (!data) return { error: 'done' };
  if (action === 'approve') await db.from('reports').update({ resolved_at: now }).eq('listing_id', id).is('resolved_at', null);
  const l = await userLang(data.owner_id);
  notify(data.owner_id, l, action === 'approve' ? T[l].approved(data.title) : T[l].rejected(data.title, data.reject_reason),
    { reply_markup: new InlineKeyboard().webApp(T[l].openAd, `${WEBAPP_URL}?startapp=listing_${id}`) });
  if (action === 'approve' && !old.approved_at) notifySubscribers(data).catch((e) => console.warn('subscribers', e.message));
  return { listing: data };
}

// ---- Moderation inside the bot ----
const REJECT_REASONS = [
  { btn: 'Плохие или чужие фото', ru: 'Замените фото: нужны чёткие снимки вашего товара', en: 'Please replace the photos: we need clear pictures of your own item' },
  { btn: 'Не та категория', ru: 'Неверная категория', en: 'Wrong category' },
  { btn: 'Нет описания', ru: 'Добавьте подробное описание', en: 'Please add a detailed description' },
  { btn: 'Подозрительная цена', ru: 'Проверьте цену: она похожа на ошибку', en: 'Please check the price: it looks like a mistake' },
  { btn: 'Дубликат', ru: 'Такое объявление уже есть', en: 'This listing already exists' },
  { btn: 'Запрещено правилами', ru: 'Такие товары и услуги запрещены правилами Duboard', en: 'Duboard rules do not allow this item or service' },
];
const modKb = (l) => new InlineKeyboard()
  .text('✅ Одобрить', `mod:ok:${l.id}:${revOf(l)}`).text('❌ Отклонить', `mod:no:${l.id}:${revOf(l)}`).row()
  .webApp('Открыть в приложении', `${WEBAPP_URL}?startapp=listing_${l.id}`);
// Extra fields as text lines for the moderator.
function attrLines(l, lang) {
  return (CATEGORY_MAP[l.category]?.fields || []).filter((f) => !f.hidden || l.category === RENTAL).flatMap((f) => {
    const v = l.attrs?.[f.key];
    if (v === undefined || v === null) return [];
    const name = (k) => f.options?.find((o) => o.key === k)?.[lang] ?? k;
    return [`${f[lang]}: ${Array.isArray(v) ? v.map(name).join(', ') : name(v)}`];
  });
}
function modText(l, head) {
  const cat = CATEGORY_MAP[l.category];
  const sub = cat && subOf(cat, l.subcategory);
  return [
    `${head} #${l.id}`, '', l.title, priceLabel(l, 'ru'),
    [cat?.ru, sub?.ru, l.brand, l.year].filter(Boolean).join(' · '), placeName(l, 'ru'), attrLines(l, 'ru').join('\n'),
    l.description ? `\n${l.description}` : '\n(без описания)', `\nФото: ${l.photos.length}`,
  ].filter(Boolean).join('\n').slice(0, 4000);
}
async function sendCard(chatId, l, head) {
  try {
    if (l.photos.length > 1) await bot.api.sendMediaGroup(chatId, l.photos.map((media) => ({ type: 'photo', media })));
    else if (l.photos.length) await bot.api.sendPhoto(chatId, l.photos[0]);
  } catch (e) { console.warn('moderation photos', e.description || e.message); }
  await notify(chatId, 'ru', modText(l, head), { reply_markup: modKb(l), link_preview_options: { is_disabled: true } });
}
async function sendToStaff(id, head) {
  try {
    const { data: l } = await db.from('listings').select(PUBLIC_FIELDS).eq('id', id).maybeSingle();
    if (l) for (const a of staff) await sendCard(a, l, head);
  } catch (e) { console.warn('sendToStaff', e.message); }
}
bot.callbackQuery(/^mod:(ok|no|back|r\d):(\d+):([0-9a-f]{8})$/, async (ctx) => {
  if (!staff.has(ctx.from.id)) return ctx.answerCallbackQuery();
  const [, act, idStr, rev] = ctx.match;
  const id = Number(idStr);
  const { data: l } = await db.from('listings').select(PUBLIC_FIELDS).eq('id', id).maybeSingle();
  const close = async (note) => {
    await ctx.answerCallbackQuery({ text: note }).catch(() => {});
    await ctx.editMessageText(`${ctx.callbackQuery.message?.text || `#${id}`}\n\n${note}`.slice(0, 4096), { link_preview_options: { is_disabled: true } }).catch(() => {});
  };
  if (!l) return close('Объявление удалено');
  if (l.status !== 'pending') return close('Уже обработано');
  if (revOf(l) !== rev) { await close('Продавец изменил объявление, ниже новая версия'); return sendCard(ctx.from.id, l, '✏️ Новая версия'); }
  if (act === 'no') {
    const kb = new InlineKeyboard();
    REJECT_REASONS.forEach((r, i) => kb.text(r.btn, `mod:r${i}:${id}:${rev}`).row());
    kb.text('← Назад', `mod:back:${id}:${rev}`);
    await ctx.answerCallbackQuery();
    return ctx.editMessageReplyMarkup({ reply_markup: kb }).catch(() => {});
  }
  if (act === 'back') { await ctx.answerCallbackQuery(); return ctx.editMessageReplyMarkup({ reply_markup: modKb(l) }).catch(() => {}); }
  const why = act === 'ok' ? null : REJECT_REASONS[Number(act.slice(1))];
  if (act !== 'ok' && !why) return ctx.answerCallbackQuery();
  const r = await moderate(id, act === 'ok' ? 'approve' : 'reject', { rev, reason: why?.[await userLang(l.owner_id)] });
  const who = ctx.from.first_name || ctx.from.id;
  return close(r.error ? 'Уже обработано' : act === 'ok' ? `✅ Одобрено (${who})` : `❌ Отклонено (${who}): ${why.btn}`);
});

app.get('/api/admin/stats', auth, adminOnly, wrap(async (req, res) => {
  const days = [1, 7, 30].includes(Number(req.query.days)) ? Number(req.query.days) : 7;
  const { data, error } = await db.rpc('admin_stats', { p_days: days });
  if (error) throw error;
  res.json(data);
}));

app.post('/api/admin/:id/:action', auth, staffOnly, wrap(async (req, res) => {
  const { action } = req.params;
  if (!['approve', 'reject'].includes(action)) return res.status(400).json({ error: 'action' });
  // a live listing can also be taken down from its page
  const from = action === 'reject' ? ['pending', 'approved'] : ['pending'];
  const r = await moderate(Number(req.params.id), action, { reason: req.body?.reason, rev: req.body?.rev || null, from });
  if (r.error) return res.status(r.error === 'not_found' ? 404 : 409).json({ error: r.error === 'changed' ? 'listing_changed' : r.error === 'done' ? 'status_changed' : 'not_found' });
  res.json({ ok: true });
}));

// ---- Paid promotion with Telegram Stars ----
const topZoneFilter = (q, l, scope) => {
  q = q.eq('scope', scope);
  if (scope === 'cat' || scope === 'area_cat') q = q.eq('category', l.category);
  if (scope === 'area' || scope === 'area_cat') q = q.eq('emirate', l.emirate).eq('area', l.area);
  return q;
};

// Is there room for this listing in the top zone? (an already running promo of the same listing may always be extended)
async function topZoneFull(l, scope) {
  const t = nowIso();
  const base = () => db.from('promotions').select('listing_id', { count: 'exact' }).eq('kind', 'top').is('paused_at', null).lte('starts_at', t).gt('ends_at', t);
  const { data, count } = await topZoneFilter(base(), l, scope);
  if ((data || []).some((x) => x.listing_id === l.id)) return false;
  return (count ?? 0) >= POOL_SIZE;
}

// What can this listing buy right now?
async function catalogFor(l) {
  const out = [];
  if (l.category === RENTAL) return out; // rental companies are equal, nothing is sold inside their section
  for (const [key, p] of Object.entries(PRODUCTS)) {
    let reason = null;
    if (p.scope === 'area' && !(l.emirate && l.area)) reason = 'no_area';
    else if (['top', 'kit'].includes(p.kind) && (await topZoneFull(l, p.scope))) reason = 'full';
    out.push({ key, kind: p.kind, scope: p.scope, bumps: p.bumps?.length || 0, available: !reason, reason, durations: Object.entries(p.prices).map(([d, stars]) => ({ days: Number(d), stars })) });
  }
  return out;
}

const myLiveListing = async (id, userId) => {
  const { data } = await db.from('listings').select('id,title,owner_id,status,emirate,area,category').eq('id', id).eq('owner_id', userId).maybeSingle();
  return data && data.status === 'approved' ? data : null;
};

app.get('/api/promos/catalog/:id', auth, wrap(async (req, res) => {
  const l = await myLiveListing(Number(req.params.id), req.user.id);
  if (!l) return res.status(404).json({ error: 'not_found' });
  res.json({ products: await catalogFor(l) });
}));

app.post('/api/promos/invoice', auth, wrap(async (req, res) => {
  const { listing_id, product } = req.body || {};
  const days = Number(req.body?.days);
  const price = priceOf(product, days);
  if (!price) return res.status(400).json({ error: 'promo_params' });
  const l = await myLiveListing(Number(listing_id), req.user.id);
  if (!l) return res.status(404).json({ error: 'promo_not_live' });
  const cat = (await catalogFor(l)).find((x) => x.key === product);
  if (!cat) return res.status(400).json({ error: 'promo_params' });
  if (!cat.available) return res.status(409).json({ error: cat.reason === 'no_area' ? 'promo_no_area' : 'promo_full' });
  const lang = req.user.lang === 'ru' ? 'ru' : 'en';
  const names = { ru: { bump: 'Поднять в ленте', highlight: 'Выделение', top_area: 'Топ в районе', top_cat: 'Топ в категории', top_all: 'Топ везде', fast: 'Продать быстрее' }, en: { bump: 'Move to the top', highlight: 'Highlight', top_area: 'Top in the area', top_cat: 'Top in the category', top_all: 'Top everywhere', fast: 'Sell faster' } };
  const title = (product === 'bump' ? names[lang].bump : `${names[lang][product]} · ${days} ${lang === 'ru' ? 'дн.' : 'd'}`).slice(0, 32);
  const desc = `${l.title}`.slice(0, 120);
  const link = await bot.api.createInvoiceLink(title, desc, `promo:${l.id}:${product}:${days}`, '', 'XTR', [{ label: title, amount: price }]);
  res.json({ link, stars: price });
}));

const parsePromoPayload = (p) => {
  const m = /^promo:(\d+):([a-z_]+):(\d+)$/.exec(p || '');
  return m ? { listingId: Number(m[1]), product: m[2], days: Number(m[3]) } : null;
};

bot.on('pre_checkout_query', async (ctx) => {
  const q = ctx.preCheckoutQuery;
  const pl = parsePromoPayload(q.invoice_payload);
  const fail = (msg) => ctx.answerPreCheckoutQuery(false, msg).catch(() => {});
  if (!pl || q.currency !== 'XTR') return fail('Invalid order');
  try {
    const price = priceOf(pl.product, pl.days);
    const l = await myLiveListing(pl.listingId, q.from.id);
    if (!price || price !== q.total_amount) return fail('Price changed, please try again');
    if (!l) return fail('The listing is no longer published');
    const cat = (await catalogFor(l)).find((x) => x.key === pl.product);
    if (!cat?.available) return fail(cat?.reason === 'full' ? 'No free places in this zone' : 'This option is not available for the listing');
    await ctx.answerPreCheckoutQuery(true);
  } catch (e) { console.warn('pre_checkout', e.message); await fail('Please try again'); }
});

bot.on('message:successful_payment', async (ctx) => {
  const pay = ctx.message.successful_payment;
  const uid = ctx.from.id;
  const lang = await userLang(uid);
  const pl = parsePromoPayload(pay.invoice_payload);
  const refund = async (why) => {
    try { await bot.api.refundStarPayment(uid, pay.telegram_payment_charge_id); } catch (e) { reportError(`ВОЗВРАТ НЕ ПРОШЁЛ: пользователь ${uid}, ${pay.total_amount}★, платёж ${pay.telegram_payment_charge_id}`, e); }
    ctx.reply(lang === 'ru' ? `Не удалось включить продвижение (${why}). Звёзды возвращены.` : `Could not enable the promotion (${why}). Your Stars were refunded.`).catch(() => {});
    for (const a of admins) notify(a, 'ru', `⚠️ Платёж ${pay.total_amount}★ от ${uid} возвращён автоматически: ${why}`);
  };
  try {
    const { data: dup } = await db.from('promo_payments').select('id').eq('charge_id', pay.telegram_payment_charge_id).maybeSingle();
    if (dup) return; // Telegram redelivered the update
    const p = pl && PRODUCTS[pl.product];
    const l = pl && await myLiveListing(pl.listingId, uid);
    if (!p || !l) return refund('listing not available');
    const ids = [];
    if (p.kind === 'bump') {
      const { error: be } = await db.from('listings').update({ feed_at: nowIso() }).eq('id', l.id).eq('status', 'approved');
      if (be) throw be;
    } else ids.push(...(await activatePromo(l, p.kind === 'kit' ? 'top' : p.kind, p.scope, pl.days, uid)).ids);
    if (p.bundleHighlight) ids.push(...(await activatePromo(l, 'highlight', 'all', pl.days, uid)).ids);
    if (p.bumps) {
      const { error: be } = await db.from('scheduled_bumps').insert(p.bumps.map((d) => ({ listing_id: l.id, charge_id: pay.telegram_payment_charge_id, run_at: new Date(Date.now() + d * DAY).toISOString() })));
      if (be) throw be;
    }
    const { data: rec } = await db.from('promo_payments').insert({ charge_id: pay.telegram_payment_charge_id, user_id: uid, listing_id: l.id, product: pl.product, days: pl.days, stars: pay.total_amount, promo_ids: ids }).select('id').single();
    ctx.reply(lang === 'ru'
      ? p.kind === 'bump' ? `⬆️ Готово! «${l.title}» снова вверху ленты. Спасибо!\nВопросы по оплате: /paysupport` : `⭐ Готово! Продвижение «${l.title}» включено на ${pl.days} дн. Спасибо!\nВопросы по оплате: /paysupport`
      : p.kind === 'bump' ? `⬆️ Done! “${l.title}” is back at the top of the feed. Thank you!\nPayment questions: /paysupport` : `⭐ Done! “${l.title}” is promoted for ${pl.days} day(s). Thank you!\nPayment questions: /paysupport`).catch(() => {});
    for (const a of admins) notify(a, 'ru', `💰 ${pay.total_amount}★ · ${pl.product} · ${pl.days} дн. · «${l.title}» (#${l.id})\nВозврат: /refund ${rec?.id ?? '?'}`);
  } catch (e) {
    reportError('Оплата продвижения', e);
    await refund('error');
  }
});

bot.command('paysupport', async (ctx) => {
  const lang = await userLang(ctx.from?.id, ctx.from?.language_code);
  const sup = handle(SUPPORT_USERNAME);
  const where = sup ? `@${sup}` : lang === 'ru' ? 'прямо сюда, в этот чат' : 'right here in this chat';
  return ctx.reply(lang === 'ru'
    ? `Вопросы по оплате продвижения: напишите ${where}, укажите объявление и время платежа. Если услуга не была оказана, вернём звёзды.`
    : `Questions about paid promotion: write ${where === `@${sup}` ? `to ${where}` : where} with the listing and the time of payment. If the service was not delivered, we refund the Stars.`);
});

// Admin: /refund <payment id> returns the Stars and switches the promotion off.
bot.command('refund', async (ctx) => {
  if (!ctx.from || !admins.has(ctx.from.id)) return;
  const id = Number((ctx.match || '').trim());
  if (!id) return ctx.reply('/refund <id платежа> (id указан в сообщении «💰» об оплате)');
  const { data: r } = await db.from('promo_payments').select('*').eq('id', id).maybeSingle();
  if (!r || r.refunded_at) return ctx.reply('Платёж не найден или уже возвращён.');
  try { await bot.api.refundStarPayment(r.user_id, r.charge_id); } catch (e) { return ctx.reply(`Ошибка возврата: ${e.message}`); }
  await db.from('promo_payments').update({ refunded_at: nowIso() }).eq('id', id);
  if (r.promo_ids?.length) await db.from('promotions').delete().in('id', r.promo_ids);
  await db.from('scheduled_bumps').delete().eq('charge_id', r.charge_id).is('done_at', null);
  ctx.reply(`Возвращено ${r.stars}★ пользователю ${r.user_id}, ${r.product === 'bump' ? 'место в ленте не меняется' : 'продвижение снято'}.`);
});

// ---- Admin: manual promotion ----
app.get('/api/admin/promos', auth, adminOnly, wrap(async (req, res) => {
  const t = nowIso();
  const { data, error } = await db.from('promotions').select('id,listing_id,kind,scope,emirate,area,category,starts_at,ends_at,listings(title)').lte('starts_at', t).gt('ends_at', t).order('ends_at', { ascending: true }).limit(200);
  if (error) throw error;
  res.json((data || []).map((x) => ({ ...x, title: x.listings?.title || '', listings: undefined })));
}));

// Switch a promotion on (or extend an identical one that is already running). Location/category come from the listing.
// Returns { ids, extended } or throws an Error with .code.
async function activatePromo(l, kind, scope, days, by) {
  const sc = kind === 'highlight' ? 'all' : scope;
  if (l.category === RENTAL) throw Object.assign(new Error('rental'), { code: 'promo_params' });
  if (sc.startsWith('area') && !(l.emirate && l.area)) throw Object.assign(new Error('no_area'), { code: 'promo_no_area' });
  const t = nowIso();
  const { data: cur } = await db.from('promotions').select('id,ends_at').eq('listing_id', l.id).eq('kind', kind).eq('scope', sc).lte('starts_at', t).gt('ends_at', t).limit(1).maybeSingle();
  const addMs = days * 864e5;
  if (cur) {
    const { error } = await db.from('promotions').update({ ends_at: new Date(new Date(cur.ends_at).getTime() + addMs).toISOString() }).eq('id', cur.id);
    if (error) throw error;
    return { ids: [cur.id], extended: true };
  }
  const { data, error } = await db.from('promotions').insert({
    listing_id: l.id, kind, scope: sc,
    emirate: sc === 'area' ? l.emirate : null, area: sc === 'area' ? l.area : null, category: sc === 'cat' ? l.category : null,
    ends_at: new Date(Date.now() + addMs).toISOString(), created_by: by,
  }).select('id').single();
  if (error) throw error;
  return { ids: [data.id], extended: false };
}

app.post('/api/admin/promo', auth, adminOnly, wrap(async (req, res) => {
  const listingId = Number(req.body?.listing_id);
  const { kind, scope = 'all' } = req.body || {};
  const days = Number(req.body?.days);
  if (!['top', 'highlight'].includes(kind) || !['all', 'area', 'cat'].includes(scope) || !Number.isInteger(days) || days < 1 || days > 90) return res.status(400).json({ error: 'promo_params' });
  const { data: l } = await db.from('listings').select('id,title,owner_id,status,emirate,area,category').eq('id', listingId).maybeSingle();
  if (!l) return res.status(404).json({ error: 'not_found' });
  if (l.status !== 'approved') return res.status(400).json({ error: 'promo_not_live' });
  let r;
  try { r = await activatePromo(l, kind, scope, days, req.user.id); } catch (e) { if (e.code) return res.status(400).json({ error: e.code }); throw e; }
  const lg = await userLang(l.owner_id);
  notify(l.owner_id, lg, lg === 'ru'
    ? `⭐ Ваше объявление «${l.title}» продвигается: ${days} дн.`
    : `⭐ Your listing “${l.title}” is being promoted for ${days} day(s).`);
  res.json({ ok: true, extended: r.extended });
}));

app.delete('/api/admin/promo/:id', auth, adminOnly, wrap(async (req, res) => {
  await db.from('promotions').delete().eq('id', Number(req.params.id));
  res.json({ ok: true });
}));

// ---- Saved searches ----
app.get('/api/searches', auth, wrap(async (req, res) => {
  const { data } = await db.from('saved_searches').select('id,params,created_at').eq('user_id', req.user.id).order('created_at', { ascending: false });
  res.json(data || []);
}));

app.post('/api/searches', auth, wrap(async (req, res) => {
  const params = cleanParams(req.body?.params);
  if (!Object.keys(params).length) return res.status(400).json({ error: 'empty_search' });
  const sig = sigOf(params);
  const { data: all } = await db.from('saved_searches').select('id,sig').eq('user_id', req.user.id);
  const dup = (all || []).find((x) => x.sig === sig);
  if (dup) return res.json({ id: dup.id, existed: true });
  if ((all?.length ?? 0) >= MAX_SAVED_SEARCHES) return res.status(429).json({ error: 'subs_limit' });
  const { data, error } = await db.from('saved_searches').insert({ user_id: req.user.id, params, sig }).select('id').single();
  if (error) throw error;
  res.json({ id: data.id });
}));

app.delete('/api/searches/:id', auth, wrap(async (req, res) => {
  await db.from('saved_searches').delete().eq('id', Number(req.params.id)).eq('user_id', req.user.id);
  res.json({ ok: true });
}));

// Called when a listing is approved: message every user whose saved search matches (once per user).
async function notifySubscribers(l) {
  const { data: subs } = await db.from('saved_searches').select('user_id,params');
  const targets = new Set();
  for (const s of subs || []) if (s.user_id !== l.owner_id && matchesSearch(l, s.params)) targets.add(s.user_id);
  for (const uid of targets) {
    const lang = await userLang(uid);
    const url = `${WEBAPP_URL}?startapp=listing_${l.id}`;
    await notify(uid, lang, T[lang].subHit(l.title, priceLabel(l, lang), placeName(l, lang)), { reply_markup: new InlineKeyboard().webApp(T[lang].openAd, url) });
  }
}

// ---- Listing lifecycle: "still relevant?" reminder, then archive ----
async function lifecycleTick() {
  const now = Date.now();
  // 1) remind sellers whose listing hasn't been confirmed for REMIND_DAYS (claim rows first so a second instance can't double-send)
  const { data: due } = await db.from('listings').select('id').eq('status', 'approved').neq('category', RENTAL).is('reminded_at', null).lt('renewed_at', new Date(now - REMIND_DAYS * DAY).toISOString()).limit(50);
  if (due?.length) {
    const { data: claimed } = await db.from('listings').update({ reminded_at: new Date().toISOString() }).in('id', due.map((x) => x.id)).is('reminded_at', null).select('id,title,owner_id');
    for (const l of claimed || []) {
      const lang = await userLang(l.owner_id);
      const tt = T[lang];
      await notify(l.owner_id, lang, tt.remind(l.title), {
        reply_markup: new InlineKeyboard().text(tt.btnRenew, `rel:${l.id}:renew`).row().text(tt.btnSold, `rel:${l.id}:sold`).text(tt.btnOff, `rel:${l.id}:off`),
      });
    }
  }
  // 1b) reservations do not last forever
  const { data: freed } = await db.from('listings').update({ reserved_at: null }).eq('status', 'approved').lt('reserved_at', new Date(now - RESERVE_DAYS * DAY).toISOString()).select('id,title,owner_id');
  for (const l of freed || []) {
    const lang = await userLang(l.owner_id);
    await notify(l.owner_id, lang, T[lang].freed(l.title), { reply_markup: new InlineKeyboard().text(T[lang].btnSold, `rel:${l.id}:sold`) });
  }
  // 2) archive those that ignored the reminder, except listings with a paid promotion still running
  const { data: paid } = await db.from('promotions').select('listing_id').gt('ends_at', new Date(now).toISOString());
  let exp = db.from('listings').update({ status: 'archived' }).eq('status', 'approved').not('reminded_at', 'is', null).lt('reminded_at', new Date(now - ARCHIVE_AFTER_REMIND_DAYS * DAY).toISOString());
  if (paid?.length) exp = exp.not('id', 'in', `(${[...new Set(paid.map((x) => x.listing_id))].join(',')})`);
  const { data: expired } = await exp.select('id,title,owner_id');
  for (const l of expired || []) {
    const lang = await userLang(l.owner_id);
    await notify(l.owner_id, lang, T[lang].expired(l.title));
  }
}

// ---- Planned bumps from the "Sell faster" set. A listing in review waits; one that is gone is skipped. ----
async function bumpTick() {
  const t = nowIso();
  const { data: due } = await db.from('scheduled_bumps').select('id,listing_id,listings(status)').is('done_at', null).lte('run_at', t).order('run_at').limit(200);
  const bumped = new Set(); // after a long pause several may be due: one is enough at a time
  for (const b of due || []) {
    if (b.listings?.status === 'pending' || bumped.has(b.listing_id)) continue;
    const { data: claimed } = await db.from('scheduled_bumps').update({ done_at: t }).eq('id', b.id).is('done_at', null).select('id');
    if (!claimed?.length || b.listings?.status !== 'approved') continue;
    bumped.add(b.listing_id);
    await db.from('listings').update({ feed_at: nowIso() }).eq('id', b.listing_id).eq('status', 'approved');
  }
}

// ---- "Your promotion has ended": results and an Extend button ----
async function promoEndTick() {
  const t = nowIso();
  const { data: ended } = await db.from('promotions').update({ end_notified_at: t }).is('end_notified_at', null).is('paused_at', null).lte('ends_at', t).select('listing_id,starts_at,ends_at');
  const byListing = new Map(); // one message per listing, even when a bundle switched on two promotions
  for (const p of ended || []) {
    const cur = byListing.get(p.listing_id);
    if (!cur) byListing.set(p.listing_id, { ...p });
    else { if (p.starts_at < cur.starts_at) cur.starts_at = p.starts_at; if (p.ends_at > cur.ends_at) cur.ends_at = p.ends_at; }
  }
  for (const [id, p] of byListing) {
    const { data: l } = await db.from('listings').select('id,title,owner_id,status').eq('id', id).maybeSingle();
    if (!l || l.status !== 'approved') continue;
    const n = (table) => db.from(table).select('listing_id', { count: 'exact', head: true }).eq('listing_id', id).gte('created_at', p.starts_at).lte('created_at', p.ends_at);
    const [{ count: views }, { count: contacts }] = await Promise.all([n('listing_views'), n('listing_contacts')]);
    const lang = await userLang(l.owner_id);
    await notify(l.owner_id, lang, T[lang].promoEnd(l.title, views ?? 0, contacts ?? 0), { reply_markup: new InlineKeyboard().webApp(T[lang].btnExtend, `${WEBAPP_URL}?startapp=boost_${id}`) });
  }
}

// ---- Photos uploaded but never used in a listing ----
async function photoCleanupTick() {
  const old = new Date(Date.now() - ORPHAN_HOURS * 3600 * 1000).toISOString();
  const { data: rows } = await db.from('photo_uploads').select('path').is('claimed_at', null).lt('created_at', old).limit(200);
  if (rows?.length) {
    const { error } = await db.storage.from('listings').remove(rows.flatMap((r) => [r.path, r.path.replace(/\.[a-z]+$/i, '_t.jpg')]));
    if (!error) await db.from('photo_uploads').delete().in('path', rows.map((r) => r.path));
  }
  // claimed rows are only needed for the daily limit
  await db.from('photo_uploads').delete().not('claimed_at', 'is', null).lt('created_at', new Date(Date.now() - 2 * DAY).toISOString());
}
// ---- Listings that wait for moderation too long ----
const PENDING_HOURS = Number(process.env.PENDING_HOURS) || 2;
const pendingSeen = new Map(); // listing id -> { since, told }; kept in memory, one reminder per listing
async function pendingTick() {
  const { data: rows, error } = await db.from('listings').select('id,created_at,approved_at').eq('status', 'pending').limit(500);
  if (error) return;
  const now = Date.now();
  const ids = new Set(rows.map((r) => r.id));
  for (const id of pendingSeen.keys()) if (!ids.has(id)) pendingSeen.delete(id);
  // edited and re-published listings are counted from the moment we first saw them waiting
  for (const r of rows) if (!pendingSeen.has(r.id)) pendingSeen.set(r.id, { since: r.approved_at ? now : new Date(r.created_at).getTime(), told: false });
  const hour = (new Date().getUTCHours() + 4) % 24; // Dubai
  if (!process.env.PENDING_HOURS && (hour >= 23 || hour < 8)) return; // not at night, the morning check picks them up
  const late = [...pendingSeen.values()].filter((x) => now - x.since >= PENDING_HOURS * 3600_000);
  if (!late.some((x) => !x.told)) return;
  late.forEach((x) => { x.told = true; });
  for (const a of staff) await notify(a, 'ru', `⏳ Ждут проверки дольше ${PENDING_HOURS} ч: ${late.length}`, { reply_markup: new InlineKeyboard().webApp('Открыть модерацию', `${WEBAPP_URL}?startapp=admin`) });
}
const runPending = () => pendingTick().catch((e) => reportError('Фоновая задача: pending', e));
setTimeout(runPending, Number(process.env.FIRST_TICK_MS) || 60 * 1000);
setInterval(runPending, Number(process.env.PENDING_TICK_MS) || 10 * 60 * 1000);

const runTick = async () => {
  for (const [name, fn] of [['lifecycle', lifecycleTick], ['bumps', bumpTick], ['promo end', promoEndTick], ['partners', partners.tick], ['photo cleanup', photoCleanupTick]]) {
    await fn().catch((e) => reportError(`Фоновая задача: ${name}`, e));
  }
};
setTimeout(runTick, Number(process.env.FIRST_TICK_MS) || 30 * 1000);
setInterval(runTick, Number(process.env.TICK_MS) || 60 * 60 * 1000);

// ---- Public legal pages ----
for (const kind of ['privacy', 'terms']) {
  app.get(`/${kind}`, async (req, res) => {
    const lang = ['ru', 'en'].includes(req.query.lang) ? req.query.lang : /^ru/i.test(req.get('accept-language') || '') ? 'ru' : 'en';
    try { res.type('html').send(await legalPage(kind, lang, { bot: BOT_USERNAME, support: handle(SUPPORT_USERNAME) })); }
    catch (e) { reportError(`Страница /${kind}`, e); res.status(500).send('Temporarily unavailable'); }
  });
}

// ---- Inline search: @bot iphone in any chat ----
bot.on('inline_query', async (ctx) => {
  const lang = await userLang(ctx.from.id, ctx.from.language_code);
  const PAGE = 20;
  const off = Math.max(0, Number(ctx.inlineQuery.offset) || 0);
  const ids = await searchIds(ctx.inlineQuery.query);
  let rows = [];
  if (!ids || ids.length) {
    let q = db.from('listings').select(PUBLIC_FIELDS).eq('status', 'approved').order('feed_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).range(off, off + PAGE - 1);
    if (ids) q = q.in('id', ids);
    const { data, error } = await q;
    if (error) throw error;
    rows = data;
  }
  const results = rows.map((l) => {
    const price = priceLabel(l, lang);
    const place = placeName(l, lang);
    const photo = l.photos?.[0];
    const link = BOT_USERNAME && MINIAPP_SHORT_NAME ? `https://t.me/${BOT_USERNAME}/${MINIAPP_SHORT_NAME}?startapp=listing_${l.id}` : `https://t.me/${BOT_USERNAME || ctx.me.username}?start=listing_${l.id}`;
    return {
      type: 'article', id: String(l.id), title: l.title, description: [price, place].filter(Boolean).join(' · '),
      ...(photo ? { thumbnail_url: photo.replace(/\.[a-z]+$/i, '_t.jpg') } : {}),
      input_message_content: {
        message_text: [l.title, [price, place].filter(Boolean).join(' · ')].join('\n'),
        link_preview_options: photo ? { url: photo, prefer_large_media: true, show_above_text: true } : { is_disabled: true },
      },
      reply_markup: { inline_keyboard: [[{ text: T[lang].openAd, url: link }]] },
    };
  });
  const none = !results.length && !off;
  await ctx.answerInlineQuery(results, {
    cache_time: 30, is_personal: true, next_offset: rows.length === PAGE ? String(off + PAGE) : '',
    button: { text: none ? (lang === 'ru' ? 'Ничего не нашлось. Открыть Duboard' : 'Nothing found. Open Duboard') : T[lang].open, web_app: { url: WEBAPP_URL } },
  }).catch((e) => { if (!/query is too old|query ID is invalid/i.test(e.description || '')) throw e; });
});

// ---- Any other private message: say where to write; without a support contact pass it on to the admins ----
bot.on('message', async (ctx) => {
  if (ctx.chat.type !== 'private' || ctx.message.contact || ctx.message.via_bot || ctx.message.successful_payment || admins.has(ctx.from.id)) return;
  const lang = await userLang(ctx.from.id, ctx.from.language_code);
  const sup = handle(SUPPORT_USERNAME);
  if (!sup) for (const a of admins) await ctx.forwardMessage(a).catch(() => {});
  const kb = new InlineKeyboard().webApp(T[lang].open, WEBAPP_URL);
  if (sup) kb.row().url(lang === 'ru' ? 'Написать в поддержку' : 'Contact support', `https://t.me/${sup}`);
  await ctx.reply(sup
    ? (lang === 'ru' ? `Я бот и не читаю сообщения. Вопросы и предложения: @${sup}` : `I am a bot and do not read messages. Questions and suggestions: @${sup}`)
    : (lang === 'ru' ? 'Передал ваше сообщение команде Duboard.' : 'Your message was passed on to the Duboard team.'), { reply_markup: kb });
});

// ---- Static web app ----
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, () => console.log(`Duboard server on :${PORT}`));
// During a redeploy the old instance may still be polling (409). Retry instead of crashing.
(async function startBot() {
  for (let i = 0; i < 20; i++) {
    try { await bot.start({ onStart: (me) => console.log(`Bot @${me.username} started`) }); return; } catch (e) {
      if (e?.error_code !== 409) { reportError('Бот остановился, нужен перезапуск', e); return; }
      console.warn('409 conflict, retrying in 5s');
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
})();
