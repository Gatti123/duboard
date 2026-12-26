// Content rules for anti-spam. Edit the lists freely.
// Returns null if the text is fine, otherwise a reason code the Mini App translates.

const LINKS = /(https?:\/\/|www\.|t\.me\/|telegram\.me\/|\b[a-z0-9-]{2,}\.(com|ae|ru|net|org|io|me|app|xyz|top|club)\b)/i;

// Real estate is not allowed on Duboard.
const REAL_ESTATE = /(сдам[а-я]* в аренду|сдаю в аренду|сда[её]тся|аренд[аы] (квартир|комнат|вилл|студи|жиль)|(квартир|комнат|вилл|студи)[а-я]* в аренду|продам (квартиру|дом|виллу)|продаётся (квартира|вилла)|апартамент|bed ?space|partition room|room for rent|rooms? to let|for rent|apartment for|flat for|villa for|studio for|townhouse for|real estate|недвижимост)/i;

const SPAM = /(казино|casino|ставки на спорт|betting|binary options|бинарные опционы|быстрый заработок|заработок без вложений|easy money|forex signals|форекс сигналы|escort|эскорт|интим|\b18\+|\bxxx\b|viagra|виагра|\bcvv\b|carding|поддельн[а-я]* (документ|паспорт|прав)|fake (passport|id|documents)|visa for sale|продам визу|crypto airdrop|pump group)/i;

// Selling live animals needs a licence in the UAE.
const ANIMALS = /(щен(ок|ка|ки|ков)(?![а-яё])|щенк|котят|котен[оа]?к|puppy|puppies|kitten|породист|pedigree|dogs? for sale|cats? for sale|parrots? for sale|продам (собак|кошк|кот[а-я]*|попугая|хомяк))/i;
// Medicines, steroids, controlled drugs.
const MEDICINE = /(prescription|antibiotic|steroids?\b|anabolic|tramadol|xanax|adderall|антибиотик|рецептурн|стероид|анаболик|трамадол|ксанакс|аддералл|лекарств[а-я]* без рецепта)/i;
// Weapons and replicas.
const WEAPONS = /(firearm|pistol|revolver|rifle|shotgun|ammunition|\bammo\b|taser|stun gun|brass knuckles|огнестрельн|травматическ|револьвер|пистолет-пулем|ружь[её]|ружья|кастет|электрошокер|перцовый баллончик|нож-бабочка)/i;
// Counterfeits.
const COUNTERFEIT = /(реплика|replica|first copy|1:1 copy|master copy|aaa quality|fake (rolex|gucci|louis|nike|apple)|подделк|counterfeit|копия (люкс|apple|iphone|rolex|gucci)|люкс копия)/i;
// Financing offers: private sellers have no licence for financial services (cars category only).
const FINANCE = /(financing|installments?|bank loan|\bloan\b|0% down|кредит|рассрочк|займ|без первоначального взноса)/i;

// Alcohol and tobacco need a licence in the UAE. "Виски" alone also means temples (haircuts), so drinks need a context word.
const ALCOHOL = /(алкогол|\balcohol(?![- ]?free)|\bliquor|водк[аиу](?![а-яё])|\bvodka|\bwhiske?y(?! ?glass)|\btequila|\bcognac|самогон|(бутылк[а-яё]*|прода[юм]|ящик|доставк[а-яё]*) (виски|вин[оа]|пив[оа]|коньяк[а-яё]*|шампанск[а-яё]*|текил[а-яё]*|джин[а]?|ром[а]?)(?![а-яё]))/i;
const TOBACCO = /(сигарет|\bcigarettes?\b(?! ?(lighter|socket|plug))|\bcigars?\b|сигар[аы]?(?![а-яё])|табак|tobacco|\bvap(e|es|ing)\b|вейп|\biqos\b|айкос|снюс|\bsnus\b|никотин|nicotine)/i;
// Telegram does not allow promoting crypto outside its own network; exchange offers are also a common scam.
const CRYPTO = /(криптовалют|cryptocurrenc|\bcrypto\b|биткои?н|bitcoin|\bbtc\b|\busdt\b|ethereum|эфириум|\bnft\b)/i;
// Accounts, followers and other digital goods: inside Telegram they may be sold only for Stars.
const DIGITAL = /((аккаунт|учётн[а-яё]* запис|\baccounts?\b)[а-яёa-z ]{0,12}(telegram|телеграм|instagram|инстаграм|tiktok|тик ?ток|whatsapp|pubg|steam|стим|netflix|fortnite|roblox)|(telegram|instagram|tiktok|whatsapp|pubg|steam|netflix|fortnite|roblox) accounts?\b|накрутк|(buy|sell|cheap|real) followers|followers for sale|прода(ю|м) подписчик|подписчик[а-яё]* (дёшево|дешево|недорого)|telegram (premium|stars)|зв[её]зды (telegram|телеграм)|(steam|psn|xbox) (key|ключ)|ключ[а-яё]* (steam|стим))/i;

