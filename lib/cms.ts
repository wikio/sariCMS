/**
 * Client CMS — parle à l’API Nest (`/api/v1`).
 *
 * Côté navigateur : URL relative `/api/v1` (proxy Next → backend).
 * Côté serveur     : `CMS_API_INTERNAL_URL` (127.0.0.1:3001 par défaut).
 * Une liste vide de l'API est une réponse valide ; seul un échec réseau autorise
 * les chargeurs concernés à utiliser un JSON de secours. Les appels sont `no-store`.
 */

export const CMS_PREFIX = '/api/v1';
/** Même plafond côté catalogue public et sélecteur de contenu : vingt pages de cent fiches. */
export const CMS_BROWSE_LIMIT = 2_000;

export function cmsBrowserBase(): string {
  return process.env.NEXT_PUBLIC_CMS_API_URL || CMS_PREFIX;
}

export function cmsServerBase(): string {
  return process.env.CMS_API_INTERNAL_URL || `http://127.0.0.1:3001${CMS_PREFIX}`;
}

export function cmsBase(): string {
  return typeof window === 'undefined' ? cmsServerBase() : cmsBrowserBase();
}

export interface CmsListMeta {
  page?: number;
  limit?: number;
  total?: number;
  pageCount?: number;
  totalPages?: number;
}

const CMS_DIAGNOSTICS = process.env.CMS_DATA_LOGS !== '0';

function diagnosticPath(url: string): string {
  try {
    const parsed = new URL(url);
    const safe = new URLSearchParams();
    for (const key of ['locale', 'view', 'page', 'limit']) {
      const value = parsed.searchParams.get(key);
      if (value) safe.set(key, value);
    }
    return `${parsed.pathname}${safe.size ? `?${safe.toString()}` : ''}`;
  } catch {
    return url.split('?')[0];
  }
}

export class CmsError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = 'CmsError';
  }
}

type CmsEnvelope<T> = { success?: boolean; data?: T; message?: string; statusCode?: number };

/**
 * Le backend enveloppe ses réponses : `{ success, data }`. Les appelants veulent
 * la donnée, pas l'enveloppe — d'où ce dépliage, partagé avec `internalPost`.
 */
export function unwrap<T>(json: unknown): T {
  if (json && typeof json === 'object' && 'success' in (json as object)) {
    const env = json as CmsEnvelope<T>;
    return env.data as T;
  }
  return json as T;
}

export function unwrapList<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === 'object' && Array.isArray((payload as { data?: unknown }).data)) {
    return (payload as { data: T[] }).data;
  }
  return [];
}

export interface CmsRequestOptions extends Omit<RequestInit, 'body'> {
  token?: string | null;
  json?: unknown;
  timeoutMs?: number;
  /** Corps brut, utilisé lorsque `json` n'est pas fourni (upload de fichier…). */
  body?: BodyInit | null;
}

/**
 * IP réelle du visiteur à transmettre à Nest sur les appels serveur.
 *
 * Le middleware Next pose `x-forwarded-for` sur la requête entrante ; ici on le
 * relaie (rendus serveur, routes API) pour que le throttler Nest clef par
 * visiteur au lieu de clé sur 127.0.0.1 — sinon tous les utilisateurs
 * partagent le même seau et l'administration reçoit des 429 en rafale.
 * Hors contexte requête (middleware, tâches de fond) : `undefined`, l'appelant
 * peut alors passer sa propre valeur via `headers`.
 */
export async function incomingForwardedFor(): Promise<string | undefined> {
  if (typeof window !== 'undefined') return undefined;
  try {
    const [{ headers }, { resolveForwardedIp }] = await Promise.all([
      import('next/headers'),
      import('./client-ip'),
    ]);
    // Dernière entrée de confiance (append du proxy) : la première est
    // préfixable par le client et tournait le seau Nest à chaque requête.
    return resolveForwardedIp((await headers()).get('x-forwarded-for'));
  } catch {
    return undefined;
  }
}

