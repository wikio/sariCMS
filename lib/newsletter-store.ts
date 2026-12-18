/**
 * Liste d'abonnement de secours, sans base de données.
 *
 * Le CMS garde les abonnements dans sa table `newsletter_subscribers`. Ce
 * fichier n'intervient que quand l'API n'est pas joignable (développement sans
 * backend, mutualisation sans MySQL) : le formulaire du site ne doit jamais
 * faire perdre une inscription.
 *
 * Une adresse par ligne, en minuscules, et une suppression douce : se
 * désinscrire ne détruit pas l'historique (date de retrait, origine), et la
 * réinscription remet la fiche à jour au lieu de créer un doublon.
 */
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { storageFile } from './storage-paths.mjs';

export type SubscriberStatus = 'pending' | 'subscribed' | 'unsubscribed' | 'bounced' | 'blocked';

export interface SubscriberRow {
  id: string;
  email: string;
  name?: string | null;
  locale: string;
  status: SubscriberStatus | string;
  source?: string | null;
  consent?: boolean;
  topics?: string[];
  notes?: string | null;
  token?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  subscribedAt?: string | null;
  unsubscribedAt?: string | null;
  /** Motif choisi au désabonnement (`no-longer-wants`, `too-many-emails`…). */
  unsubscribeReason?: string | null;
  /** Commentaire libre qui accompagne le motif. */
  unsubscribeNote?: string | null;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

interface Store {
  version: number;
  rows: SubscriberRow[];
}

// Source unique : `SARICMS_STORAGE_ROOT` / `SARICMS_DATA_DIR` (voir lib/storage-paths.mjs).
const FILE = storageFile('data', 'newsletter.json');

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export async function readStore(): Promise<Store> {
  try {
    const raw = await fs.readFile(FILE, 'utf8');
    const parsed = JSON.parse(raw) as Store;
    if (parsed && Array.isArray(parsed.rows)) return parsed;
  } catch {
    /* fichier absent : liste vide */
  }
  return { version: 1, rows: [] };
}

/** Compteur de fichiers temporaires, voir `writeStore`. */
let tmpSeq = 0;

/**
 * Écriture atomique.
 *
 * Le nom du temporaire porte le PID **et** un compteur : avec un nom fixe, deux
 * écritures menées de front visaient le même chemin, la première le renommait et
 * la seconde échouait en `ENOENT` — et le fichier pouvait rester tronqué. Un
 * échec nettoie son temporaire au lieu de le laisser derrière lui.
 */
async function writeStore(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.${(tmpSeq += 1)}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), 'utf8');
    await fs.rename(tmp, FILE);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw err;
  }
}

/**
 * File d'exclusion des mutateurs.
 *
 * Chacun fait lire-modifier-écrire sur le fichier entier : deux appels menés de
 * front lisaient la même version, puis le dernier écrasait l'autre. Douze
 * inscriptions simultanées n'en laissaient qu'une. Les mettre bout à bout suffit
 * — la liste est petite et ces appels sont rares.
 *
 * Un rejet n'empoisonne pas la file : le suivant part quand même.
 */
let storeLock: Promise<unknown> = Promise.resolve();

function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = storeLock.then(task, task);
  storeLock = run.then(() => undefined, () => undefined);
  return run;
}

/** Enveloppe un mutateur sans lui faire perdre sa signature. */
function exclusiveFn<Args extends unknown[], Out>(fn: (...args: Args) => Promise<Out>) {
  return (...args: Args): Promise<Out> => exclusive(() => fn(...args));
}

const ACTIVE_STATUSES = new Set<SubscriberStatus>(['pending', 'subscribed']);

/** Inscription / réinscription. Une adresse connue est réactivée, pas dupliquée. */
/**
 * Inscription / réinscription. Une adresse connue est réactivée, pas dupliquée.
 *
 * `duplicate` signale que l'adresse était déjà active (le formulaire doit le
 * dire plutôt qu'annoncer une nouvelle inscription), `reactivated` qu'elle avait
 * été retirée et revient.
 */
