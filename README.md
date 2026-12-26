# Duboard — Dubai classifieds (Telegram Mini App, RU/EN)

Everything happens inside the Mini App: browsing, posting, moderation. The bot only opens the app and sends notifications. No channel/group posting. No real estate category.

## Structure
- `supabase/schema.sql` — tables (users, listings, favorites, reports). Run in the Supabase SQL editor. Create a PUBLIC storage bucket `listings`.
- `server/` — Express API + grammY bot (validates Telegram initData, moderation, photo upload to Supabase Storage). Serves `web/dist`.
- `web/` — React Mini App (Vite), RU/EN interface, listing language flag, filters.

## Run
1. `@BotFather`: /newbot -> token. /newapp (or Bot Settings -> Menu Button) -> URL = your HTTPS domain.
2. Supabase: run schema.sql, create public bucket `listings`.
3. `cd web && npm i && npm run build`
4. `cd server && cp .env.example .env` (fill in), `npm i && npm start`
5. Host on any HTTPS server (Railway, Render, VPS). Telegram requires HTTPS.

## Moderation
`ADMIN_IDS` have full access, `MODERATOR_IDS` can only approve and reject. Both get a "Moderation" tab and a bot message on every new listing.

## Notes
- Sellers need a Telegram @username (buyers contact via it).
- Listings are published only after approval.

## Deploy (Railway / Render)
Build command: `npm run build` — Start command: `npm start`
Set env vars from `server/.env.example` in the host's dashboard (BOT_TOKEN, SUPABASE_SERVICE_KEY, WEBAPP_URL = the host's https URL).
Supabase project `duboard` already has the schema and the `listings` bucket.

## v5: locations, "still relevant?", saved searches

- **Location is mandatory** when posting: emirate + area (list in `server/src/taxonomy.js` → `LOCATIONS`). The feed has a 📍 filter that is remembered on the device. Old listings without a location stay visible but do not match location filters.
- **Still relevant?** After 14 days the bot asks the seller (Still available / Sold / Remove). No answer for 4 more days → the listing is archived. Constants: `REMIND_DAYS`, `ARCHIVE_AFTER_REMIND_DAYS` in `server/src/index.js`. Runs hourly inside the server (one instance only).
- **Saved searches** 🔔: tap the bell in the feed when any filter/search/location is set; up to 5 per user; managed in My → Alerts. When a listing is approved, matching users get a bot message with an "Open listing" button.
- Existing database: run `supabase/migrations/002_locations_renewal_searches.sql`.
- Users must have started the bot (or allow it via the Telegram prompt) for notifications to arrive.

## v6: car filters + new look

- **Car filters:** model (text), regional specs (GCC / American / Japanese / European / Canadian / Chinese), transmission, fuel, year from–to, mileage up to, brand (separate brand list for motorcycles). Extra fields live in `listings.attrs` (jsonb) and are described in `server/src/taxonomy.js` (`CAR_FIELDS`), so adding fields to other categories is a data change. Parts do not use vehicle fields. Extra sorts for cars: newest year, lowest mileage.
- Filters and location open as bottom sheets; active filters show as removable chips; saved searches support all of the new filters.
- **Design:** soft gradient + dot background, glass header and floating tab bar, staggered card animations, page transitions, sheet slide-up, reduced-motion respected, dark-mode fallback colours.
- Existing database: run `supabase/migrations/003_listing_attrs.sql` (already applied to the live project).

## v7
- Seller profile page (`GET /api/sellers/:id`, deep link `startapp=seller_<id>`): name, member since, active/sold counts, active listings, share.
- Trust badges computed from history: **Verified** (≥3 approved listings, <2 reports), **Top seller** (≥5 sold).
- Unique view counting: `listing_views` + `bump_view()` (migration 004, already applied) — one view per user per listing.

## v9: edit and delete own listings, broadcast
- `PATCH /api/listings/:id` — edit own listing (live, pending or rejected). Changing title, description, photos or category sends it back to moderation; price, place and details update immediately. Dropped photos are removed from storage.
- `DELETE /api/listings/:id` — delete own listing (sold, archived, pending or rejected; a live one must be unpublished first). Photos are removed from storage.
- `/broadcast [ru|en|all] text` — admin-only bot command with preview and Send/Cancel buttons.

