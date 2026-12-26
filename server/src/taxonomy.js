// Single source of truth for categories, subcategories and extra fields.
// Sent to the Mini App via /api/me, so the form and the filters render from this.
import { RENTAL } from './fields.js';
export * from './fields.js';

const s = (key, ru, en) => ({ key, ru, en });

const CAR_BRANDS = ['Toyota', 'Nissan', 'Mitsubishi', 'Honda', 'Mazda', 'Lexus', 'Infiniti', 'Hyundai', 'Kia', 'BMW', 'Mercedes-Benz', 'Audi', 'Volkswagen', 'Land Rover', 'Porsche', 'Ford', 'Chevrolet', 'GMC', 'Jeep', 'Tesla', 'Other'];
const ELECTRONICS_BRANDS = ['Apple', 'Samsung', 'Xiaomi', 'Huawei', 'Google', 'OnePlus', 'Sony', 'LG', 'Dell', 'HP', 'Lenovo', 'Asus', 'Other'];

const MOTO_BRANDS = ['Honda', 'Yamaha', 'Suzuki', 'Kawasaki', 'Harley-Davidson', 'Ducati', 'BMW', 'KTM', 'Triumph', 'Royal Enfield', 'Vespa', 'Other'];
// chip: the same answer on its own, where the name of the field is not shown (filter chips, cards)
const opt = (key, ru, en, chip) => ({ key, ru, en, ...(chip ? { chip } : {}) });
// Extra fields stored in listings.attrs. Used for the form, the listing page and the filters.
//   type:   'select' (one of options) | 'multi' (several options) | 'text' | 'number' (unit, max)
//   req:    must be filled in          filter: false = not offered as a filter
//   when:   { field: value } = asked only when that field has this value; { price_month: '*' } = when it is filled
//   pick:   options offered in the filter for a 'number' field
const CAR_FIELDS = [
  { key: 'specs', type: 'select', ru: 'Спецификация', en: 'Regional specs', options: [opt('gcc', 'GCC (Залив)', 'GCC (Gulf)'), opt('american', 'Американская', 'American'), opt('japanese', 'Японская', 'Japanese'), opt('european', 'Европейская', 'European'), opt('canadian', 'Канадская', 'Canadian'), opt('chinese', 'Китайская', 'Chinese')] },
  { key: 'transmission', type: 'select', ru: 'Коробка', en: 'Transmission', options: [opt('auto', 'Автомат', 'Automatic'), opt('manual', 'Механика', 'Manual')] },
  { key: 'fuel', type: 'select', ru: 'Топливо', en: 'Fuel', options: [opt('petrol', 'Бензин', 'Petrol'), opt('diesel', 'Дизель', 'Diesel'), opt('hybrid', 'Гибрид', 'Hybrid'), opt('electric', 'Электро', 'Electric')] },
  { key: 'model', type: 'text', ru: 'Модель', en: 'Model', placeholder: 'Land Cruiser', max: 40 },
];