async function subscribeImpl(input: {
  email: string;
  name?: string;
  locale?: string;
  source?: string;
  consent?: boolean;
  topics?: string[];
  notes?: string;
  ip?: string;
  userAgent?: string;
}): Promise<{ created: boolean; duplicate: boolean; reactivated: boolean; row: SubscriberRow }> {
  const store = await readStore();
  const email = normalizeEmail(input.email);
  const now = new Date().toISOString();
  const existing = store.rows.find((row) => row.email === email);
  const fields = {
    email,
    name: input.name?.trim() || existing?.name || null,
    locale: input.locale || existing?.locale || 'fr',
    status: 'subscribed' as SubscriberStatus,
    source: input.source || existing?.source || 'form',
    consent: input.consent ?? existing?.consent ?? true,
    topics: input.topics?.length ? input.topics : existing?.topics,
    notes: input.notes?.trim() || existing?.notes || null,
    ip: input.ip ?? existing?.ip ?? null,
    userAgent: input.userAgent ?? existing?.userAgent ?? null,
    subscribedAt: now,
    unsubscribedAt: null,
    updatedAt: now,
  };

  if (existing) {
    const wasActive = existing.status === 'subscribed' || existing.status === 'pending';
    Object.assign(existing, fields, { deleted: false });
    await writeStore(store);
    return { created: false, duplicate: wasActive, reactivated: !wasActive, row: existing };
  }

  const row: SubscriberRow = {
    id: randomUUID(),
    token: randomUUID(),
    createdAt: now,
    ...fields,
    subscribedAt: now,
  } as SubscriberRow;
  store.rows.unshift(row);
  await writeStore(store);
  return { created: true, duplicate: false, reactivated: false, row };
}

async function unsubscribeImpl(input: {
  email?: string;
  token?: string;
  reason?: string;
  reasonNote?: string;
}) {
  const store = await readStore();
  const email = input.email ? normalizeEmail(input.email) : '';
  const row = store.rows.find(
    (item) => (input.token && item.token === input.token) || (email && item.email === email),
  );
  if (!row) return { done: false as const };
  const now = new Date().toISOString();
  // Le motif et le commentaire sont enregistrés avec le statut : un retrait sans
  // explication ne sert à rien, et c'est le seul moment où le visiteur veut bien
  // dire pourquoi il part.
  row.status = 'unsubscribed';
  row.unsubscribedAt = now;
  row.unsubscribeReason = input.reason || 'unspecified';
  if (input.reasonNote?.trim()) row.unsubscribeNote = input.reasonNote.trim();
  row.updatedAt = now;
  await writeStore(store);
  return { done: true as const, row };
}

/** Confirmation d'une inscription (double opt-in). */
async function confirmSubscriberImpl(token: string): Promise<SubscriberRow | null> {
  if (!token) return null;
  const store = await readStore();
  const row = store.rows.find((item) => item.token === token);
  if (!row) return null;
  if (row.status !== 'subscribed') {
    const now = new Date().toISOString();
    Object.assign(row, { status: 'subscribed', subscribedAt: now, unsubscribedAt: null, updatedAt: now, deleted: false });
    await writeStore(store);
  }
  return row;
}

