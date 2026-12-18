/**
 * Lecture / écriture de la configuration des blocs, côté serveur.
 *
 * Le studio et la vitrine ne touchent jamais l'API du CMS directement : ils
 * passent par ces fonctions, qui appliquent la règle du projet — l'API fait
 * foi, et son défaut n'est pas une panne. Quand elle est injoignable, la
 * configuration est lue dans `data/{langue}/home.json` et enregistrée dans ce
 * même fichier (mode démon / hébergement sans base).
 */
import { promises as fs } from 'fs';
import path from 'path';
import { storageDir } from '../storage-paths.mjs';
import { CmsError, cmsFetch, cmsPagedList } from '@/lib/cms';
import { legacyHomeConfig } from './legacy';
import {
  EMPTY_SELECTION,
  HOME_LANGS,
  HOME_REF_LOCALE,
  resolveHomeSections,
  type HomeFile,
  type HomeLegacySections,
  type HomeSectionConfig,
  type HomeOption,
  type HomeOptionResource,
  type HomeSectionKey,
  type HomeSections,
  type HomeSnapshot,
} from './config';

/**
 * Types des options proposées par la rampe de sélection : définis dans
 * `lib/home/config` (partagé avec l'administration, qui ne peut pas importer
 * un module reposant sur `fs`) et réexportés ici pour les appelants serveurs.
 */
export type { HomeOption, HomeOptionResource };

const DATA_DIR = storageDir('data');

/**
 * La reprise du contenu du site (slider, catalogue, chiffres, libellés des
 * traductions) demande plusieurs lectures de fichiers. Elle est mémoïsée le
 * temps d'une requête groupée — trois langues lues d'affilée — et purgée à
 * chaque écriture, avec le cache de la vitrine.
 */
const LEGACY_TTL_MS = 30_000;
const legacyCache = new Map<string, { value: HomeLegacySections; expiresAt: number }>();

async function memoizedLegacy(locale: string): Promise<HomeLegacySections> {
  const hit = legacyCache.get(locale);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = await legacyHomeConfig(locale);
  legacyCache.set(locale, { value, expiresAt: Date.now() + LEGACY_TTL_MS });
  return value;
}

/** À faire après toute écriture : la configuration enregistrée prime désormais. */
export function clearLegacyCache(): void {
  legacyCache.clear();
}

function safeLocale(locale: string | undefined): string {
  return (HOME_LANGS as readonly string[]).includes(locale || '') ? String(locale) : HOME_REF_LOCALE;
}

function homeFile(locale: string) {
  return path.join(DATA_DIR, safeLocale(locale), 'home.json');
}

export async function readHomeFile(locale: string): Promise<HomeFile | null> {
  try {
    const raw = await fs.readFile(homeFile(locale), 'utf8');
    const parsed = JSON.parse(raw) as HomeFile;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Compteur de fichiers temporaires, voir `writeHomeFile`. */
let tmpSeq = 0;

/**
 * Écriture atomique : la vitrine lit ce fichier à chaque rendu.
 *
 * Le temporaire porte le PID **et** un compteur. Avec un nom fixe, deux
 * écritures menées de front visaient le même chemin : la première le renommait,
 * la seconde échouait en `ENOENT` et le fichier restait tronqué. Un échec nettoie
 * son temporaire.
 */
async function writeHomeFile(locale: string, file: HomeFile): Promise<void> {
  const target = homeFile(locale);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${(tmpSeq += 1)}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(file, null, 2), 'utf8');
    await fs.rename(tmp, target);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw err;
  }
}

/**
 * Met bout à bout les lire-modifier-écrire d'une même langue.
 *
 * Les réglages de la page d'accueil se relisent puis se réécrivent en entier :
 * deux enregistrements menés de front partaient de la même version et le dernier
 * écrasait l'autre. Une file par langue — deux langues différentes restent
 * libres de s'écrire en parallèle.
 */
const homeLocks = new Map<string, Promise<unknown>>();

function withHomeLock<T>(locale: string, task: () => Promise<T>): Promise<T> {
  const previous = homeLocks.get(locale) || Promise.resolve();
  const run = previous.then(task, task);
  homeLocks.set(locale, run.then(() => undefined, () => undefined));
  return run;
}