const JOB_FIELDS = [
  { key: 'kind', type: 'select', req: true, ru: 'Тип объявления', en: 'Listing type', options: [opt('vacancy', 'Вакансия', 'Hiring'), opt('resume', 'Ищу работу', 'Looking for a job')] },
  { key: 'field', type: 'select', ru: 'Сфера', en: 'Field', options: [opt('sales', 'Продажи', 'Sales'), opt('food', 'Рестораны', 'Restaurants'), opt('hotel', 'Отели и туризм', 'Hotels & travel'), opt('beauty', 'Красота', 'Beauty'), opt('office', 'Офис', 'Office'), opt('driver', 'Водители и доставка', 'Drivers & delivery'), opt('build', 'Стройка и ремонт', 'Construction'), opt('house', 'Дом и дети', 'Home & childcare'), opt('it', 'IT и маркетинг', 'IT & marketing'), opt('other', 'Другое', 'Other')] },
  { key: 'salary_to', type: 'number', max: 1e6, filter: false, hidden: true, ru: 'Зарплата до', en: 'Salary to' },
  { key: 'per', type: 'select', filter: false, hidden: true, ru: 'Оплата', en: 'Paid', options: [opt('month', 'в месяц', 'per month'), opt('day', 'в день', 'per day'), opt('hour', 'в час', 'per hour')] },
  { key: 'schedule', type: 'select', ru: 'График', en: 'Schedule', options: [opt('5_2', '5/2', '5/2'), opt('6_1', '6/1', '6/1'), opt('shifts', 'Сменный', 'Shifts'), opt('flex', 'Свободный', 'Flexible')] },
  { key: 'exp', type: 'select', ru: 'Опыт', en: 'Experience', options: [opt('none', 'Без опыта', 'No experience'), opt('1', 'От 1 года', '1+ year'), opt('3', 'От 3 лет', '3+ years')] },
  { key: 'visa', type: 'select', when: { kind: 'vacancy' }, ru: 'Виза', en: 'Visa', options: [opt('company', 'От компании', 'From the company', { ru: 'Виза от компании', en: 'Company visa' }), opt('own', 'Нужна своя', 'Own visa needed', { ru: 'Нужна своя виза', en: 'Own visa needed' })] },
  { key: 'housing', type: 'select', when: { kind: 'vacancy' }, ru: 'Жильё', en: 'Accommodation', options: [opt('yes', 'Предоставляют', 'Provided', { ru: 'С жильём', en: 'With accommodation' }), opt('no', 'Нет', 'No', { ru: 'Без жилья', en: 'No accommodation' })] },
  { key: 'has_visa', type: 'select', when: { kind: 'resume' }, ru: 'Моя виза', en: 'My visa', options: [opt('yes', 'Есть', 'Yes', { ru: 'Своя виза есть', en: 'Has a visa' }), opt('no', 'Нужна', 'Needed', { ru: 'Нужна виза', en: 'Needs a visa' })] },
];
const SERVICE_FIELDS = [
  { key: 'unit', type: 'select', filter: false, hidden: true, ru: 'Цена за', en: 'Price per', options: [opt('from', 'от', 'from'), opt('hour', 'за час', 'per hour'), opt('job', 'за работу', 'per job')] },
  { key: 'visit', type: 'select', ru: 'Где', en: 'Where', options: [opt('client', 'Выезд к клиенту', 'I come to you'), opt('own', 'У себя', 'At my place'), opt('both', 'Выезд и у себя', 'Both'), opt('online', 'Онлайн', 'Online')] },
  { key: 'langs', type: 'multi', ru: 'Языки', en: 'Languages', options: [opt('ru', 'Русский', 'Russian'), opt('en', 'Английский', 'English'), opt('ar', 'Арабский', 'Arabic'), opt('hi', 'Хинди', 'Hindi')] },
  { key: 'hours', type: 'text', filter: false, max: 60, ru: 'Дни и часы', en: 'Days and hours', placeholder: { ru: 'Пн–Сб, 9:00–20:00', en: 'Mon–Sat, 9:00–20:00' } },
];