## v9.1: feed and listing improvements
- Sorting: newest/oldest, price, and (cars) year and mileage in both directions.
- The feed stays mounted while a listing is open, so filters and scroll position survive going back.
- `GET /api/listings/:id/similar` — up to 8 similar listings (same category/sub, scored by brand, area, price) shown at the bottom of a listing; back returns to the previous listing.
- "Posted N days ago" on the listing page; "Share Duboard" button in the profile.

## v9.2: custom category icons
- `web/src/icons.jsx`: duotone SVG icons for every category (`CatIcon`), used in the category strip, listing cards without photos, listing page and "similar" block. Emoji stay in native `<select>` lists. Add an icon for a new category by adding its key to `ICONS`; unknown keys fall back to the taxonomy emoji.

## v9.3
- Category icons use a fine 1.0 stroke and lighter fill; tile borders are fainter.

## v10: design pass
- Bottom tabs use thin SVG icons (`TabIcon`); empty states use illustrations (`ArtIcon`); card pin/camera are SVG.
- Cards: calmer typography, "New" badge (< 24 h), "Sold" overlay; skeletons match the card shape and the listing page has its own skeleton.
- One shape language (radius tokens `--r-sm/--r-md/--r-pill`, hairline borders); splash screen with logo reveal (min 1.1 s).

- Welcome message: edit `T.ru.start` / `T.en.start` in `server/src/index.js`; set `SUPPORT_USERNAME` and `ADS_USERNAME` env vars to show support and advertising contacts (and buttons). `/help` shows the same message.


## v11: кнопка «Позвонить»
- v11.3: номер показывается в объявлении (под описанием) с кнопкой «Скопировать»; снизу только «Написать». Кнопка «Позвонить» убрана: в Telegram Mini App на iPhone ссылки tel: не работают.
- Необязательное поле «Телефон» в форме объявления (формат +971…, проверка на сервере).
- Телефон отдаётся только в `GET /api/listings/:id`, в ленте и профиле продавца его нет.
- Смена номера у опубликованного объявления отправляет его на повторную модерацию.
- **Миграция:** выполните `supabase/migrations/005_listing_phone.sql` в Supabase SQL editor ДО выкладки кода.
- В политику конфиденциальности добавлена строка про телефон.

## v12: продвижение (топ и выделение), включается админом вручную
- **Миграция:** выполните `supabase/migrations/006_promotions.sql` в Supabase SQL editor (до выкладки кода; без неё лента работает, но продвижение нет).
- Админ открывает объявление → кнопка «★ Продвижение»: что включить (Топ / Выделение цветом), где (вся доска / район / район + категория), срок (1, 3, 7, 14, 30 дн.). Район и категория берутся из самого объявления. Повторное включение того же продления просто увеличивает срок.
- **Топ:** блок «★ Топ» над лентой, 2 объявления; если оплативших больше, они чередуются случайно при каждом открытии (`TOP_SLOTS` в `server/src/index.js`).
  - «Вся доска»: лента без фильтра по району (любая категория).
  - «Район»: лента этого района, с любой категорией.
  - «Район + категория»: лента района только в категории объявления.
- **Выделение:** карточка с янтарной рамкой и фоном (без лимита).
- Вкладка «Админ» внизу показывает активные продвижения со сроком и кнопкой «Снять». Продавцу приходит сообщение в бот.
- Stars и онлайн-оплата не подключены (решено: сначала ручные продажи по контакту рекламы).