/** Lit la configuration API, sans jamais lever : `null` = indisponible. */
async function readApiRows(locale: string, token?: string | null) {
  const qs = `locale=${encodeURIComponent(locale)}`;
  const target = token ? `/home/sections?${qs}` : `/public/home/sections?${qs}`;
  try {
    const rows = await cmsFetch<unknown>(target, { token: token || undefined, timeoutMs: 4000 });
    const list = Array.isArray(rows)
      ? rows
      : Array.isArray((rows as { data?: unknown })?.data)
        ? ((rows as { data: unknown[] }).data as unknown[])
        : [];
    console.info(`[home-data] source=cms locale=${locale} rows=${list.length}`);
    return list as Array<Partial<HomeSectionConfig> & { key: string; locale?: string }>;
  } catch (error) {
    console.error(`[home-data] source=unavailable locale=${locale} route=${target}`, error);
    return null;
  }
}

/**
 * Configuration complète d'une langue, prête à être rendue ou éditée.
 *
 * `unavailable` signale que l'API n'a pas répondu : le studio l'affiche, pour
 * que l'administrateur sache qu'il écrit dans le fichier de secours et non en
 * base.
 */
export async function loadHome(locale: string, token?: string | null): Promise<HomeSnapshot> {
  const safe = safeLocale(locale);
  const [ref, current, apiRef, apiCurrent, legacy, legacyRef] = await Promise.all([
    safe === HOME_REF_LOCALE ? Promise.resolve(null) : readHomeFile(HOME_REF_LOCALE),
    readHomeFile(safe),
    safe === HOME_REF_LOCALE ? Promise.resolve(null) : readApiRows(HOME_REF_LOCALE, token),
    readApiRows(safe, token),
    legacyHomeConfig(safe),
    safe === HOME_REF_LOCALE ? Promise.resolve<HomeLegacySections | null>(null) : memoizedLegacy(HOME_REF_LOCALE),
  ]);

  const apiRows = [...(apiRef || []), ...(apiCurrent || [])];
  // Sur la vitrine, une réponse 200 de l'API est la source de vérité — même si
  // elle est vide. Ne pas mélanger les home.json avec les lignes de la base :
  // sinon une langue sans ligne CMS réaffiche silencieusement l'ancien contenu.
  const cmsIsSource = !token && apiCurrent !== null;
  const resolved = resolveHomeSections(cmsIsSource
    ? { locale: safe, apiRows }
    : { locale: safe, ref, current, apiRows, legacy, legacyRef });

  let seeded: HomeSectionKey[] = [];
  if (cmsIsSource) {
    console.info(`[home-data] selected=cms locale=${safe} rows=${apiRows.length} sourceLocaleRows=${apiCurrent?.length ?? 0}`);
  } else {
    const saved = new Set<string>([
      ...apiRows.map((row) => String(row.key)),
      ...Object.keys((current?.sections || {}) as Record<string, unknown>),
      ...Object.keys((ref?.sections || {}) as Record<string, unknown>),
    ]);
    seeded = (Object.keys(legacy) as HomeSectionKey[]).filter((key) => !saved.has(key));
    console.warn(`[home-data] selected=local-fallback locale=${safe} reason=cms-unavailable admin=${Boolean(token)}`);
  }

  return {
    locale: safe,
    ref: HOME_REF_LOCALE,
    api: apiRef !== null || apiCurrent !== null,
    ...resolved,
    seeded,
  };
}

/** Ce qu'on peut écrire pour une langue qui n'est pas la référence : les textes seulement. */
function payloadForLocale(locale: string, config: HomeSectionConfig) {
  const body = {
    locale,
    texts: config.texts || {},
    items: config.items || [],
    builder: { mode: config.builder?.mode || 'native', html: config.builder?.html || '', css: config.builder?.css || '' },
    status: config.status || 'published',
    enabled: config.enabled,
    sortOrder: config.sortOrder,
    selection: config.selection,
    settings: config.settings || {},
    style: config.style || {},
    label: null,
  };
  if (locale === HOME_REF_LOCALE) return body;

  const items = (config.items || []).map((item) => {
    const out: Record<string, unknown> = { id: item.id };
    for (const [k, v] of Object.entries(item)) {
      if (typeof v === 'string' && v.trim()) out[k] = v;
    }
    return out;
  });
  return {
    locale,
    texts: config.texts || {},
    items,
    builder: { mode: config.builder?.mode || 'native', html: config.builder?.html || '' },
    status: config.status || 'published',
  };
}

/**
 * Écriture à travers l'API, avec repli sur les fichiers du projet.
 *
 * Un refus de l'API (session expirée, donnée rejetée) doit remonter à l'écran :
 * le masquer ferait croire à l'administrateur qu'il a enregistré en base alors
 * qu'il a écrit dans un fichier. Seule une API injoignable — processus arrêté,
 * extinction, 5xx — autorise le repli local, qui est le mode normal d'un
 * développement sans CMS.
 */
