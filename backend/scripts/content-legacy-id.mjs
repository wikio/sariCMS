const PREFIXES_BY_TABLE = {
  careers: ['careers', 'career', 'care'],
  authors: ['authors', 'author', 'auth'],
  events: ['events', 'event', 'even'],
  hero_slides: ['hero_slides', 'hero', 'slide'],
  news_articles: ['news_articles', 'news', 'article'],
  pages: ['pages', 'page'],
  partners: ['partners', 'partner', 'part'],
  products: ['products', 'product', 'prod'],
  services: ['services', 'service', 'serv'],
  solutions: ['solutions', 'solution', 'solu', 'sol'],
  testimonials: ['testimonials', 'testimonial', 'test'],
};

function normalizedId(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? String(number) : null;
}

/** Only transform explicit module-numeric legacy IDs; opaque legacy keys stay unchanged. */
export function remapModuleLegacyId(table, legacyId, oldParentId, newParentId) {
  const oldId = normalizedId(oldParentId);
  const newId = normalizedId(newParentId);
  if (typeof legacyId !== 'string' || oldId === null || newId === null) return legacyId;
  const prefixes = PREFIXES_BY_TABLE[table];
  if (!prefixes) return legacyId;
  const match = legacyId.trim().match(/^([a-z][a-z0-9_-]*)-(\d+)$/i);
  if (!match || !prefixes.some((prefix) => prefix.toLowerCase() === match[1].toLowerCase())) return legacyId;
  if (normalizedId(match[2]) !== oldId) return legacyId;
  return `${match[1]}-${newId}`;
}

/** Normalize a recognized module-parent key to the selected translation root ID. */
export function normalizeModuleLegacyId(table, legacyId, parentId) {
  const parent = normalizedId(parentId);
  if (parent === null || typeof legacyId !== 'string') return legacyId;
  const prefixes = PREFIXES_BY_TABLE[table];
  if (!prefixes) return legacyId;
  const match = legacyId.trim().match(/^([a-z][a-z0-9_-]*)-(\d+)$/i);
  if (!match || !prefixes.some((prefix) => prefix.toLowerCase() === match[1].toLowerCase())) return legacyId;
  if (normalizedId(match[2]) === parent) return legacyId.trim();
  return `${match[1]}-${parent}`;
}
