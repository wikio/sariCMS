// lib/data.ts
import type {
  Config,
  Menu,
  Product,
  Event,
  News,
  Author,
  Career,
  Service,
  Testimonial,
  Partner,
  Legal,
  GenericContent,
  ConstructorPage,
  VerificationCode,
  HeroSlide,
  SolutionCategory,
} from '@/types';
import { CMS_BROWSE_LIMIT, cmsPagedList, cmsPublicList, cmsPublicOne, cmsPublicTranslations, cmsFetch } from '@/lib/cms';
import { decodeBuilderDoc } from '@/lib/builder-doc';
import { LEGAL_DOC_TYPES, isLegalDocRow, legalDocTypeOf, type LegalDocType } from '@/lib/legal-docs';
import { asPublicId, matchesEntity } from '@/lib/ids';
import { findByRouteKey } from '@/lib/entity-url';
import { normalizeMediaUrl } from '@/lib/media-url';
import {
  applyAutoMenus,
  isPublished,
  usedAutoSources,
  type AutoEntity,
  type AutoSource,
  type MenuNode,
} from '@/lib/menu-auto';

/**
 * Durée de vie des données mises en cache, en millisecondes.
 *
 * Ce cache vit dans le module, donc côté serveur il dure aussi longtemps que le
 * processus Node. Sans expiration, une modification faite dans l'administration
 * n'apparaissait sur la vitrine qu'après un redémarrage complet : le contenu
 * était bien enregistré et bien renvoyé par l'API, mais jamais relu.
 *
 * Trente secondes par défaut : assez pour qu'une navigation n'ouvre pas une
 * nouvelle vague d'appels au CMS à chaque page vue (chaque rendu appelait
 * `contact`, `menus`, `news`, `events`…), assez court pour qu'un enregistrement
 * de l'administration paraisse à la requête suivante après ce délai. `0`
 * désactive la mise en cache ; `CMS_CACHE_TTL` (millisecondes) règle la durée.
 */
const CACHE_TTL_MS = (() => {
  const raw = Number(process.env.CMS_CACHE_TTL ?? process.env.NEXT_PUBLIC_CMS_CACHE_TTL);
  return Number.isFinite(raw) && raw >= 0 ? raw : 30_000;
})();

type CacheEntry = { value: unknown; expiresAt: number };

const dataCache = new Map<string, CacheEntry>();

/**
 * Requêtes en cours, par clé.
 *
 * Un même écran demande souvent la même donnée deux fois au même instant : les
 * métadonnées et le layout appellent tous deux `getConfig`, deux composants
 * montés ensemble demandent le même menu, et en développement le double
 * montage des effets rejoue chaque `useEffect`. Sans cette carte, chacun ouvrait
 * sa propre requête — le `contact` était lu deux fois, parfois plus, par
 * affichage. Le premier appel part, les suivants attendent sa promesse ; elle
 * est retirée dès qu'elle est réglée, de sorte qu'un échec n'est jamais rejoué
 * aux appelants suivants.
 */
const inFlight = new Map<string, Promise<unknown>>();

function once<T>(cacheKey: string, run: () => Promise<T>): Promise<T> {
  const pending = inFlight.get(cacheKey) as Promise<T> | undefined;
  if (pending) return pending;
  const task = run();
  inFlight.set(cacheKey, task);
  const release = () => {
    if (inFlight.get(cacheKey) === task) inFlight.delete(cacheKey);
  };
  task.then(release, release);
  return task;
}

/** Valeur encore valide pour cette clé, ou `undefined` si absente/expirée. */
function cacheGet(cacheKey: string): unknown | undefined {
  const hit = dataCache.get(cacheKey);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    dataCache.delete(cacheKey);
    console.info(`[data-cache] expired key=${cacheKey}`);
    return undefined;
  }
  console.info(`[data-cache] hit key=${cacheKey} ttlMs=${hit.expiresAt - Date.now()}`);
  return hit.value;
}

async function loadData<T>(locale: string, key: string, fallback: T): Promise<T> {
  const cacheKey = `${locale}_local_${key}`;

  const cached = cacheGet(cacheKey);
  if (cached !== undefined) {
    return cached as T;
  }

  return once(cacheKey, async () => {
    try {
      const data = await import(`@/data/${locale}/${key}.json`);
      const result = (data.default || fallback) as T;
      console.warn(`[data-source] source=local locale=${locale} key=${key} reason=explicit-local-loader`);
      cacheSet(locale, `local_${key}`, result);
      return result;
    } catch (error) {
      console.warn(`[data-source] source=local-fallback locale=${locale} key=${key} reason=file-not-found`, error);
      return fallback;
    }
  });
}

