// Prices for paid promotion, in Telegram Stars (XTR). Since v14: the old list minus 35%, rounded to 5. Edit this file to change prices or durations.
// product key -> what it activates and how long/how much.
//   kind:  'top' | 'highlight' | 'bump' (one-off, the "1" in its price is not a number of days)
//   scope: 'all' | 'area' | 'area_cat'  (top only)
//   bundleHighlight: also switch on the coloured card for the same period
//   prices: { days: stars }
export const POOL_SIZE = 4; // max paid listings queued per top zone; 1 is shown at a time and they rotate

export const PRODUCTS = {
  bump:        { kind: 'bump',      scope: 'all',      prices: { 1: 50 } }, // one-off: back to the top of the ordinary feed
  highlight:   { kind: 'highlight', scope: 'all',      prices: { 1: 65, 3: 130, 7: 230 } },
  top_area_cat:{ kind: 'top',       scope: 'area_cat', prices: { 1: 100, 3: 230, 7: 325 } },
  top_area:    { kind: 'top',       scope: 'area',     prices: { 1: 100, 3: 325 } },
  top_all:     { kind: 'top',       scope: 'all',      prices: { 1: 200, 3: 400, 7: 1000 }, bundleHighlight: true },
};

export const priceOf = (product, days) => PRODUCTS[product]?.prices?.[days] ?? null;