// ---- Car rental: only partner companies post here (server/src/partners.js) ----
const RENT_BRANDS = ['Toyota', 'Nissan', 'Kia', 'Hyundai', 'Mitsubishi', 'MG', 'Mazda', 'Honda', 'Suzuki', 'Renault', 'Peugeot', 'Chevrolet', 'Ford', 'GMC', 'Cadillac', 'Jeep', 'Lexus', 'Infiniti', 'Genesis', 'BMW', 'Mercedes-Benz', 'Audi', 'Volkswagen', 'Porsche', 'Land Rover', 'Tesla', 'BYD', 'Jetour', 'Geely', 'Changan', 'Maserati', 'Bentley', 'Rolls-Royce', 'Ferrari', 'Lamborghini', 'McLaren', 'Other'];
const RENT_FIELDS = [
  { key: 'model', type: 'text', req: true, ru: 'Модель', en: 'Model', placeholder: 'Land Cruiser', max: 40 },
  { key: 'klass', type: 'select', req: true, ru: 'Класс', en: 'Class', options: [opt('economy', 'Эконом', 'Economy'), opt('sedan', 'Седан', 'Sedan'), opt('suv', 'Внедорожник', 'SUV'), opt('luxury', 'Люкс', 'Luxury'), opt('sport', 'Спорт', 'Sports'), opt('van', 'Минивэн', 'Van')] },
  { key: 'price_week', type: 'number', max: 1e6, unit: 'aed', filter: false, hidden: true, ru: 'Цена за неделю', en: 'Price per week' },
  { key: 'price_month', type: 'number', max: 1e6, unit: 'aed', filter: false, hidden: true, ru: 'Цена за месяц', en: 'Price per month' },
  { key: 'km_month', type: 'number', max: 1e5, unit: 'km', filter: false, when: { price_month: '*' }, ru: 'Лимит км в месяц', en: 'Mileage limit per month' },
  { key: 'km_extra', type: 'number', max: 1000, unit: 'aed', filter: false, when: { price_month: '*' }, ru: 'Лишний км', en: 'Extra km' },
  { key: 'deposit', type: 'number', req: true, max: 1e5, unit: 'aed', ru: 'Депозит', en: 'Deposit', hint: { ru: '0 — без депозита', en: '0 means no deposit' }, pick: [opt('0', 'Без депозита', 'No deposit')] },
  { key: 'min_days', type: 'select', ru: 'Минимальный срок', en: 'Minimum period', options: [opt('1', '1 день', '1 day', { ru: 'От 1 дня', en: 'From 1 day' }), opt('2', '2 дня', '2 days'), opt('3', '3 дня', '3 days'), opt('7', 'Неделя', 'A week'), opt('30', 'Месяц', 'A month')] },
  { key: 'delivery', type: 'select', ru: 'Доставка', en: 'Delivery', options: [opt('free', 'Бесплатно', 'Free', { ru: 'Доставка бесплатно', en: 'Free delivery' }), opt('paid', 'Платно', 'Paid', { ru: 'Доставка платно', en: 'Paid delivery' }), opt('no', 'Нет', 'No', { ru: 'Без доставки', en: 'No delivery' })] },
  { key: 'insurance', type: 'select', ru: 'Страховка', en: 'Insurance', options: [opt('basic', 'Базовая', 'Basic', { ru: 'Базовая страховка', en: 'Basic insurance' }), opt('full', 'Полная', 'Full', { ru: 'Полная страховка', en: 'Full insurance' })] },
  { key: 'min_age', type: 'select', filter: false, ru: 'Возраст водителя', en: 'Driver age', options: [opt('21', 'от 21 года', '21+'), opt('23', 'от 23 лет', '23+'), opt('25', 'от 25 лет', '25+')] },
  { key: 'seats', type: 'select', ru: 'Мест', en: 'Seats', options: [opt('2', '2', '2', { ru: '2 места', en: '2 seats' }), opt('4', '4', '4', { ru: '4 места', en: '4 seats' }), opt('5', '5', '5', { ru: '5 мест', en: '5 seats' }), opt('7', '7', '7', { ru: '7 мест', en: '7 seats' }), opt('8', '8+', '8+', { ru: '8+ мест', en: '8+ seats' })] },
  { key: 'transmission', type: 'select', ru: 'Коробка', en: 'Transmission', options: [opt('auto', 'Автомат', 'Automatic'), opt('manual', 'Механика', 'Manual')] },
];