function cacheSet<T>(locale: string, key: string, value: T): T {
  // TTL nul : on ne mémorise rien, chaque appel repart de la source.
  if (CACHE_TTL_MS <= 0) return value;
  dataCache.set(`${locale}_${key}`, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

async function fromCmsOrJson<T>(
  locale: string,
  key: string,
  fallback: T,
  loader: () => Promise<T | null | undefined>,
): Promise<T> {
  const cacheKey = `${locale}_${key}`;
  const cached = cacheGet(cacheKey);
  if (cached !== undefined) return cached as T;
  return once(cacheKey, async () => {
    try {
      const remote = await loader();
      if (remote !== null && remote !== undefined) {
        const count = Array.isArray(remote) ? remote.length : 'object';
        console.info(`[data-source] source=cms locale=${locale} key=${key} rows=${count}`);
        // Une réponse vide est une réponse valide de la base : ne jamais la
        // remplacer par l'ancien fichier local, qui masque les mises à jour.
        return cacheSet(locale, key, remote);
      }
      console.warn(`[data-source] source=local-fallback locale=${locale} key=${key} reason=cms-returned-null`);
    } catch (error) {
      console.error(`[data-source] source=local-fallback locale=${locale} key=${key} reason=cms-error`, error);
    }
    return loadData<T>(locale, key, fallback);
  });
}

function mapProduct(row: Record<string, unknown>): Product {
  return {
    id: asPublicId(row),
    locale: row.locale ? String(row.locale) : undefined,
    legacyId: row.legacyId ? String(row.legacyId) : undefined,
    parentId: row.parentId !== null && row.parentId !== undefined ? (row.parentId as number | string) : undefined,
    name: String(row.name ?? ''),
    category: String(row.category ?? ''),
    price: String(row.price ?? ''),
    shortDesc: String(row.shortDesc ?? ''),
    fullDesc: row.fullDesc ? String(row.fullDesc) : undefined,
    image: String(row.image ?? ''),
    gallery: Array.isArray(row.gallery) ? (row.gallery as string[]) : undefined,
    inStock: row.inStock !== false,
    deliveryTime: row.deliveryTime ? String(row.deliveryTime) : undefined,
    features: Array.isArray(row.features) ? (row.features as string[]) : undefined,
    specs: (row.specs as Record<string, string>) || undefined,
    options: Array.isArray(row.options) ? (row.options as Product['options']) : undefined,
    catalogPdf: row.catalogPdf ? String(row.catalogPdf) : undefined,
    slug: row.slug ? String(row.slug) : undefined,
    status: row.status ? String(row.status) : undefined,
  };
}

function mapNews(row: Record<string, unknown>, requestedLocale = 'fr'): News {
  return {
    id: asPublicId(row),
    locale: row.locale ? String(row.locale) : requestedLocale,
    title: String(row.title ?? ''),
    category: String(row.category ?? ''),
    date: String(row.date ?? row.publishedAt ?? ''),
    author: row.authorName ? String(row.authorName) : row.author ? String(row.author) : undefined,
    authorId: row.authorId !== null && row.authorId !== undefined ? (row.authorId as number | string) : undefined,
    shortDesc: String(row.shortDesc ?? ''),
    fullContent: row.fullContent ? String(row.fullContent) : undefined,
    image: String(row.image ?? ''),
    readTime: row.readTime ? String(row.readTime) : undefined,
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : undefined,
    sujet: row.sujet ? String(row.sujet) : undefined,
    classification: row.classification ? String(row.classification) : undefined,
    slug: row.slug ? String(row.slug) : undefined,
    legacyId: row.legacyId ? String(row.legacyId) : undefined,
    parentId: row.parentId !== null && row.parentId !== undefined ? (row.parentId as number | string) : undefined,
  };
}

function mapEvent(row: Record<string, unknown>): Event {
  const agenda = Array.isArray(row.agenda)
    ? (row.agenda as Array<string | { title?: string }>).map((item) =>
        typeof item === 'string' ? item : String(item?.title ?? ''),
      )
    : undefined;
  return {
    id: asPublicId(row),
    locale: row.locale ? String(row.locale) : 'fr',
    title: String(row.title ?? ''),
    type: String(row.type ?? ''),
    date: String(row.date ?? ''),
    startDate: row.startDate ? String(row.startDate) : undefined,
    endDate: row.endDate ? String(row.endDate) : undefined,
    location: String(row.location ?? ''),
    shortDesc: String(row.shortDesc ?? ''),
    fullContent: row.fullContent ? String(row.fullContent) : undefined,
    image: String(row.image ?? ''),
    agenda,
    isSariEvent: row.isSariEvent === undefined || row.isSariEvent === null
      ? true
      : row.isSariEvent === true || row.isSariEvent === 1 || row.isSariEvent === '1' || row.isSariEvent === 'true',
    registrationUrl: row.registrationUrl ? String(row.registrationUrl) : undefined,
    slug: row.slug ? String(row.slug) : undefined,
    legacyId: row.legacyId ? String(row.legacyId) : undefined,
    parentId: row.parentId !== null && row.parentId !== undefined ? (row.parentId as number | string) : undefined,
  };
}

function mapCareer(row: Record<string, unknown>): Career {
  return {
    id: asPublicId(row),
    locale: row.locale ? String(row.locale) : undefined,
    legacyId: row.legacyId ? String(row.legacyId) : undefined,
    parentId: row.parentId !== null && row.parentId !== undefined ? (row.parentId as number | string) : undefined,
    slug: row.slug ? String(row.slug) : undefined,
    status: row.status ? String(row.status) : undefined,
    deletedAt: row.deletedAt ? String(row.deletedAt) : null,
    title: String(row.title ?? ''),
    type: String(row.type ?? ''),
    location: String(row.location ?? ''),
    salary: String(row.salary ?? ''),
    shortDesc: String(row.shortDesc ?? ''),
    fullDesc: row.fullDesc ? String(row.fullDesc) : undefined,
    image: row.image ? String(row.image) : undefined,
    typeTravail: row.typeTravail ? String(row.typeTravail) : undefined,
    mission: row.mission ? String(row.mission) : undefined,
    objectifs: Array.isArray(row.objectifs) ? (row.objectifs as string[]) : undefined,
    prerequis: Array.isArray(row.prerequis) ? (row.prerequis as string[]) : undefined,
    experience: row.experience ? String(row.experience) : undefined,
    workflow: Array.isArray(row.workflow) ? (row.workflow as string[]) : undefined,
    benefits: Array.isArray(row.benefits) ? (row.benefits as string[]) : undefined,
    contact: row.contact ? String(row.contact) : undefined,
    applyAuth: (row.applyAuth as Career['applyAuth']) || 'inherit',
  };
}

function mapService(row: Record<string, unknown>): Service {
  return {
    id: asPublicId(row),
    // locale + legacyId : indispensables au changement de langue, qui relie
    // les versions d'une même fiche par leur legacyId.
    locale: row.locale ? String(row.locale) : undefined,
    legacyId: row.legacyId ? String(row.legacyId) : undefined,
    parentId: row.parentId !== null && row.parentId !== undefined ? (row.parentId as number | string) : undefined,
    title: String(row.title ?? ''),
    icon: String(row.icon ?? ''),
    color: row.color ? String(row.color) : undefined,
    image: row.image ? String(row.image) : undefined,
    shortDesc: String(row.shortDesc ?? ''),
    fullDesc: row.fullDesc ? String(row.fullDesc) : undefined,
    features: Array.isArray(row.features) ? (row.features as string[]) : undefined,
    faq: Array.isArray(row.faq) ? (row.faq as Service['faq']) : undefined,
    slug: row.slug ? String(row.slug) : undefined,
  };
}

function mapTestimonial(row: Record<string, unknown>): Testimonial {
  return {
    id: asPublicId(row),
    name: String(row.name ?? ''),
    role: String(row.role ?? ''),
    clinic: String(row.clinic ?? ''),
    text: String(row.text ?? ''),
    image: String(row.image ?? ''),
    rating: Number(row.rating ?? 5),
  };
}

function mapPartner(row: Record<string, unknown>): Partner {
  return {
    id: asPublicId(row),
    name: String(row.name ?? ''),
    logo: String(row.logo ?? ''),
    category: row.category ? String(row.category) : undefined,
  };
}

function mapHero(row: Record<string, unknown>): HeroSlide {
  return {
    id: asPublicId(row),
    title: String(row.title ?? ''),
    eyebrow: String(row.eyebrow ?? ''),
    subtitle: String(row.subtitle ?? ''),
    description: String(row.description ?? ''),
    image: normalizeMediaUrl(row.image),
    cta: String(row.cta ?? ''),
    ctaLink: String(row.ctaLink ?? ''),
  };
}

function mapSolution(row: Record<string, unknown>): SolutionCategory {
  // productIds peut arriver en JSON string depuis MySQL/Prisma (colonne Json).
  let productIds: Array<string | number> = [];
  if (Array.isArray(row.productIds)) {
    productIds = row.productIds as Array<string | number>;
  } else if (typeof row.productIds === 'string' && row.productIds.trim()) {
    try {
      const parsed = JSON.parse(row.productIds);
      if (Array.isArray(parsed)) productIds = parsed;
    } catch {
      productIds = row.productIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }

  const parseJsonArray = <T,>(value: unknown): T[] | undefined => {
    if (Array.isArray(value)) return value as T[];
    if (typeof value === 'string' && value.trim()) {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed as T[];
      } catch {
        /* valeur non JSON — ignorée */
      }
    }
    return undefined;
  };

  return {
    id: asPublicId(row),
    locale: row.locale ? String(row.locale) : undefined,
    legacyId: row.legacyId ? String(row.legacyId) : undefined,
    parentId: row.parentId !== null && row.parentId !== undefined ? (row.parentId as number | string) : undefined,
    slug: row.slug ? String(row.slug) : undefined,
    title: String(row.title ?? ''),
    shortDesc: String(row.shortDesc ?? ''),
    fullDesc: row.fullDesc ? String(row.fullDesc) : undefined,
    icon: String(row.icon ?? ''),
    image: String(row.image ?? ''),
    color: String(row.color || 'sari-blue'),
    productIds,
    features: parseJsonArray<string>(row.features),
    faq: parseJsonArray<{ q: string; a: string }>(row.faq),
    sortOrder: typeof row.sortOrder === 'number' ? row.sortOrder : undefined,
  };
}

/**
 * Vérifie qu'une ligne CMS correspond à la locale demandée. Les lignes sans
 * `locale` (données héritées) sont conservées pour ne rien casser.
 */
function rowMatchesLocale(row: Record<string, unknown>, locale: string): boolean {
  const rowLocale = String(row.locale ?? '').trim().toLowerCase();
  return !rowLocale || rowLocale === locale.toLowerCase();
}

/**
 * Résout la date de mise à jour d'un document légal : champ `lastUpdate` libre
 * (déjà lisible, ex. « 15 Janvier 2024 ») sinon date technique (`publishedAt`,
 * `updatedAt`) formatée en toutes lettres.
 */
function pickLastUpdate(row?: Record<string, unknown>): string | undefined {
  const raw = row?.lastUpdate ?? row?.publishedAt ?? row?.updatedAt;
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = String(raw);
  // Déjà une date lisible en clair (contient des lettres, pas de forme ISO).
  if (/[a-zA-Z\u00C0-\u024F\u0600-\u06FF]/.test(value) && !/^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function mapMenu(rows: Array<Record<string, unknown>>): Menu {
  if (!rows.length) return { mainMenu: [], footerMenu: { navigation: [], legal: [] }, socialLinks: {} };
  const byLocation = (loc: string) => rows.find((r) => r.location === loc);
  const itemsOf = (loc: string): unknown => {
    const row = byLocation(loc);
    return row?.items ?? [];
  };
  const main = itemsOf('main');
  const footerNav = itemsOf('footer-nav');
  const footerLegal = itemsOf('footer-legal');
  const social = itemsOf('social');
  if (!byLocation('main') && !byLocation('footer-nav') && rows.length === 1) {
    const only = rows[0];
    if (only.items && typeof only.items === 'object' && !Array.isArray(only.items)) {
      return only.items as Menu;
    }
  }
  if (!byLocation('main') && !byLocation('footer-nav') && !byLocation('footer-legal')) {
    return { mainMenu: [], footerMenu: { navigation: [], legal: [] }, socialLinks: {} };
  }
  return {
    mainMenu: Array.isArray(main) ? (main as Menu['mainMenu']) : [],
    footerMenu: {
      navigation: Array.isArray(footerNav) ? (footerNav as Menu['footerMenu']['navigation']) : [],
      legal: Array.isArray(footerLegal) ? (footerLegal as Menu['footerMenu']['legal']) : [],
    },
    socialLinks: social && !Array.isArray(social) ? (social as Record<string, string>) : {},
  };
}

export async function getConfig(locale: string): Promise<Config> {
  const fallback: Config = {
    meta: {
      companyName: 'SARI Système',
      tagline: 'Équipements Médicaux',
      description: "Distribution d'équipements médicaux depuis plus de 20 ans",
      logo: '/logo.png',
      footerLogoWidth: 0,
      footerLogoHeight: 48,
      footerLogoEffect: 'white',
      phone: '+213 21 23 45 67',
      email: 'contact@sari-systeme.dz',
      address: 'Alger, Algérie',
      hours: '',
      social: {
        facebook: 'https://facebook.com/sarisysteme',
        linkedin: 'https://linkedin.com/company/sari-systeme',
        twitter: 'https://twitter.com/sarisysteme',
        youtube: 'https://youtube.com/sarisysteme',
      },
    },
    stats: {
      clients: '500',
      experience: '20',
      support: '24/7',
      satisfaction: '98',
    },
  };

  return fromCmsOrJson(locale, 'config', fallback, async () => {
    try {
      const info = (await cmsFetch<Record<string, unknown>>(`/public/contact?locale=${encodeURIComponent(locale)}`)) || {};
      // Le contrôleur public renvoie `{}` en l'absence de fiche. Une fiche existante
      // peut légitimement contenir des champs vides (par ex. slogan ou téléphone
      // effacé dans l'administration) : ne pas la confondre avec l'absence de ligne.
      if (!info || Object.keys(info).length === 0) return fallback;
      const extras = (info.extras && typeof info.extras === 'object' ? info.extras : {}) as Record<string, unknown>;
      const savedText = (source: Record<string, unknown>, key: string, defaultValue: string) => {
        if (!Object.prototype.hasOwnProperty.call(source, key)) return defaultValue;
        const value = source[key];
        return value === null || value === undefined ? '' : String(value);
      };
      const social = (info.social && typeof info.social === 'object' ? info.social : {}) as Config['meta']['social'];
      const stats = (extras.stats && typeof extras.stats === 'object' ? extras.stats : fallback.stats) as Config['stats'];
      const sharedLogo = savedText(info, 'logo', fallback.meta.logo);
      const extraNumber = (key: string, defaultValue: number, min: number, max: number) => {
        const parsed = Number(extras[key]);
        return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : defaultValue;
      };
      const effect = savedText(extras, 'footerLogoEffect', fallback.meta.footerLogoEffect || 'white');
      const footerLogoEffect = ['original', 'white', 'black', 'grayscale'].includes(effect) ? effect : 'white';
      return {
        meta: {
          companyName: String(info.company || fallback.meta.companyName),
          tagline: savedText(info, 'tagline', fallback.meta.tagline),
          description: savedText(extras, 'description', fallback.meta.description),
          logo: sharedLogo,
          headerLogo: savedText(extras, 'headerLogo', sharedLogo),
          footerLogo: savedText(extras, 'footerLogo', sharedLogo),
          footerLogoWidth: extraNumber('footerLogoWidth', fallback.meta.footerLogoWidth ?? 0, 0, 600),
          footerLogoHeight: extraNumber('footerLogoHeight', fallback.meta.footerLogoHeight ?? 48, 16, 240),
          footerLogoEffect,
          phone: savedText(info, 'phone', fallback.meta.phone),
          email: savedText(info, 'email', fallback.meta.email),
          address: savedText(info, 'address', fallback.meta.address),
          hours: savedText(info, 'hours', fallback.meta.hours),
          social: { ...fallback.meta.social, ...social },
        },
        stats,
      };
    } catch {
      return null;
    }
  });
}

/**
 * Charge les listes nécessaires aux sous-menus générés.
 *
 * Seuls les modules réellement référencés par une règle sont chargés, et en
 * parallèle : un menu sans sous-menu automatique ne coûte aucune requête
 * supplémentaire.
 */
async function loadAutoDatasets(
  sources: AutoSource[],
  locale: string,
): Promise<Partial<Record<AutoSource, AutoEntity[]>>> {
  if (!sources.length) return {};
  const loaders: Record<AutoSource, (l: string) => Promise<unknown[]>> = {
    solutions: getSolutionCategories,
    services: getServices,
    products: getProducts,
    news: getNews,
    events: getEvents,
  };
  const entries = await Promise.all(
    sources.map(async (source) => {
      try {
        return [source, (await loaders[source](locale)) as AutoEntity[]] as const;
      } catch {
        // Un module indisponible ne doit pas faire disparaître tout le menu :
        // le lien parent reste, simplement sans sous-menu.
        return [source, [] as AutoEntity[]] as const;
      }
    }),
  );
  return Object.fromEntries(entries) as Partial<Record<AutoSource, AutoEntity[]>>;
}

/**
 * Développe les sous-menus générés d'un menu déjà chargé.
 *
 * Exporté pour que l'aperçu de l'administration applique exactement la même
 * résolution que la vitrine.
 */
export async function expandAutoMenus(menu: Menu, locale: string): Promise<Menu> {
  const main = (menu.mainMenu || []) as MenuNode[];
  const nav = (menu.footerMenu?.navigation || []) as MenuNode[];
  const legal = (menu.footerMenu?.legal || []) as MenuNode[];
  const sources = [...new Set([...usedAutoSources(main), ...usedAutoSources(nav)])];

  // Même sans règle « auto », il faut traverser les listes : l'éditeur de menus
  // enregistre `submenu: []` sur chaque entrée, y compris celles qui n'ont pas
  // de sous-menu. Or un tableau vide est vrai en JavaScript, donc le header
  // affichait un chevron et ouvrait un panneau vide sur ces entrées. On
  // normalise systématiquement le tableau vide en `undefined`.
  const datasets = sources.length ? await loadAutoDatasets(sources, locale) : {};
  return {
    ...menu,
    mainMenu: applyAutoMenus(main, datasets, locale) as Menu['mainMenu'],
    footerMenu: {
      ...menu.footerMenu,
      navigation: applyAutoMenus(nav, datasets, locale) as Menu['footerMenu']['navigation'],
      legal: applyAutoMenus(legal, datasets, locale) as Menu['footerMenu']['legal'],
    },
  };
}

export async function getMenu(locale: string): Promise<Menu> {
  const fallback: Menu = {
    mainMenu: [],
    footerMenu: { navigation: [], legal: [] },
    socialLinks: {},
  };
  const menu = await fromCmsOrJson(locale, 'menu', fallback, async () => {
    const rows = await cmsPublicList<Record<string, unknown>>('menus', locale);
    return mapMenu(rows);
  });
  // Résolution après la mise en cache du menu brut : les règles sont ainsi
  // réévaluées à chaque appel, sans quoi une fiche archivée resterait affichée
  // tant que le cache du menu n'a pas expiré. Les listes éventuellement lues
  // (services, produits, actualités, événements) passent, elles, par le cache
  // et la déduplication ci-dessus.
  return expandAutoMenus(menu, locale);
}

export async function getHero(locale: string): Promise<HeroSlide[]> {
  // Une réponse valide mais vide signifie qu'aucun slide n'est publié dans cette
  // langue : le repli JSON n'intervient qu'en cas d'échec du CMS. Le résultat
  // passe par le cache du module (`CMS_CACHE_TTL`, 30 s par défaut) et les
  // appels concurrents partagent la même requête.
  const cached = cacheGet(`${locale}_hero`);
  if (cached !== undefined) return cached as HeroSlide[];
  return once(`${locale}_hero`, async () => {
    try {
      const rows = await cmsPagedList<Record<string, unknown>>(
        `/public/hero?view=block&locale=${encodeURIComponent(locale)}`,
        CMS_BROWSE_LIMIT,
        {},
      );
      console.info(`[data-source] source=cms locale=${locale} key=hero rows=${rows.length}`);
      return cacheSet(locale, 'hero', rows.map(mapHero));
    } catch (error) {
      // Hors ligne seulement : repli sur le fichier de la même langue, jamais un autre.
      console.error(`[data-source] source=local-fallback locale=${locale} key=hero reason=cms-error`, error);
      return loadData<HeroSlide[]>(locale, 'hero', []);
    }
  });
}

export async function getProducts(locale: string): Promise<Product[]> {
  const cached = cacheGet(`${locale}_products`);
  if (cached !== undefined) return cached as Product[];
  return once(`${locale}_products`, async () => {
    try {
      const rows = await cmsPublicList<Record<string, unknown>>('products', locale);
      console.info(`[data-source] source=cms locale=${locale} key=products rows=${rows.length}`);
      // Une liste vide retournée avec succès reste vide : aucune donnée JSON ne
      // doit masquer l'état réel de la langue dans la base.
      return cacheSet(locale, 'products', rows.map(mapProduct).filter((product) => isPublished(product)));
    } catch (error) {
      console.error(`[data-source] source=local-fallback locale=${locale} key=products reason=cms-error`, error);
      const local = await loadData<Product[]>(locale, 'products', []);
      return local.map((row) => ({ ...row })).filter(isPublished);
    }
  });
}

export async function getNews(locale: string): Promise<News[]> {
  // Les actualités et leurs images sont des fiches localisées indépendamment.
  // Une liste EN/AR vide ne doit pas être remplacée par les fiches FR (ni leurs
  // images), ce qui faisait paraître les traductions obsolètes après le changement
  // de langue. Le résultat est mis en cache par langue (`CMS_CACHE_TTL`, 30 s
  // par défaut) ; les changements du CMS paraissent donc à l'expiration — ou
  // immédiatement après `clearCache()`.
  const cached = cacheGet(`${locale}_news`);
  if (cached !== undefined) return cached as News[];
  return once(`${locale}_news`, async () => {
    try {
      const rows = await cmsPagedList<Record<string, unknown>>(
        `/public/news?view=block&locale=${encodeURIComponent(locale)}`,
        CMS_BROWSE_LIMIT,
        {},
      );
      console.info(`[data-source] source=cms locale=${locale} key=news rows=${rows.length}`);
      return cacheSet(locale, 'news', rows.map((row) => mapNews(row, locale)).filter(isPublished));
    } catch (error) {
      // Repli hors ligne dans la même langue, jamais sur la copie française.
      console.error(`[data-source] source=local-fallback locale=${locale} key=news reason=cms-error`, error);
      const local = await loadData<News[]>(locale, 'news', []);
      return local.filter(isPublished);
    }
  });
}

/**
 * Fiches auteurs. Le repli JSON (`data/{locale}/authors.json`) permet à la
 * vitrine de rester complète tant que l'API n'est pas alimentée.
 */
function mapAuthor(row: Record<string, unknown>): Author {
  return {
    id: asPublicId(row),
    locale: row.locale ? String(row.locale) : 'fr',
    legacyId: row.legacyId ? String(row.legacyId) : undefined,
    slug: row.slug ? String(row.slug) : undefined,
    name: String(row.name ?? ''),
    role: row.role ? String(row.role) : undefined,
    bio: row.bio ? String(row.bio) : undefined,
    photo: row.photo ? String(row.photo) : undefined,
    email: row.email ? String(row.email) : undefined,
    isFallback: Boolean(row.isFallback),
    sortOrder: typeof row.sortOrder === 'number' ? row.sortOrder : undefined,
  };
}

export async function getAuthors(locale: string): Promise<Author[]> {
  return fromCmsOrJson(locale, 'authors', [], async () => {
    const rows = await cmsPublicList<Record<string, unknown>>('authors', locale);
    return rows.map(mapAuthor);
  });
}

/**
 * Auteur d'un article : par identifiant, sinon par nom (articles repris qui ne
 * portent qu'un `authorName`). Retourne `null` si aucune fiche ne correspond,
 * afin que la page puisse basculer sur l'auteur par défaut.
 */
export async function getArticleAuthor(locale: string, item: News): Promise<Author | null> {
  const authors = await getAuthors(locale);
  if (item.authorId !== undefined && item.authorId !== null) {
    const byId = authors.find((a) => String(a.id) === String(item.authorId));
    if (byId) return byId;
  }
  if (item.author) {
    const name = item.author.trim().toLowerCase();
    const byName = authors.find((a) => a.name.trim().toLowerCase() === name);
    if (byName) return byName;
  }
  return null;
}

/** Auteur par défaut configuré dans la liste des auteurs. */
export async function getDefaultAuthor(locale: string): Promise<Author | null> {
  const authors = await getAuthors(locale);
  return authors.find((a) => a.isFallback) ?? null;
}

export async function getEvents(locale: string): Promise<Event[]> {
  return fromCmsOrJson(locale, 'events', [], async () => {
    const rows = await cmsPublicList<Record<string, unknown>>('events', locale);
    return rows.map(mapEvent);
  });
}

function isPublicCareer(row: { status?: unknown; deletedAt?: unknown }): boolean {
  return String(row.status ?? '').trim().toLowerCase() === 'published'
    && (row.deletedAt === undefined || row.deletedAt === null || row.deletedAt === '');
}

export async function getCareers(locale: string): Promise<Career[]> {
  const cached = cacheGet(`${locale}_careers`);
  if (cached !== undefined) return cached as Career[];

  return once(`${locale}_careers`, async () => {
    try {
      // L'API publique est autoritaire : une liste vide signifie qu'il n'y a
      // aucune offre publiée à afficher, pas qu'il faut ressortir le JSON local.
      const rows = await cmsPublicList<Record<string, unknown>>('careers', locale);
      const publicRows = rows.filter(isPublicCareer);
      console.info(`[data-source] source=cms locale=${locale} key=careers rows=${publicRows.length}`);
      return cacheSet(locale, 'careers', publicRows.map(mapCareer));
    } catch (error) {
      // Repli hors ligne, soumis aux mêmes règles strictes de publication.
      console.error(`[data-source] source=local-fallback locale=${locale} key=careers reason=cms-error`, error);
      const local = await loadData<Career[]>(locale, 'careers', []);
      return cacheSet(locale, 'careers', local.filter(isPublicCareer));
    }
  });
}

export async function getServices(locale: string): Promise<Service[]> {
  return fromCmsOrJson(locale, 'services', [], async () => {
    const rows = await cmsPublicList<Record<string, unknown>>('services', locale);
    return rows.map(mapService);
  });
}

export async function getTestimonials(locale: string): Promise<Testimonial[]> {
  return fromCmsOrJson(locale, 'testimonials', [], async () => {
    const rows = await cmsPublicList<Record<string, unknown>>('testimonials', locale);
    return rows.map(mapTestimonial);
  });
}

export async function getPartners(locale: string): Promise<Partner[]> {
  return fromCmsOrJson(locale, 'partners', [], async () => {
    const rows = await cmsPublicList<Record<string, unknown>>('partners', locale);
    return rows.map(mapPartner);
  });
}

/**
 * Les documents légaux se lisent dans le CMS, puis se complètent du fichier.
 *
 * Le remplacement se fait document par document, et non pour le lot entier : une
 * page « mentions » rédigée dans l'administration ne doit pas faire disparaître la
 * politique de confidentialité, qui n'a encore été écrite nulle part en base. Un
 * tout-ou-rien répondait « page introuvable » sur `/legal/privacy` dès la première
 * fiche créée — le pire des résultats, parce que le texte existait, lui.
 *
 * Le type du document vient de `category` (voir `lib/legal-docs.ts`) ; `kind`
 * vaut « legal » pour les trois documents juridiques et « about » pour la fiche
 * À propos, qui partage le même fichier source. Une ligne sans titre ni texte est
 * ignorée : une fiche vidée dans l'admin ne remplace pas le fichier, elle le
 * laisse en place — effacer un document légal publié s'écrit explicitement.
 */
export async function getLegal(locale: string): Promise<Legal> {
  const cacheKey = `${locale}_legal`;
  const cached = cacheGet(cacheKey);
  if (cached !== undefined) return cached as Legal;

  return once(cacheKey, async () => {
    const empty = {} as Legal;
    for (const type of LEGAL_DOC_TYPES) empty[type] = { title: '', content: '' };
    const merged: Legal = { ...empty, ...(await loadData<Legal>(locale, 'legal', empty)) };

    let rows: Array<Record<string, unknown>> = [];
    try {
      // Le filtre se passe en base : la liste publique est plafonnée à cent lignes,
      // et une page de plus dans le CMS aurait pu pousser un document hors du champ.
      rows = await cmsPublicList<Record<string, unknown>>('pages', locale, {
        filter: JSON.stringify({ kind: { in: ['legal', 'about'] } }),
      });
    } catch {
      rows = [];
    }

    for (const row of rows) {
      // Une page « À propos » rédigée dans l'administration n'est pas le document
      // légal du même nom : voir `isLegalDocRow`.
      if (!isLegalDocRow(row)) continue;
      const type = legalDocTypeOf(row) as LegalDocType;
      const title = String(row.title ?? '').trim();
      const content = String(row.content ?? '').trim();
      if (!title && !content) continue;
      const before = merged[type] ?? { title: '', content: '' };
      merged[type] = {
        title: title || before.title,
        content: content || before.content,
        lastUpdate: pickLastUpdate(row) ?? before.lastUpdate,
      };
    }

    return cacheSet(locale, 'legal', merged);
  });
}

/**
 * La page « À propos » rédigée dans l'administration, quand elle existe.
 *
 * La page publique est écrite dans les traductions (`pages.about`) : chaque
 * paragraphe y a sa clé, et l'écran « Traductions » les modifie en direct. Ce que
 * cette fiche apporte, ce sont les deux champs que le modèle de traduction ne
 * peut pas porter — un texte long, avec ses titres et ses liens. Elle est donc en
 * complément, jamais en remplacement : sans fiche publiée, la page reste celle
 * des fichiers, et une fiche sans titre ne vide pas l'en-tête de la page.
 */
export interface AboutPageContent {
  title: string;
  subtitle: string;
  content: string;
  lastUpdate?: string;
}

export async function getAboutPage(locale: string): Promise<AboutPageContent | null> {
  const cached = cacheGet(`${locale}_about_page`);
  if (cached !== undefined) return cached as AboutPageContent | null;

  return once(`${locale}_about_page`, async () => {
    let row: Record<string, unknown> | null = null;
    try {
      const rows = await cmsPublicList<Record<string, unknown>>('pages', locale, {
        filter: JSON.stringify({ kind: 'about' }),
      });
      row = rows.find((r) => String(r.kind ?? '').toLowerCase() === 'about'
        && (String(r.content ?? '').trim() || String(r.title ?? '').trim())) ?? null;
      console.info(`[data-source] source=${row ? 'cms' : 'messages'} locale=${locale} key=about_page rows=${rows.length} selected=${row ? 'yes' : 'no'}`);
      if (!row) {
        console.warn(`[data-source] about page absent in CMS for locale=${locale}; page title/body will use messages/${locale}.json. Verify a published kind=about row exists for this locale.`);
      }
    } catch (error) {
      row = null;
      console.error(`[data-source] source=messages locale=${locale} key=about_page reason=cms-error`, error);
    }

    if (!row) return cacheSet(locale, 'about_page', null);
    const found: AboutPageContent = {
      title: String(row.title ?? '').trim(),
      subtitle: String(row.subtitle ?? '').trim(),
      content: String(row.content ?? '').trim(),
      lastUpdate: pickLastUpdate(row),
    };
    return cacheSet(locale, 'about_page', found);
  });
}
export async function getGenericContent(locale: string): Promise<GenericContent[]> {
  return fromCmsOrJson(locale, 'genericContent', [], async () => {
    const rows = (await cmsPublicList<Record<string, unknown>>('pages', locale)).filter(
      (r) => String(r.kind ?? '') === 'generic' && rowMatchesLocale(r, locale),
    );
    return rows.map((row) => ({
      id: asPublicId(row),
      legacyId: row.legacyId ? String(row.legacyId) : undefined,
      slug: row.slug ? String(row.slug) : undefined,
      status: row.status ? String(row.status) : undefined,
      title: String(row.title ?? ''),
      subtitle: row.subtitle ? String(row.subtitle) : undefined,
      category: row.category ? String(row.category) : undefined,
      type: (row.subtype as GenericContent['type']) || 'simple',
      content: row.content ? String(row.content) : undefined,
      media: (row.media as GenericContent['media']) || undefined,
      slides: (row.slides as GenericContent['slides']) || undefined,
      sections: (row.sections as GenericContent['sections']) || undefined,
    }));
  });
}

export async function getVerificationCodes(locale: string): Promise<VerificationCode[]> {
  return loadData<VerificationCode[]>(locale, 'verification-codes', []);
}

export async function getSolutionCategories(locale: string): Promise<SolutionCategory[]> {
  return fromCmsOrJson(locale, 'solution-categories', [], async () => {
    const rows = await cmsPublicList<Record<string, unknown>>('solutions', locale);
    const mapped = rows.map(mapSolution);
    mapped.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    return mapped;
  });
}

/**
 * Résout une solution depuis un segment d'URL `id-slug` (ou juste `id`/`slug`).
 * Voir `lib/entity-url.ts` pour la construction des URLs.
 */
export async function getSolutionByKey(
  locale: string,
  key: string,
): Promise<SolutionCategory | null> {
  const categories = await getSolutionCategories(locale);
  return findByRouteKey(categories, key);
}

/**
 * Versions linguistiques d'une solution, indexées par langue.
 *
 * Source de vérité : l'API (`/public/solutions/{key}/translations`), qui relie
 * les fiches par `legacyId`. En cas d'indisponibilité, on retombe sur les
 * données locales de la langue cible (rapprochement par legacyId puis par id).
 */
export async function getSolutionTranslations(
  key: string,
): Promise<Record<string, SolutionCategory>> {
  const rows = await cmsPublicTranslations<Record<string, unknown>>('solutions', key);
  const out: Record<string, SolutionCategory> = {};
  for (const row of rows) {
    const mapped = mapSolution(row);
    if (mapped.locale) out[mapped.locale] = mapped;
  }
  return out;
}

/**
 * Versions linguistiques d'une fiche, quel que soit le module.
 *
 * Interroge `/public/{resource}/{key}/translations`, qui relie les fiches par
 * `legacyId`. Le résultat est indexé par langue, sous une forme minimale
 * (`id` / `parentId` / `slug` / `legacyId` / `locale`) suffisante pour reconstruire
 * l'URL canonique partagée entre langues — inutile de connaître la forme complète de chaque module.
 *
 * Renvoie un objet vide si l'API est indisponible : l'appelant retombe alors
 * sur ses propres données locales.
 */
export async function getEntityTranslations(
  resource: string,
  key: string,
): Promise<Record<string, { id: string; parentId?: string; slug?: string; legacyId?: string; locale?: string }>> {
  const rows = await cmsPublicTranslations<Record<string, unknown>>(resource, key);
  const out: Record<string, { id: string; parentId?: string; slug?: string; legacyId?: string; locale?: string }> = {};
  for (const row of rows) {
    const locale = row.locale ? String(row.locale) : '';
    if (!locale) continue;
    out[locale] = {
      id: String(asPublicId(row)),
      parentId: row.parentId !== null && row.parentId !== undefined ? String(row.parentId) : undefined,
      slug: row.slug ? String(row.slug) : undefined,
      legacyId: row.legacyId ? String(row.legacyId) : undefined,
      locale,
    };
  }
  return out;
}

/**
 * Liste d'un module dans une langue donnée, sous forme d'entités routables.
 *
 * Sert de repli au sélecteur de langue quand l'endpoint `/translations` est
 * indisponible : on compare alors les listes des deux langues (legacyId, puis
 * id). Une seule fonction évite d'aiguiller vers `getNews`, `getEvents`, etc.
 */
export async function getRoutableList(
  resource: string,
  locale: string,
): Promise<Array<{ id: string; parentId?: string; slug?: string; legacyId?: string; locale?: string; title?: string; name?: string }>> {
  const loaders: Record<string, (l: string) => Promise<unknown[]>> = {
    news: getNews,
    events: getEvents,
    services: getServices,
    products: getProducts,
    careers: getCareers,
    partners: getPartners,
    solutions: getSolutionCategories,
    pages: getGenericContent,
  };
  const loader = loaders[resource];
  if (!loader) return [];
  try {
    const rows = (await loader(locale)) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id ?? ''),
      parentId: row.parentId !== null && row.parentId !== undefined ? String(row.parentId) : undefined,
      slug: row.slug ? String(row.slug) : undefined,
      legacyId: row.legacyId ? String(row.legacyId) : undefined,
      locale: row.locale ? String(row.locale) : undefined,
      title: row.title ? String(row.title) : undefined,
      name: row.name ? String(row.name) : undefined,
    }));
  } catch {
    return [];
  }
}

