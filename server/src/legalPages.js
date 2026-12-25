// Public pages /privacy and /terms: the same texts as in the app, readable without Telegram.
// The /privacy link goes to @BotFather -> Bot Settings -> Privacy Policy.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/src/legal.js');

export async function legalPage(kind, lang, contacts) {
  const { LEGAL, UPDATED, fillLegal } = await import(pathToFileURL(file).href);
  const doc = LEGAL[kind][lang];
  const other = lang === 'ru' ? 'en' : 'ru';
  const second = kind === 'privacy' ? 'terms' : 'privacy';
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.title)} · Duboard</title><style>
:root{color-scheme:light dark}body{font:17px/1.55 -apple-system,system-ui,'Segoe UI',sans-serif;max-width:680px;margin:0 auto;padding:24px 18px 60px}
h1{font-size:28px;line-height:1.2;margin:20px 0 4px}h2{font-size:18px;margin:26px 0 4px}p{margin:0}nav{display:flex;gap:18px;flex-wrap:wrap}a{color:#0f8f82}.d{opacity:.65;font-size:15px}</style></head><body>
<nav><b>Duboard</b><a href="/${kind}?lang=${other}">${other === 'ru' ? 'Русский' : 'English'}</a><a href="/${second}?lang=${lang}">${esc(LEGAL[second][lang].title)}</a></nav>
<h1>${esc(doc.title)}</h1><p class="d">${lang === 'ru' ? 'Обновлено' : 'Updated'} ${UPDATED}</p>
${doc.sections.map(([h, p], i) => `<h2>${i + 1}. ${esc(h)}</h2><p>${esc(fillLegal(p, contacts))}</p>`).join('\n')}
</body></html>`;
}