## v13: оплата продвижения звёздами Telegram (Stars)
- **Миграция:** выполните `supabase/migrations/007_promo_payments.sql` (до выкладки кода). Миграция 006 тоже нужна.
- Продавец открывает своё опубликованное объявление → «★ Продвинуть» → выбирает вариант и срок → оплачивает звёздами внутри Telegram → продвижение включается сразу.
- Цены и сроки: `server/src/promoCatalog.js` (с v14: Выделение 65/130/230★ за 1/3/7 дн.; Топ район+категория 100/230/325★ за 1/3/7 дн.; Топ район 100/325★ за 1/3 дн.; Топ вся доска + выделение 200/400/1000★ за 1/3/7 дн.).
- В каждой топ-зоне не больше `POOL_SIZE` (4) оплативших, показываются 2 и чередуются. Если мест нет, вариант недоступен.
- Сервер сам считает цену (клиенту не верит), на `pre_checkout_query` перепроверяет, что объявление опубликовано и место есть; если после оплаты включить не удалось, звёзды возвращаются автоматически.
- Все платежи записываются в `promo_payments`. Админу в бот приходит сообщение «💰 …» с командой возврата `/refund <id>` (возвращает звёзды и снимает продвижение). Для пользователей есть `/paysupport`.
- Дополнительных настроек в BotFather для Stars не нужно. Вывод звёзд: Telegram → «Мои звёзды» / Fragment (минимум 1000★, первая выплата с задержкой).
- В условия использования добавлен раздел «Платное продвижение».

## v14: статистика, безопасность, перевод, карточка для репоста

**Перед загрузкой выполните в Supabase → SQL Editor файл `supabase/migrations/008_stats_translations_shares.sql`** (таблицы `listing_contacts` и `listing_translations`, потом `notify pgrst, 'reload schema'`).

- **Статистика для продавца.** В своём объявлении видно просмотры, добавления в избранное и сколько людей нажали «Написать». Если просмотров меньше 30, под цифрами подсказка про продвижение. Нажатия «Написать» считаются один раз на человека.
- **Безопасность.** Перед первым сообщением продавцу показывается окно с советами (один раз на устройстве). Под продавцом всегда есть короткое предупреждение про предоплату.
- **Жалоба с причиной.** Мошенничество, запрещённое, неверная категория или цена, неактуально, другое. Жалоба на мошенничество сразу приходит админам, остальные при 3 жалобах возвращают объявление на модерацию, как раньше.
- **Перевод.** Кнопка «Перевести» показывается, если язык объявления отличается от языка интерфейса. Перевод кэшируется в `listing_translations` и обновляется при редактировании текста. Использует бесплатный публичный адрес Google Translate (неофициальный, может измениться или ограничить запросы). Лимит 20 переводов в минуту на человека. При необходимости `machineTranslate` в `server/src/index.js` заменяется на Claude API.
- **Карточка для репоста.** Кнопка «↗» показывает готовую картинку 1080×1920 (фото, цена, название, район) и два действия: «Отправить в чат» и «В сторис». Картинку рисует приложение, сервер сохраняет её в хранилище в папку `cards/` (остаётся последняя карточка на объявление). Отправка в чат работает через сохранённое сообщение бота (`savePreparedInlineMessage` и `shareMessage`): человек выбирает любой чат, получатель видит картинку с подписью и кнопкой «Открыть объявление». Нужен Telegram 8.0 и новее, на старых версиях открывается обычный выбор чата со ссылкой. Сторис работают в Telegram 7.8 и новее.

## v19
**Сначала** выполните в Supabase → SQL Editor файл `supabase/migrations/009_v19.sql`, потом загружайте код. Миграции 005–008 должны быть уже выполнены.

- **Модератор:** ID через запятую в переменной `MODERATOR_IDS`. Он должен один раз запустить бота. Рассылка, возвраты, бан, продвижение и статистика остаются только у `ADMIN_IDS`.
- **Модерация в боте:** фото, текст, «Одобрить» / «Отклонить» с причинами (`REJECT_REASONS` в `server/src/index.js`).
- **Источники:** Модерация → Статистика → «Ссылка для рекламы». Считаются только новые люди, `startapp=src_<имя>`.
- **Поднятие в ленте:** 50★, цена в `server/src/promoCatalog.js`. Лента сортируется по `feed_at`; правка объявления его не меняет.
- **Продвижение** ставится на паузу, пока объявление на проверке; по окончании продавцу приходит итог.
- **Снова опубликовать** можно проданное и архивное, через модерацию.
- **Поиск:** синонимы RU/EN и опечатки, словарь в `server/src/searchTerms.js`.
- **Фото:** не больше 60 в сутки на человека; загруженные, но не использованные удаляются через сутки.