// fieldsAll: the extra fields apply to every subcategory; goods: a physical item that can be reserved
export const TAXONOMY = [
  {
    key: 'electronics', icon: '📱', ru: 'Электроника', en: 'Electronics', condition: true, brands: ELECTRONICS_BRANDS,
    subs: [s('phones', 'Телефоны', 'Phones'), s('laptops', 'Ноутбуки и ПК', 'Laptops & PCs'), s('tv_audio', 'ТВ и аудио', 'TV & audio'), s('appliances', 'Бытовая техника', 'Home appliances'), s('gaming', 'Игры и консоли', 'Gaming'), s('other', 'Другое', 'Other')],
  },
  {
    key: 'cars', icon: '🚗', ru: 'Авто и мото', en: 'Cars & bikes', condition: true, brands: CAR_BRANDS, year: true, mileage: true, fields: CAR_FIELDS,
    // veh: vehicle sub (year, mileage and extra fields apply); brands overrides the category brand list
    subs: [{ ...s('cars', 'Легковые', 'Cars'), veh: true }, { ...s('suv', 'Внедорожники', 'SUVs'), veh: true }, { ...s('motorcycles', 'Мото', 'Motorcycles'), veh: true, brands: MOTO_BRANDS }, s('parts', 'Запчасти и аксессуары', 'Parts & accessories')],
  },
  { key: RENTAL, icon: '🔑', ru: 'Аренда авто', en: 'Car rental', partner: true, brands: RENT_BRANDS, year: true, fields: RENT_FIELDS, fieldsAll: true, subs: [] },
  {
    key: 'furniture', icon: '🛋️', ru: 'Мебель', en: 'Furniture', condition: true,
    subs: [s('sofas', 'Диваны и кресла', 'Sofas & chairs'), s('beds', 'Кровати и матрасы', 'Beds & mattresses'), s('tables', 'Столы и стулья', 'Tables & chairs'), s('storage', 'Шкафы и комоды', 'Wardrobes & storage'), s('other', 'Другое', 'Other')],
  },
  {
    key: 'home', icon: '🏠', ru: 'Для дома', en: 'Home', condition: true,
    subs: [s('kitchen', 'Кухня', 'Kitchen'), s('decor', 'Декор', 'Decor'), s('tools', 'Инструменты', 'Tools'), s('other', 'Другое', 'Other')],
  },
  {
    key: 'clothes', icon: '👕', ru: 'Одежда', en: 'Clothes', condition: true,
    subs: [s('women', 'Женская', 'Women'), s('men', 'Мужская', 'Men'), s('shoes', 'Обувь', 'Shoes'), s('bags', 'Сумки и аксессуары', 'Bags & accessories')],
  },
  {
    key: 'kids', icon: '🧸', ru: 'Детям', en: 'Kids', condition: true,
    subs: [s('clothes', 'Одежда', 'Clothes'), s('toys', 'Игрушки', 'Toys'), s('gear', 'Коляски и автокресла', 'Strollers & car seats'), s('other', 'Другое', 'Other')],
  },
  {
    key: 'sport', icon: '🚲', ru: 'Спорт и хобби', en: 'Sports & hobbies', condition: true,
    subs: [s('bikes', 'Велосипеды и самокаты', 'Bikes & scooters'), s('fitness', 'Тренажёры и фитнес', 'Fitness'), s('racket', 'Падел и теннис', 'Padel & tennis'), s('water', 'Водный спорт', 'Water sports'), s('music', 'Музыка', 'Music'), s('books', 'Книги и настолки', 'Books & games'), s('other', 'Другое', 'Other')],
  },
  {
    key: 'services', icon: '🛠️', ru: 'Услуги', en: 'Services', fields: SERVICE_FIELDS, fieldsAll: true,
    subs: [s('repair', 'Ремонт', 'Repair'), s('cleaning', 'Уборка', 'Cleaning'), s('beauty', 'Красота', 'Beauty'), s('moving', 'Переезд и доставка', 'Moving & delivery'), s('tutoring', 'Обучение', 'Tutoring'), s('photo', 'Фото и видео', 'Photo & video'), s('other', 'Другое', 'Other')],
  },
  {
    key: 'jobs', icon: '💼', ru: 'Работа', en: 'Jobs', fields: JOB_FIELDS, fieldsAll: true,
    subs: [s('full_time', 'Полная занятость', 'Full-time'), s('part_time', 'Подработка', 'Part-time'), s('freelance', 'Фриланс', 'Freelance')],
  },
  { key: 'free', icon: '🎁', ru: 'Отдам даром', en: 'Free stuff', subs: [] },
  { key: 'other', icon: '📦', ru: 'Прочее', en: 'Other', subs: [] },
];

export const CATEGORY_MAP = Object.fromEntries(TAXONOMY.map((c) => [c.key, c]));

// Emirates and areas. Area is mandatory when posting. Names: ru / en.
// Area names are shown in English for both languages (clearer for everyone).
const a = (key, _ru, en) => ({ key, ru: en, en });
const OTHER = { key: 'other', ru: 'Другой район', en: 'Other area' };