// Offers to rent out a car: only partner companies may post them, in their own category.
const CAR = "(?:авто(?!кресл|мат|мой|запчаст)[а-яё]*|машин(?!к)[а-яё]*|тачк[а-яё]*|внедорожник[а-яё]*|кабриолет[а-яё]*|минив[эе]н[а-яё]*|cars?|suvs?|vehicles?|toyota|nissan|kia|hyundai|bmw|mercedes|audi|lexus|porsche|lamborghini|ferrari|range rover|land cruiser|patrol|тойот[а-яё]*|ниссан[а-яё]*|мерседес[а-яё]*|бмв)";
const RENT_CAR = new RegExp([
  `(?:сдам|сдаю|сда[её]м|сда[её]тся|аренда|арендуйте|прокат)(?![а-яё])[^.!?\\n]{0,25}?(?<![а-яёa-z])${CAR}(?![a-z])`,
  `(?<![а-яёa-z])${CAR}(?![a-z])[^.!?\\n]{0,40}?(?:в аренду|напрокат|на прокат|посуточно|сда[её]тся|сдаются|for rent|for hire)`,
  `\\brent[- ]a[- ]car\\b|\\bcar (?:rental|hire)\\b|\\brent (?:my|this|our|out) [^.!?\\n]{0,15}?${CAR}\\b`,
].join('|'), 'giu');
const NOT_CAR = /(стиральн|посудомо|кофе ?машин|швейн|машинк|washing|coffee|игрушеч|детск|toy )/i;
// "never was a rental car", "не из проката", "куплю / сниму" are not offers
const NO_OFFER = /(?:\b(?:not|never|no|ex)\b|(?<![а-яё])(?:не|без|ни разу)(?![а-яё]))[^.!?\n]{0,24}$/iu;
const SEEKS = /(?<![а-яё])(ищу|сниму|возьму|нужн[аы]|арендую)(?![а-яё])|\b(looking for|wanted|need)\b/iu;
export function isCarRental(category, title, description) {
  if (category === 'jobs' || category === 'car_rental' || SEEKS.test(title || '')) return false;
  const text = [title, description].filter(Boolean).join(' \n ');
  for (const m of text.matchAll(RENT_CAR)) {
    if (NO_OFFER.test(text.slice(Math.max(0, m.index - 30), m.index)) || NOT_CAR.test(text.slice(Math.max(0, m.index - 15), m.index + m[0].length + 15))) continue;
    return true;
  }
  return false;
}

export function checkContent(...texts) { return check(false, texts); }
// A rental company writes "for rent" about cars, so only words about housing are refused there.
const HOUSING = /(квартир|комнат[ауы]|вилл[ауы]|студи[юя]|апартамент|недвижимост|apartment|bed ?space|\bvilla\b|real estate)/i;
export function checkRentalContent(...texts) { return check(true, texts); }
function check(rental, texts) {
  const text = texts.filter(Boolean).join(' \n ');
  if (LINKS.test(text)) return 'links';
  if ((rental ? HOUSING : REAL_ESTATE).test(text)) return 'realestate';
  if (SPAM.test(text)) return 'spam';
  if (ANIMALS.test(text)) return 'animals';
  if (MEDICINE.test(text)) return 'medicine';
  if (WEAPONS.test(text)) return 'weapons';
  if (COUNTERFEIT.test(text)) return 'counterfeit';
  if (ALCOHOL.test(text)) return 'alcohol';
  if (TOBACCO.test(text)) return 'tobacco';
  if (CRYPTO.test(text)) return 'crypto';
  if (DIGITAL.test(text)) return 'digital';
  return null;
}

// Rules that depend on the category.
export function checkCategoryRules(category, ...texts) {
  const text = texts.filter(Boolean).join(' \n ');
  if (category === 'cars' && FINANCE.test(text)) return 'finance';
  return null;
}

export const LIMITS = {
  perDay: 5,        // new listings per user per 24h
  pendingMax: 5,    // listings waiting for moderation at once
  saleItems: 20,    // things in one moving-out sale (they do not count towards the two limits above)
  reportsToHide: 3, // distinct reporters that send a live listing back to moderation
};

// The language of a listing, from its letters. Short titles like "iPhone 13" say nothing: then the app language is used.
export function textLang(title, description, fallback) {
  const t = `${title || ''} ${description || ''}`;
  const cyr = (t.match(/[а-яё]/gi) || []).length;
  const lat = (t.match(/[a-z]/gi) || []).length;
  if (cyr >= 3 && cyr >= lat * 0.25) return 'ru';
  if (lat >= 25 && cyr < 3) return 'en';
  return fallback === 'ru' ? 'ru' : 'en';
}