export function clearCache(): void {
  dataCache.clear();
  inFlight.clear();
}

export function invalidateCache(locale: string, key?: string): void {
  if (key) {
    dataCache.delete(`${locale}_${key}`);
    inFlight.delete(`${locale}_${key}`);
  } else {
    [dataCache, inFlight].forEach((store) => {
      Array.from(store.keys()).forEach((cacheKey) => {
        if (cacheKey.startsWith(`${locale}_`)) {
          store.delete(cacheKey);
        }
      });
    });
  }
}

export async function getProductById(locale: string, id: number | string): Promise<Product | null> {
  const remote = await cmsPublicOne<Record<string, unknown>>('products', String(id), locale);
  if (remote) {
    const product = mapProduct(remote);
    return isPublished(product) ? product : null;
  }
  const products = await getProducts(locale);
  return products.find((p) => matchesEntity(p, id)) || null;
}

export async function getEventById(locale: string, id: number | string): Promise<Event | null> {
  const remote = await cmsPublicOne<Record<string, unknown>>('events', String(id), locale);
  if (remote) return mapEvent(remote);
  const events = await getEvents(locale);
  return events.find((e) => matchesEntity(e, id)) || null;
}

export async function getNewsById(locale: string, id: number | string): Promise<News | null> {
  // Ne pas afficher un article FR (et son image) sous une URL EN/AR quand la
  // traduction n'existe pas : la fiche doit réellement exister dans la langue.
  const remote = await cmsPublicOne<Record<string, unknown>>('news', String(id), locale);
  if (remote) return mapNews(remote, locale);
  const news = await getNews(locale);
  return findByRouteKey(news, String(id));
}

