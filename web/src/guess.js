// Category from the title: "iPhone 13" -> electronics / phones. The first match wins, so narrow words go first.
// A word matches from its beginning ("диван" finds "диваны"). Edit freely.
const RULES = [
  ['jobs', 'full_time', 'вакансия|требуется|требуются|ищем сотрудник|ищу работу|резюме|hiring|vacancy|looking for a job|job seeker'],
  ['services', 'cleaning', 'уборка|уборку|клининг|cleaning service|maid|химчистк'],
  ['services', 'repair', 'ремонт|сантехник|электрик|установка кондиц|repair|plumb|electrician|handyman'],
  ['services', 'moving', 'грузчик|грузоперевоз|перевозк|переезды|movers|moving service'],
  ['services', 'tutoring', 'репетитор|уроки|обучение|курсы|тренер по|tutor|lessons|coach'],
  ['services', 'photo', 'фотограф|фотосесс|видеосъ|photographer|photoshoot|videographer'],
  ['services', 'beauty', 'маникюр|педикюр|парикмахер|косметолог|визажист|ресниц|массаж|manicure|hairdresser|lashes|makeup artist|massage'],
  ['kids', 'gear', 'коляск|автокресл|переноск|манеж|stroller|pram|car seat|baby carrier|playpen'],
  ['kids', 'toys', 'игрушк|лего|lego|кукл|самокат детск|toy|toys|doll'],
  ['kids', 'clothes', 'детская одежда|детские вещи|kids clothes|baby clothes'],
  ['cars', 'parts', 'диски r|шины|резина|запчаст|бампер|фара|tyres|tires|rims|bumper|headlight|spare part'],
  ['cars', 'motorcycles', 'мотоцикл|скутер yamaha|yamaha|kawasaki|ducati|harley|vespa|ktm|motorcycle|motorbike'],
  ['cars', 'suv', 'land cruiser|prado|patrol|pajero|range rover|land rover|defender|wrangler|tahoe|tucson|sportage|x-trail|rav4|x5|x6|gls|gle|cayenne|внедорожник|suv'],
  ['cars', 'cars', 'toyota|nissan|mitsubishi|honda|mazda|lexus|infiniti|hyundai|kia|bmw|mercedes|audi|volkswagen|porsche|ford|chevrolet|jeep|tesla|camry|corolla|тойота|ниссан|мерседес|бмв|ауди|лексус|хонда|машина|автомобиль|car for sale'],
  ['sport', 'bikes', 'велосипед|электросамокат|самокат|bicycle|bike|e-scooter|electric scooter|scooter'],
  ['sport', 'fitness', 'беговая дорожк|гантел|тренажер|тренажёр|штанга|гири|коврик для йоги|treadmill|dumbbell|barbell|kettlebell|yoga mat|exercise bike|gym'],
  ['sport', 'racket', 'падел|ракетк|теннис|padel|racket|racquet|tennis'],
  ['sport', 'water', 'сапборд|сап борд|серф|вейкборд|гидрокостюм|ласты|каяк|paddle board|surfboard|wetsuit|kayak|snorkel'],
  ['sport', 'music', 'гитар|пианино|синтезатор|укулеле|скрипк|guitar|piano|ukulele|violin|midi keyboard'],
  ['sport', 'books', 'книг|настольная игра|настолк|учебник|book|books|board game|textbook'],
  ['electronics', 'phones', 'iphone|айфон|galaxy s|galaxy a|galaxy z|samsung s|redmi|xiaomi|pixel|oneplus|смартфон|телефон|phone|smartphone'],
  ['electronics', 'laptops', 'macbook|макбук|imac|mac mini|ноутбук|компьютер|монитор|клавиатур|laptop|monitor|desktop|keyboard|ipad|айпад|планшет|tablet|thinkpad'],
  ['electronics', 'gaming', 'playstation|ps5|ps4|xbox|nintendo|плейстейшн|приставк|джойстик|console|gamepad|steam deck'],
  ['electronics', 'tv_audio', 'телевизор|колонк|наушник|airpods|саундбар|проектор|tv|television|speaker|headphones|soundbar|projector|jbl'],
  ['electronics', 'appliances', 'холодильник|стиральн|посудомо|пылесос|микроволнов|кондиционер|духовк|кофемашин|блендер|утюг|fridge|refrigerator|washing machine|dishwasher|vacuum|microwave|oven|coffee machine|blender|air fryer|dyson'],
  ['electronics', 'other', 'apple watch|часы apple|фотоаппарат|камера|объектив|дрон|camera|lens|drone|gopro|power bank'],
  ['furniture', 'sofas', 'диван|кресл|пуф|sofa|couch|armchair'],
  ['furniture', 'beds', 'кровать|матрас|bed|mattress'],
  ['furniture', 'tables', 'стол|столик|стул|табурет|table|desk|chair|stool'],
  ['furniture', 'storage', 'шкаф|комод|стеллаж|тумба|полк|wardrobe|closet|dresser|shelf|cabinet'],
  ['home', 'kitchen', 'посуда|сковород|кастрюл|тарелк|бокал|dishes|frying pan|cookware|plates'],
  ['home', 'decor', 'ковер|ковёр|зеркало|лампа|светильник|шторы|картина|ваза|carpet|rug|mirror|lamp|curtain|painting|vase'],
  ['home', 'tools', 'дрель|шуруповерт|шуруповёрт|инструмент|лестница|drill|tools|ladder'],
  ['clothes', 'shoes', 'кроссовк|туфли|ботинк|сандал|обувь|sneakers|shoes|boots|sandals|heels'],
  ['clothes', 'bags', 'сумк|рюкзак|чемодан|кошел|handbag|bag|backpack|suitcase|wallet'],
  ['clothes', 'women', 'платье|юбк|блуз|купальник|абайя|dress|skirt|blouse|abaya|swimsuit'],
  ['clothes', 'men', 'костюм|рубашк|пиджак|галстук|suit|shirt|blazer|tie'],
].map(([c, s, w]) => [c, s, new RegExp(`(?<![\\p{L}\\p{N}])(?:${w.split('|').map((x) => (/^[a-z0-9 -]+$/.test(x) && x.length <= 6 ? `${x}(?![\\p{L}])` : x)).join('|')})`, 'iu')]);

export function guessCategory(title) {
  const s = String(title || '').trim();
  if (s.length < 3) return null;
  let best = null; // the earliest word in the title decides: "Стол для компьютера" is a table
  for (const [category, subcategory, re] of RULES) {
    const m = re.exec(s);
    if (m && (!best || m.index < best.at)) best = { category, subcategory, at: m.index };
  }
  if (best?.subcategory === 'cars' && best.category === 'cars' && RULES.find((r) => r[1] === 'suv')[2].test(s)) best.subcategory = 'suv'; // the model is after the brand
  return best && { category: best.category, subcategory: best.subcategory };
}