async function apiWrite<T>(call: () => Promise<T | null | undefined>): Promise<T | null> {
  try {
    return (await call()) ?? null;
  } catch (err) {
    if (err instanceof CmsError && err.status > 0 && err.status < 500) throw err;
    return null;
  }
}

export async function saveHomeSection(input: {
  key: HomeSectionKey;
  locale: string;
  config: HomeSectionConfig;
  token?: string | null;
}): Promise<{ stored: 'api' | 'file'; section: HomeSectionConfig }> {
  const locale = safeLocale(input.locale);
  const body = payloadForLocale(locale, input.config);

  const saved = await apiWrite(() =>
    cmsFetch<HomeSectionConfig>(`/home/sections/${encodeURIComponent(input.key)}`, {
      method: 'PUT',
      json: body,
      token: input.token || undefined,
      timeoutMs: 10000,
    }),
  );
  if (saved) {
    await touchStorefrontCache();
    return { stored: 'api', section: { ...input.config, updatedAt: new Date().toISOString() } };
  }

  await patchHomeFile(locale, input.key, input.config);
  await touchStorefrontCache();
  return { stored: 'file', section: { ...input.config, updatedAt: new Date().toISOString() } };
}

/** En secours, la configuration vit dans le fichier de la langue. */
async function patchHomeFile(locale: string, key: HomeSectionKey, config: HomeSectionConfig) {
  await withHomeLock(locale, async () => {
    const file = (await readHomeFile(locale)) || { version: 1, sections: {} };
    const sections: HomeSections = { ...(file.sections || {}) };
    const payload: HomeSectionConfig =
      locale === HOME_REF_LOCALE
        ? config
        : {
            ...(sections[key] || config),
            key,
            texts: config.texts || {},
            items: config.items || [],
            builder: config.builder || { mode: 'native' },
            status: config.status || 'published',
          };
    sections[key] = payload;
    await writeHomeFile(locale, { ...file, version: 1, order: file.order, sections });
  });
}

export async function reorderHome(input: { locale: string; order: HomeSectionKey[]; token?: string | null }) {
  const locale = safeLocale(input.locale);
  const done = await apiWrite(() =>
    cmsFetch('/home/sections/reorder', {
      method: 'POST',
      json: { locale, keys: input.order },
      token: input.token || undefined,
      timeoutMs: 10000,
    }),
  );
  if (done) {
    await touchStorefrontCache();
    return { stored: 'api' as const };
  }
  await withHomeLock(locale, async () => {
    const file = (await readHomeFile(locale)) || { version: 1, sections: {} };
    const sections: HomeSections = { ...(file.sections || {}) };
    input.order.forEach((key, index) => {
      const previous = sections[key];
      sections[key] = {
        key,
        sortOrder: index,
        enabled: previous?.enabled ?? true,
        status: 'published',
        texts: previous?.texts || {},
        selection: previous?.selection || EMPTY_SELECTION,
        settings: previous?.settings || {},
        style: previous?.style || {},
        items: previous?.items || [],
        builder: previous?.builder || { mode: 'native' },
      };
    });
    await writeHomeFile(locale, { ...file, version: 1, order: input.order, sections });
  });
  await touchStorefrontCache();
  return { stored: 'file' as const };
}

export async function copyHomeStructure(input: {
  from: string;
  to: string[];
  key?: HomeSectionKey;
  withTexts?: boolean;
  token?: string | null;
}) {
  const done = await apiWrite(() =>
    cmsFetch(input.key ? `/home/sections/${input.key}/copy` : '/home/sections/copy', {
      method: 'POST',
      json: { from: input.from, to: input.to, keys: input.key ? [input.key] : [], withTexts: Boolean(input.withTexts) },
      token: input.token || undefined,
      timeoutMs: 15000,
    }),
  );
  if (done) {
    await touchStorefrontCache();
    return { stored: 'api' as const, result: done };
  }

  const source = (await readHomeFile(safeLocale(input.from)))?.sections || {};
  let copied = 0;
  for (const target of input.to) {
    const locale = safeLocale(target);
    if (locale === input.from) continue;
    await withHomeLock(locale, async () => {
      const file = (await readHomeFile(locale)) || { version: 1, sections: {} };
      const sections: HomeSections = { ...(file.sections || {}) };
      for (const [key, config] of Object.entries(source) as Array<[HomeSectionKey, HomeSectionConfig]>) {
        if (input.key && key !== input.key) continue;
        sections[key] = input.withTexts
          ? config
          : { ...config, texts: {}, builder: { mode: 'native' } };
        copied += 1;
      }
      await writeHomeFile(locale, { ...file, version: 1, order: file.order, sections });
    });
  }
  await touchStorefrontCache();
  return { stored: 'file' as const, result: { copied } };
}