## v20
Миграция не нужна (009 из v19 должна быть выполнена).

- **Лента:** компактнее, звёздочка избранного на карточке, плашка свободного топа после 4-го объявления.
- **Telegram на компьютере:** шапка и нижняя кнопка во всю ширину, категории прокручиваются колёсиком.
- **Фото:** порядок меняется в форме, первое фото становится обложкой.
- **«Продвинуть»:** три вида (Поднять, Выделить, Топ), зона топа выбирается внутри.
- **Обращения** в статистике: «Написать» и копирование телефона, один человек считается один раз.
- **Напоминание о проверке:** через `PENDING_HOURS` (2) часа, с 23:00 до 8:00 по Дубаю молчит. Приходит `ADMIN_IDS` и `MODERATOR_IDS`.
- **Ошибки сервера** приходят `ADMIN_IDS` в бот: одинаковые не чаще раза в 30 минут, всего не больше 10 в час.

## v21
Только веб: после согласия сразу открывается лента (гид остался в профиле), заставка минимум 0,4 с вместо 1,1 с.

## v22
**Сначала** выполните `supabase/migrations/010_v22.sql` (009 уже должна быть выполнена), потом загружайте код.

- **После загрузки:** админ пишет боту `/setup` — обновятся описание, «О боте» и команды на русском и английском (`server/src/botProfile.js`). Повторный `/setup` перезапишет то, что изменено в BotFather вручную.
- **BotFather:** Privacy Policy → `<адрес приложения>/privacy`; `/setinline` → включить поиск из любого чата.
- **Страницы** `/privacy` и `/terms` открываются без Telegram, тексты общие с приложением (`web/src/legal.js`).
- **`/stop`** отключает рассылку; сообщения о своих объявлениях и подписках остаются.
- **Сообщения боту:** ответ с контактом `SUPPORT_USERNAME`; если он не задан, сообщение пересылается админам.
- **Правила:** добавлены алкоголь, табак и вейпы, криптовалюта, цифровые товары (`server/src/rules.js`).
- **Телефон из Telegram** в форме, **ярлык** на экран телефона (подсказка с третьего открытия и кнопка в профиле).

## v23
Только тексты: убраны упоминания двух языков и того, что нет недвижимости (приветствие бота, «О боте», первый экран, «Поделиться»). Миграция не нужна; после загрузки снова отправьте боту `/setup`.

## v24
**Сначала** выполните `supabase/migrations/011_v24.sql` в Supabase → SQL Editor (001–010 уже должны быть выполнены), потом загружайте код. Скрипт можно запускать повторно, в том числе поверх первой версии v24.

- **Работа и услуги:** поля и фильтры описаны в `server/src/taxonomy.js` (`JOB_FIELDS`, `SERVICE_FIELDS`), общая логика полей и цен — `server/src/fields.js` (её же использует приложение).
- **Форма:** категория подсказывается по заголовку (`web/src/guess.js`), язык объявления определяет сервер (`textLang` в `rules.js`).
- **Распродажа перед переездом:** `server/src/sales.js`, ссылка `startapp=sale_<id>`. До 20 вещей (`LIMITS.saleItems`). Закрывает её сам продавец, вещи остаются в ленте. `SALES=off` в переменных Railway прячет распродажи целиком.
- **Бронь:** снимается сама через 3 дня (`RESERVE_DAYS`). **«Продали через Duboard?»** — ответы в «Админ → Статистика».
- **Топ:** зоны `area`, `cat`, `all`; первая карточка ленты и после каждых 10 (`TOP_EVERY`), до 10 оплативших на зону (`POOL_SIZE`). Цены и набор «Продать быстрее» — `server/src/promoCatalog.js`. Уже купленные старые топы доработают свой срок.
- **Аренда авто:** `server/src/partners.js`. «Админ → Аренда»: название и @username, доступ включается сразу (или при первом входе, если человек ещё не открывал Duboard). «Отключить» прячет машины, «Включить» возвращает. До 10 компаний, до 20 машин у каждой. Раз в 30 дней отчёт компании и админам. Раздел виден всем, когда есть хотя бы одна машина. Ссылка сразу в раздел: `startapp=rental`.