export async function cmsFetch<T = unknown>(path: string, options: CmsRequestOptions = {}): Promise<T> {
  const { token, json, timeoutMs = 2500, headers, ...init } = options;
  const forwarded = await incomingForwardedFor();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = `${cmsBase()}${path.startsWith('/') ? path : `/${path}`}`;

  const startedAt = Date.now();
  const method = String(init.method || 'GET').toUpperCase();
  const diagnostic = CMS_DIAGNOSTICS && (url.includes('/public/') || url.includes('/home/sections'));
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(forwarded ? { 'x-forwarded-for': forwarded } : {}),
        ...(headers || {}),
      },
      body: json !== undefined ? JSON.stringify(json) : init.body,
      cache: 'no-store',
    });

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (diagnostic) {
      console.info(`[cms] ${method} ${diagnosticPath(url)} -> ${res.status} (${Date.now() - startedAt} ms)`);
    }

    if (!res.ok) {
      const raw = parsed && typeof parsed === 'object' && 'message' in parsed
        ? (parsed as { message: unknown }).message
        : '';
      const message = Array.isArray(raw) ? raw.join(' · ') : String(raw || '') || `CMS ${res.status}`;
      throw new CmsError(message, res.status, parsed);
    }

    return unwrap<T>(parsed);
  } catch (error) {
    if (diagnostic) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[cms] ${method} ${diagnosticPath(url)} failed after ${Date.now() - startedAt} ms: ${message}`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Lecture bornée des listes Nest. QueryDto refuse toute page de plus de 100 lignes. */
export async function cmsPagedList<T>(path: string, maxRows: number, options: CmsRequestOptions): Promise<T[]> {
  const size = Math.min(maxRows, 100);
  const rows: T[] = [];
  for (let page = 1; page <= Math.ceil(maxRows / size); page++) {
    const url = `${path}${path.includes('?') ? '&' : '?'}page=${page}&limit=${size}`;
    const result = await cmsFetch<{ data: T[]; meta?: CmsListMeta }>(url, options);
    const chunk = unwrapList<T>(result);
    rows.push(...chunk);
    if (chunk.length < size || page >= (result.meta?.totalPages ?? 1)) break;
  }
  return rows.slice(0, maxRows);
}

export async function cmsPublicList<T>(
  resource: string,
  locale?: string,
  extra: Record<string, string> = {},
): Promise<T[]> {
  const params = new URLSearchParams({
    view: 'block',
    limit: '100',
    ...(locale ? { locale } : {}),
    ...extra,
  });
  const payload = await cmsFetch<unknown>(`/public/${resource}?${params.toString()}`);
  const received = unwrapList<T>(payload);
  const rows = locale
    ? received.filter((row) => {
        const rowLocale = row && typeof row === 'object' ? (row as { locale?: unknown }).locale : undefined;
        return rowLocale === undefined || rowLocale === null || String(rowLocale).trim() === ''
          || String(rowLocale).trim().toLowerCase() === locale.toLowerCase();
      })
    : received;
  if (CMS_DIAGNOSTICS) {
    const locales = [...new Set(received.map((row) => {
      const value = row && typeof row === 'object' ? (row as { locale?: unknown }).locale : undefined;
      return String(value ?? '∅');
    }))].join(',');
    console.info(`[cms] list resource=${resource} locale=${locale || '∅'} rows=${rows.length} rejected=${received.length - rows.length} rowLocales=${locales || '∅'}`);
  }
  return rows;
}

export async function cmsPublicOne<T>(resource: string, idOrSlug: string, locale?: string): Promise<T | null> {
  const params = new URLSearchParams(locale ? { locale } : {});
  const qs = params.toString();
  try {
    return await cmsFetch<T>(`/public/${resource}/${encodeURIComponent(idOrSlug)}${qs ? `?${qs}` : ''}`);
  } catch {
    return null;
  }
}

/**
 * Récupère les versions linguistiques d'une fiche (endpoint
 * `/public/{resource}/{idOrSlug}/translations`).
 *
 * Sert au sélecteur de langue : il obtient l'id + le slug de la fiche
 * équivalente dans la langue cible et peut donc rediriger vers
 * `/{locale}/solutions/{id}-{slug-traduit}` plutôt que vers la liste.
 */
export async function cmsPublicTranslations<T>(
  resource: string,
  idOrSlug: string,
): Promise<T[]> {
  try {
    const payload = await cmsFetch<unknown>(
      `/public/${resource}/${encodeURIComponent(idOrSlug)}/translations`,
    );
    return unwrapList<T>(payload);
  } catch {
    return [];
  }
}