export async function resetHomeSection(input: { key: HomeSectionKey; locale: string; token?: string | null }) {
  const locale = safeLocale(input.locale);
  const cleared = await apiWrite(() =>
    cmsFetch<Record<string, unknown>>(`/home/sections/${encodeURIComponent(input.key)}?locale=${encodeURIComponent(locale)}`, {
      method: 'DELETE',
      token: input.token || undefined,
      timeoutMs: 10000,
    }),
  );
  if (cleared) {
    await touchStorefrontCache();
    return { stored: 'api' as const, ...cleared };
  }
  await withHomeLock(locale, async () => {
    const file = (await readHomeFile(locale)) || { version: 1, sections: {} };
    const sections: HomeSections = { ...(file.sections || {}) };
    delete sections[input.key];
    await writeHomeFile(locale, { ...file, version: 1, sections });
  });
  await touchStorefrontCache();
  return { stored: 'file' as const, reset: true };
}

/** Fiches proposées aux sélecteurs du studio. */
/**
 * Copie le contenu repris des fichiers du site dans la configuration
 * enregistrée, bloc par bloc. Une fois l'opération faite, le studio édite des
 * lignes comme les autres et la vitrine ne dépend plus de ces fichiers.
 *
 * Les blocs déjà enregistrés sont ignorés sauf demande explicite (`force`) :
 * un réglage de l'administration ne doit pas être écrasé par une reprise.
 */
export async function importHomeLegacy(input: {
  locale: string;
  keys?: HomeSectionKey[];
  force?: boolean;
  token?: string | null;
}): Promise<{ stored: 'api' | 'file'; imported: HomeSectionKey[]; skipped: HomeSectionKey[] }> {
  const locale = safeLocale(input.locale);
  const snapshot = await loadHome(locale, input.token);
  const seeded = new Set(snapshot.seeded || []);
  const wanted = (input.keys?.length ? input.keys : (Object.keys(snapshot.sections) as HomeSectionKey[])).filter(
    (key) => input.force || seeded.has(key),
  );
  const imported: HomeSectionKey[] = [];
  const skipped: HomeSectionKey[] = [];

  for (const key of wanted) {
    const config = snapshot.sections[key];
    if (!config) {
      skipped.push(key);
      continue;
    }
    await saveHomeSection({ key, locale, config, token: input.token });
    imported.push(key);
  }

  await touchStorefrontCache();
  return { stored: snapshot.api ? 'api' : 'file', imported, skipped };
}

export async function homeOptions(resource: HomeOptionResource, locale: string, token?: string | null): Promise<HomeOption[]> {
  const safe = safeLocale(locale);
  if (token) {
    try {
      const ordering = resource === 'hero' ? '&sortBy=sortOrder&sortOrder=asc' : '';
      const rows = await cmsPagedList<unknown>(
        `/${resource}?view=block&filter=${encodeURIComponent(JSON.stringify({ locale: safe }))}${ordering}`, 200,
        { token, timeoutMs: 8000 },
      );
      if (rows.length) return rows.map(shapeOption);
    } catch {
      /* API indisponible : on utilise les fichiers de cette langue. */
    }
  }
  return localOptions(safe, resource);
}

function shapeOption(row: unknown): HomeOption {
  const r = (row || {}) as Record<string, unknown>;
  const id = String(r.id ?? r.legacyId ?? r.slug ?? '');
  const title = String(r.title ?? r.name ?? r.label ?? r.question ?? id ?? '—');
  const meta = r.eyebrow ?? r.category ?? r.clinic ?? r.location ?? r.cta ?? r.subtitle ?? r.status ?? '';
  const image = r.image ?? r.logo ?? r.photo ?? '';
  return {
    id,
    title,
    eyebrow: r.eyebrow ? String(r.eyebrow) : undefined,
    subtitle: r.subtitle ? String(r.subtitle) : undefined,
    description: r.description ? String(r.description) : undefined,
    cta: r.cta ? String(r.cta) : undefined,
    ctaLink: r.ctaLink ? String(r.ctaLink) : undefined,
    meta: meta ? String(meta) : undefined,
    image: image ? String(image) : undefined,
    status: r.status ? String(r.status) : undefined,
    locale: r.locale ? String(r.locale) : undefined,
  };
}

