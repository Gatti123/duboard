// What people see in Telegram before they open the app. Applied by the admin command /setup.
// Limits: description 512 characters, about 120.
export const PROFILE = {
  ru: {
    about: 'Объявления Дубая в Telegram: техника, авто, мебель, услуги, работа. Бесплатно, на русском и английском.',
    description: `Duboard — доска объявлений Дубая и ОАЭ прямо в Telegram.

• Техника, авто, мебель, вещи для дома и детей, услуги, работа
• Поиск по району, цене и категории
• С продавцом говорите напрямую, без посредников
• Каждое объявление проверяет модератор
• Подать объявление можно бесплатно

Недвижимости здесь нет. Нажмите «Старт», чтобы открыть.`,
  },
  en: {
    about: 'Dubai classifieds in Telegram: electronics, cars, furniture, services, jobs. Free, in English and Russian.',
    description: `Duboard is a classifieds board for Dubai and the UAE, right inside Telegram.

• Electronics, cars, furniture, home and kids, services, jobs
• Search by area, price and category
• Talk to the seller directly, no middlemen
• Every listing is checked by a moderator
• Posting is free

No real estate here. Tap Start to open.`,
  },
};
export const COMMANDS = {
  ru: [['start', 'Открыть Duboard'], ['help', 'Помощь и контакты'], ['paysupport', 'Вопросы по оплате'], ['privacy', 'Конфиденциальность и условия'], ['stop', 'Отключить новости']],
  en: [['start', 'Open Duboard'], ['help', 'Help and contacts'], ['paysupport', 'Payment questions'], ['privacy', 'Privacy and terms'], ['stop', 'Turn off news']],
};
