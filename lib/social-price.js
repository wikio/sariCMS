const DZD_SYMBOL = 'DA';
const CURRENCY_MARKERS = /\b(?:DZD|EUR|USD|MAD|TND|DA|DH|DT)\b|[€$£¥]|دج/giu;

/** Normalize product prices for social cards to the site's Algerian dinar convention. */
export function formatSocialProductPrice(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';

  let hasCurrency = false;
  const replaced = raw.replace(CURRENCY_MARKERS, () => {
    hasCurrency = true;
    return DZD_SYMBOL;
  });
  if (hasCurrency) return replaced.replace(/\s{2,}/g, ' ').trim();

  // Product prices are stored as strings in the CMS; numeric values without a
  // symbol still represent DZD. Keep non-price labels (for example, “Sur devis”)
  // untouched so the configurable fallback label remains meaningful.
  if (/\d/.test(raw) && !/sur\s+devis|quote|حسب\s+العرض/i.test(raw)) return `${raw} ${DZD_SYMBOL}`;
  return raw;
}