/**
 * Repli sans API : les mêmes listes que la vitrine.
 *
 * Elles viennent des fichiers livrés avec le projet, ce qui rend le studio
 * utilisable sur une machine sans base — et permet de sélectionner des fiches
 * avant toute importation du catalogue.
 */
async function localOptions(locale: string, resource: HomeOptionResource): Promise<HomeOption[]> {
  const file =
    resource === 'hero' ? 'hero'
    : resource === 'products' ? 'products'
    : resource === 'testimonials' ? 'testimonials'
    : resource === 'events' ? 'events'
    : resource === 'news' ? 'news'
    : resource === 'partners' ? 'partners'
    : resource === 'careers' ? 'careers'
    : 'genericContent';
  try {
    const raw = await fs.readFile(path.join(DATA_DIR, locale, `${file}.json`), 'utf8');
    const rows = JSON.parse(raw) as unknown[];
    return (Array.isArray(rows) ? rows : []).map(shapeOption);
  } catch {
    return [];
  }
}

/**
 * Le rendu serveur met les données en cache (voir `lib/data.ts`) : après une
 * écriture, on préviendrait mal le visiteur si la page continuait de servir
 * l'ancien réglage trente secondes. L'invalidation est best-effort — un process
 * différent (production multi-instances) rattrape de lui-même à l'échéance.
 */
function touchStorefrontCache() {
  clearHomeCache();
  clearLegacyCache();
  // Le cache du rendu est une optimisation : son échec n'est pas une erreur.
  return import('@/lib/data')
    .then((mod) => mod.clearCache())
    .catch(() => undefined);
}

/**
 * Lecture utilisée par la vitrine : le snapshot complet d'une langue, en cache.
 *
 * Le cache vit ici (module serveur) et non dans `lib/data.ts` : la page d'accueil
 * est le seul consommateur, et `lib/data.ts` est importé par des composants
 * client — y référencer ce module ferait entrer `fs` dans le bundle navigateur.
 */
const HOME_TTL_MS = (() => {
  const raw = Number(process.env.HOME_CACHE_TTL_MS ?? 30_000);
  return Number.isFinite(raw) && raw >= 0 ? raw : 30_000;
})();

type HomeCacheEntry = { value: HomeSnapshot; expiresAt: number };

/**
 * Le cache est posé sur `globalThis` plutôt que dans une constante du module :
 * en développement, la page (composant serveur) et la passerelle
 * `app/api/admin/home` (route handler) chargent chacune **leur propre
 * instance** de ce fichier. Un `Map` de module aurait donc été vidé du mauvais
 * côté, et la vitrine aurait continué à servir trente secondes une
 * modification déjà enregistrée — l’impression qu’il faut recharger deux fois.
 */
const withCache = globalThis as typeof globalThis & { __sariHomeCache?: Map<string, HomeCacheEntry> };
const homeCache: Map<string, HomeCacheEntry> = (withCache.__sariHomeCache ??= new Map<string, HomeCacheEntry>());

/** Requêtes en cours, par langue : un rendu concurrent ne relance pas `loadHome`. */
const withPending = globalThis as typeof globalThis & { __sariHomePending?: Map<string, Promise<HomeSnapshot>> };
const homePending: Map<string, Promise<HomeSnapshot>> = (withPending.__sariHomePending ??= new Map());

export function clearHomeCache(): void {
  homeCache.clear();
  homePending.clear();
}

export async function getHomeSnapshot(locale: string): Promise<HomeSnapshot> {
  const key = safeLocale(locale);
  if (!Number.isFinite(HOME_TTL_MS) || HOME_TTL_MS <= 0) return loadHome(key);
  const hit = homeCache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    console.info(`[home-cache] hit locale=${key} ttlMs=${hit.expiresAt - Date.now()}`);
    return hit.value;
  }
  if (hit) homeCache.delete(key);
  const pending = homePending.get(key);
  if (pending) return pending;
  const task = loadHome(key).then((value) => {
    homeCache.set(key, { value, expiresAt: Date.now() + HOME_TTL_MS });
    return value;
  });
  homePending.set(key, task);
  const release = () => { if (homePending.get(key) === task) homePending.delete(key); };
  task.then(release, release);
  return task;
}

/** Un seul bloc, déjà fusionné avec la langue de référence. */
export async function getHomeSectionConfig(locale: string, key: HomeSectionKey): Promise<HomeSectionConfig> {
  const home = await getHomeSnapshot(locale);
  return (home.sections[key] || { key, enabled: true, sortOrder: 0, texts: {}, selection: { ...EMPTY_SELECTION }, settings: {}, style: {}, items: [], builder: { mode: 'native' }, status: 'published' }) as HomeSectionConfig;
}
