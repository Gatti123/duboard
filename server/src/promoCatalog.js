// Prices for paid promotion, in Telegram Stars (XTR). Edit this file to change prices or durations.
// product key -> what it activates and how long/how much.
//   kind:  'top' | 'highlight' | 'bump' (one-off, the "1" in its price is not a number of days) | 'kit'
//   scope: where a top shows. It never leaves the places the listing itself belongs to:
//          'all'  - the main feed, its category and its area
//          'cat'  - only when its category is open
//          'area' - only when its area is chosen
//          ('area_cat' is the old "area + category" zone: no longer sold, running ones finish as they are)
//   bundleHighlight: also switch on the coloured card for the same period
//   bumps: days after the purchase when the listing is moved up by itself
//   prices: { days: stars }
export const POOL_SIZE = 10; // max paid listings per top zone
export const TOP_EVERY = 10; // a paid listing on top of the feed, then after every 10 ordinary ones

export const PRODUCTS = {
  bump:      { kind: 'bump',      scope: 'all',  prices: { 1: 50 } }, // one-off: back to the top of the ordinary feed
  highlight: { kind: 'highlight', scope: 'all',  prices: { 1: 65, 3: 130, 7: 230 } },
  top_area:  { kind: 'top',       scope: 'area', prices: { 3: 120, 7: 230 } },
  top_cat:   { kind: 'top',       scope: 'cat',  prices: { 3: 180, 7: 350 } },
  top_all:   { kind: 'top',       scope: 'all',  prices: { 3: 300, 7: 600 } },
  fast:      { kind: 'kit',       scope: 'all',  prices: { 7: 750 }, bundleHighlight: true, bumps: [2, 4, 6] }, // "Sell faster"
};

export const priceOf = (product, days) => PRODUCTS[product]?.prices?.[days] ?? null;