export async function getCareerById(locale: string, id: number | string): Promise<Career | null> {
  const remote = await cmsPublicOne<Record<string, unknown>>('careers', String(id), locale);
  if (remote) return isPublicCareer(remote) ? mapCareer(remote) : null;
  const careers = await getCareers(locale);
  return careers.find((c) => matchesEntity(c, id)) || null;
}

export async function getServiceById(locale: string, id: number | string): Promise<Service | null> {
  const remote = await cmsPublicOne<Record<string, unknown>>('services', String(id), locale);
  if (remote) return mapService(remote);
  const services = await getServices(locale);
  return services.find((s) => matchesEntity(s, id)) || null;
}

export async function getGenericContentById(locale: string, id: number | string): Promise<GenericContent | null> {
  const contents = await getGenericContent(locale);
  return contents.find((c) => matchesEntity(c, id)) || null;
}

/**
 * Pages construites dans le constructeur de l'admin (`subtype: 'constructor'`).
 *
 * Elles vivent dans le même module que les pages génériques — même ressource,
 * même fichier de secours — et n'en diffèrent que par leur mise en page : le
 * contenu est la sortie du constructeur, et il se passe du bandeau de navigation
 * et du pied de page. Le HTML et le CSS sont relus ensemble (voir
 * `lib/builder-doc.ts`), ce qui garde le champ `content` éditable à la main.
 */
export async function getConstructorPages(locale: string): Promise<ConstructorPage[]> {
  const rows = (await getGenericContent(locale)).filter((row) => row.type === 'constructor');
  return rows.map((row) => {
    const doc = decodeBuilderDoc(row.content);
    const media = Array.isArray(row.media) ? row.media[0] : row.media;
    return {
      id: row.id,
      slug: String(row.slug ?? row.id),
      locale,
      title: row.title,
      subtitle: row.subtitle,
      category: row.category,
      status: row.status,
      html: doc.html,
      css: doc.css,
      media,
    };
  });
}

/** Une page construite, désignée par son slug, son identifiant ou son legacyId. */
export async function getConstructorPage(locale: string, ref: string): Promise<ConstructorPage | null> {
  const wanted = decodeURIComponent(String(ref || '')).trim().toLowerCase();
  if (!wanted) return null;
  const pages = await getConstructorPages(locale);
  return (
    pages.find((page) => String(page.slug || '').toLowerCase() === wanted) ||
    pages.find((page) => matchesEntity(page, wanted)) ||
    null
  );
}