export async function listSubscribers(query: {
  search?: string;
  status?: string;
  locale?: string;
  source?: string;
  includeDeleted?: boolean;
} = {}): Promise<SubscriberRow[]> {
  const store = await readStore();
  let rows = store.rows.filter((row) => (query.includeDeleted ? true : !row.deleted));
  if (query.status) rows = rows.filter((row) => row.status === query.status);
  if (query.locale) rows = rows.filter((row) => row.locale === query.locale);
  if (query.source) rows = rows.filter((row) => row.source === query.source);
  const needle = (query.search || '').trim().toLowerCase();
  if (needle) {
    rows = rows.filter((row) =>
      [row.email, row.name, row.notes, row.source].filter(Boolean).join(' ').toLowerCase().includes(needle),
    );
  }
  return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function createSubscriberImpl(input: Partial<SubscriberRow> & { email: string }): Promise<SubscriberRow> {
  const store = await readStore();
  const email = normalizeEmail(input.email);
  const now = new Date().toISOString();
  const row = {
    id: randomUUID(),
    token: randomUUID(),
    email,
    name: input.name || null,
    locale: input.locale || 'fr',
    status: ACTIVE_STATUSES.has((input.status || 'subscribed') as SubscriberStatus)
      ? (input.status || 'subscribed')
      : 'subscribed',
    source: input.source || 'admin',
    consent: input.consent ?? true,
    topics: input.topics || [],
    notes: input.notes || null,
    subscribedAt: input.subscribedAt || now,
    unsubscribedAt: input.status === 'unsubscribed' ? now : null,
    createdAt: now,
    updatedAt: now,
    deleted: false,
  } as SubscriberRow;
  store.rows.unshift(row);
  await writeStore(store);
  return row;
}

async function updateSubscriberImpl(id: string, patch: Partial<SubscriberRow>): Promise<SubscriberRow | null> {
  const store = await readStore();
  const row = store.rows.find((item) => item.id === id);
  if (!row) return null;
  if (patch.email) patch = { ...patch, email: normalizeEmail(patch.email) };
  Object.assign(row, patch, { updatedAt: new Date().toISOString() });
  await writeStore(store);
  return row;
}

/** Corbeille (flag) puis purge définitive sur demande. */
async function deleteSubscriberImpl(id: string, hard = false): Promise<boolean> {
  const store = await readStore();
  const idx = store.rows.findIndex((item) => item.id === id);
  if (idx < 0) return false;
  if (hard) store.rows.splice(idx, 1);
  else store.rows[idx] = { ...store.rows[idx], deleted: true, updatedAt: new Date().toISOString() };
  await writeStore(store);
  return true;
}

async function restoreSubscriberImpl(id: string): Promise<boolean> {
  const store = await readStore();
  const row = store.rows.find((item) => item.id === id);
  if (!row) return false;
  row.deleted = false;
  row.updatedAt = new Date().toISOString();
  await writeStore(store);
  return true;
}

async function bulkStatusImpl(ids: string[], status: string, reason?: string): Promise<number> {
  const store = await readStore();
  const now = new Date().toISOString();
  let done = 0;
  for (const row of store.rows) {
    if (!ids.includes(row.id)) continue;
    if (status === 'delete') {
      row.deleted = true;
    } else {
      row.status = status;
      if (status === 'subscribed') row.subscribedAt = now;
      if (status === 'unsubscribed') {
        row.unsubscribedAt = now;
        // Un retrait déclenché de l'écran n'a pas de motif visiteur : on note
        // l'origine administrative, ou celle transmise par l'écran.
        row.unsubscribeReason = reason || 'unsubscribed-by-admin';
      }
    }
    row.updatedAt = now;
    done += 1;
  }
  await writeStore(store);
  return done;
}

export async function subscriberStats() {
  const rows = await listSubscribers();
  const out: Record<string, number> = { total: rows.length };
  for (const row of rows) out[row.status] = (out[row.status] || 0) + 1;
  return out;
}

/**
 * Les centres d'intérêt déjà vus, du plus fréquent au plus rare : c'est ce qui
 * alimente l'autocomplétion de l'écran d'administration, sans imposer une liste
 * fermée (le visiteur peut très bien écrire « IRM » une seule fois).
 */
export async function distinctTopics(): Promise<Array<{ topic: string; count: number }>> {
  const rows = await listSubscribers();
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const raw of row.topics || []) {
      const topic = String(raw).trim();
      if (!topic) continue;
      counts.set(topic, (counts.get(topic) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));
}

/**
 * Une ligne de la base comme une ligne du fichier : les colonnes sont les mêmes,
 * et l'appelant n'a pas à convertir son type pour exporter.
 */
export function toCsv<T extends object>(rows: readonly T[]): string {
  const head = [
    'email', 'name', 'locale', 'status', 'source', 'consent', 'topics',
    'subscribedAt', 'unsubscribedAt', 'notes', 'unsubscribeReason', 'unsubscribeNote',
  ];
  const esc = (v: unknown) => {
    const text = Array.isArray(v) ? v.join('|') : v === null || v === undefined ? '' : String(v);
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [
    head.join(','),
    ...rows.map((row) => head.map((k) => esc((row as unknown as Record<string, unknown>)[k])).join(',')),
  ].join('\n');
}

/**
 * Mutateurs exportés, mis bout à bout par `exclusive`.
 *
 * Les lecteurs (`readStore`, `listSubscribers`, `subscriberStats`,
 * `distinctTopics`) restent hors file : ils ne modifient rien et n'ont pas à
 * attendre un envoi en cours.
 */
export const subscribe = exclusiveFn(subscribeImpl);
export const unsubscribe = exclusiveFn(unsubscribeImpl);
export const confirmSubscriber = exclusiveFn(confirmSubscriberImpl);
export const createSubscriber = exclusiveFn(createSubscriberImpl);
export const updateSubscriber = exclusiveFn(updateSubscriberImpl);
export const deleteSubscriber = exclusiveFn(deleteSubscriberImpl);
export const restoreSubscriber = exclusiveFn(restoreSubscriberImpl);
export const bulkStatus = exclusiveFn(bulkStatusImpl);