export const LOCATIONS = [
  {
    key: 'dubai', ru: 'Dubai', en: 'Dubai',
    areas: [
      a('marina', 'Марина', 'Dubai Marina'), a('jlt', 'JLT', 'JLT'), a('jbr', 'JBR', 'JBR'),
      a('palm', 'Палм Джумейра', 'Palm Jumeirah'), a('downtown', 'Даунтаун', 'Downtown'),
      a('business_bay', 'Бизнес-Бэй', 'Business Bay'), a('difc', 'DIFC', 'DIFC'),
      a('jumeirah', 'Джумейра', 'Jumeirah'), a('al_barsha', 'Аль-Барша', 'Al Barsha'),
      a('dubai_hills', 'Дубай Хиллс', 'Dubai Hills'), a('arabian_ranches', 'Арабиан Ранчес', 'Arabian Ranches'),
      a('jvc', 'JVC', 'JVC'), a('jvt', 'JVT', 'JVT'), a('sports_city', 'Спортс Сити', 'Sports City'),
      a('motor_city', 'Мотор Сити', 'Motor City'), a('silicon_oasis', 'Силикон Оазис', 'Silicon Oasis'),
      a('discovery_gardens', 'Дискавери Гарденс', 'Discovery Gardens'), a('international_city', 'Интернешнл Сити', 'International City'),
      a('deira', 'Дейра', 'Deira'), a('bur_dubai', 'Бур-Дубай', 'Bur Dubai'), a('karama', 'Карама', 'Karama'),
      a('al_quoz', 'Аль-Кос', 'Al Quoz'), a('mirdif', 'Мирдиф', 'Mirdif'), a('al_nahda', 'Аль-Нахда', 'Al Nahda'),
      a('dubai_south', 'Дубай Саут', 'Dubai South'), a('jebel_ali', 'Джебель-Али', 'Jebel Ali'),
      a('damac_hills', 'Дамак Хилс', 'Damac Hills'), a('damac_hills_2', 'Дамак Хилс 2', 'Damac Hills 2'),
      a('arjan', 'Арджан', 'Arjan'), a('al_furjan', 'Аль-Фурджан', 'Al Furjan'), a('dubailand', 'Дубайленд', 'Dubailand'),
      a('jumeirah_park', 'Джумейра Парк', 'Jumeirah Park'), a('jumeirah_islands', 'Джумейра Айлендс', 'Jumeirah Islands'),
      a('emirates_hills', 'Эмирейтс Хиллс', 'Emirates Hills'), a('springs_meadows', 'Спрингс / Медоуз', 'Springs / Meadows'),
      a('greens_lakes', 'Гринс / Лейкс', 'Greens / Lakes'), a('barsha_heights', 'Барша Хайтс (TECOM)', 'Barsha Heights (TECOM)'),
      a('town_square', 'Таун Сквер', 'Town Square'), a('creek_harbour', 'Крик Харбор', 'Dubai Creek Harbour'),
      a('meydan', 'Мейдан', 'Meydan'), a('mbr_city', 'MBR Сити', 'MBR City'), a('sobha_hartland', 'Собха Хартланд', 'Sobha Hartland'),
      a('tilal_al_ghaf', 'Тилал аль-Гаф', 'Tilal Al Ghaf'), a('damac_lagoons', 'Дамак Лагунс', 'Damac Lagoons'),
      a('villanova', 'Вилланова', 'Villanova'), a('the_valley', 'Зе Вэлли', 'The Valley'),
      a('al_satwa', 'Аль-Сатва', 'Al Satwa'), a('umm_suqeim', 'Умм-Сукейм', 'Umm Suqeim'), a('al_safa', 'Аль-Сафа', 'Al Safa'),
      a('city_walk', 'Сити Волк', 'City Walk'), a('bluewaters', 'Блюуотерс', 'Bluewaters'), a('la_mer', 'Ла Мер', 'La Mer'),
      a('production_city', 'Продакшн Сити (IMPZ)', 'Production City (IMPZ)'), a('studio_city', 'Студио Сити', 'Studio City'),
      a('academic_city', 'Академик Сити', 'Academic City'), a('investment_park', 'Dubai Investment Park', 'Dubai Investment Park'),
      a('al_qusais', 'Аль-Кусайс', 'Al Qusais'), a('al_warqa', 'Аль-Варка', 'Al Warqa'), a('rashidiya', 'Рашидия', 'Al Rashidiya'),
      a('nad_al_sheba', 'Над-аль-Шеба', 'Nad Al Sheba'), a('ras_al_khor', 'Рас-эль-Хор', 'Ras Al Khor'),
      a('al_mamzar', 'Аль-Мамзар', 'Al Mamzar'), a('port_saeed', 'Порт-Саид', 'Port Saeed'), a('hor_al_anz', 'Хор-аль-Анз', 'Hor Al Anz'),
      a('dubai_islands', 'Дубай Айлендс', 'Dubai Islands'), a('world_islands', 'Острова Мира', 'World Islands'),
      OTHER,
    ],
  },
  {
    key: 'sharjah', ru: 'Sharjah', en: 'Sharjah',
    areas: [a('al_nahda', 'Аль-Нахда', 'Al Nahda'), a('al_majaz', 'Аль-Маджаз', 'Al Majaz'), a('al_khan', 'Аль-Хан', 'Al Khan'), a('al_taawun', 'Аль-Таавун', 'Al Taawun'), a('muwaileh', 'Муваиле', 'Muwaileh'), a('rolla', 'Ролла', 'Rolla'), a('aljada', 'Аль-Джада', 'Aljada'), a('tilal_city', 'Тилал Сити', 'Tilal City'), a('maryam_island', 'Остров Марьям', 'Maryam Island'), a('al_qasimia', 'Аль-Касимия', 'Al Qasimia'), a('university_city', 'Университетский город', 'University City'), a('industrial', 'Промзона', 'Industrial Area'), OTHER],
  },
  {
    key: 'abu_dhabi', ru: 'Abu Dhabi', en: 'Abu Dhabi',
    areas: [a('city', 'Центр', 'City center'), a('yas', 'Яс', 'Yas Island'), a('saadiyat', 'Саадият', 'Saadiyat'), a('reem', 'Аль-Рим', 'Al Reem'), a('khalifa_city', 'Халифа-Сити', 'Khalifa City'), a('mussafah', 'Муссафа', 'Mussafah'), a('al_ain', 'Аль-Айн', 'Al Ain'), a('al_raha', 'Аль-Раха', 'Al Raha Beach'), a('al_reef', 'Аль-Риф', 'Al Reef'), a('masdar', 'Масдар Сити', 'Masdar City'), a('mbz_city', 'MBZ Сити', 'Mohammed Bin Zayed City'), a('shakhbout', 'Шахбут Сити', 'Shakhbout City'), a('al_maryah', 'Аль-Марья', 'Al Maryah Island'), a('corniche', 'Корниш', 'Corniche'), a('al_bateen', 'Аль-Батин', 'Al Bateen'), a('hudayriyat', 'Худайрият', 'Hudayriyat'), OTHER],
  },
  { key: 'ajman', ru: 'Ajman', en: 'Ajman', areas: [a('city', 'Аджман', 'Ajman City'), a('nuaimiya', 'Аль-Нуаймия', 'Al Nuaimiya'), a('rawda', 'Аль-Равда', 'Al Rawda'), OTHER] },
  { key: 'rak', ru: 'Ras Al Khaimah', en: 'Ras Al Khaimah', areas: [a('city', 'Рас-эль-Хайма', 'RAK City'), a('al_hamra', 'Аль-Хамра', 'Al Hamra'), a('marjan', 'Аль-Марджан', 'Al Marjan Island'), OTHER] },
  { key: 'fujairah', ru: 'Fujairah', en: 'Fujairah', areas: [a('city', 'Фуджейра', 'Fujairah City'), a('dibba', 'Дибба', 'Dibba'), OTHER] },
  { key: 'uaq', ru: 'Umm Al Quwain', en: 'Umm Al Quwain', areas: [a('city', 'Умм-эль-Кайвайн', 'UAQ City'), OTHER] },
];

export const LOCATION_MAP = Object.fromEntries(LOCATIONS.map((e) => [e.key, e]));
export const validLocation = (emirate, area) => !!LOCATION_MAP[emirate]?.areas.some((x) => x.key === area);
