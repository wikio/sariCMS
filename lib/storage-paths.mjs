/**
 * lib/storage-paths.mjs — où vit ce que sariCMS écrit à l'exécution.
 *
 * Le dépôt garde ses valeurs par défaut (dev local, tests) : chaque zone retombe
 * sur son emplacement historique relatif au répertoire de travail. En production,
 * ces emplacements ne doivent pas vivre dans le répertoire de la release — une
 * reconstruction ou un redéploiement les effacerait. Deux variables suffisent :
 *
 * - `SARICMS_STORAGE_ROOT` : racine unique qui reproduit l'arborescence du dépôt
 *   (`data/`, `messages/`, `translate/`, `logs/`, `public/uploads/`,
 *   `public/canvas/`) — un montage unique, celui de `/srv/saricms/shared` dans la
 *   recette Nginx/systemd ;
 * - `SARICMS_<ZONE>_DIR` : surcharge d'une seule zone (par exemple
 *   `SARICMS_UPLOADS_DIR`), pour un montage par volume.
 *
 * Les anciennes variables `SARI_GED_ROOT` / `SARI_CANVAS_ROOT` restent lues en
 * repli : elles désignent déjà les racines GED/canvas côté Next et côté Nest
 * (`GED_UPLOAD_DIR` / `GED_CANVAS_DIR`). Les deux moitiés de l'application
 * doivent désigner le même dossier physique.
 *
 * Le fichier est écrit en JavaScript nu (`node:path` seulement, aucun await de
 * premier niveau) : il est lu par Next (bundle serveur), par les scripts Node
 * (`node scripts/test-*.mjs`), par la transpilation CommonJS des tests qui
 * chargent les modules TypeScript (`scripts/test-support/load-tsx.mjs`) et par
 * `lib/ged/store.mjs`. Une seule implémentation, donc pas de divergence entre
 * les deux moitiés.
 */
import path from 'node:path';

/** Les zones mutables du runtime. */
export const STORAGE_AREAS = Object.freeze([
  'uploads',
  'canvas',
  'data',
  'messages',
  'translate',
  'logs',
]);

/** Variable propre à chaque zone, prioritaire sur la racine commune. */
const ENV_BY_AREA = Object.freeze({
  uploads: 'SARICMS_UPLOADS_DIR',
  canvas: 'SARICMS_CANVAS_DIR',
  data: 'SARICMS_DATA_DIR',
  messages: 'SARICMS_MESSAGES_DIR',
  translate: 'SARICMS_TRANSLATE_DIR',
  logs: 'SARICMS_LOGS_DIR',
});

/** Anciennes variables lues en repli (GED/canvas côté Next). */
const LEGACY_ENV_BY_AREA = Object.freeze({
  uploads: 'SARI_GED_ROOT',
  canvas: 'SARI_CANVAS_ROOT',
});

/** Emplacement relatif au répertoire de travail, historique du dépôt. */
const DEFAULT_RELATIVE = Object.freeze({
  uploads: ['public', 'uploads'],
  canvas: ['public', 'canvas'],
  data: ['data'],
  messages: ['messages'],
  translate: ['translate'],
  logs: ['logs'],
});

function readEnv(name) {
  if (!name) return '';
  return String(process.env[name] || '').trim();
}

function assertArea(area) {
  if (!STORAGE_AREAS.includes(area)) {
    throw new Error(`Zone de stockage inconnue : « ${area} » (${STORAGE_AREAS.join(', ')}).`);
  }
}

/**
 * Résout le répertoire d'une zone mutable, en chemin absolu.
 *
 * Ordre : `SARICMS_<ZONE>_DIR` → `SARI_GED_ROOT`/`SARI_CANVAS_ROOT` →
 * `SARICMS_STORAGE_ROOT/<chemin du dépôt>` → `<cwd>/<chemin du dépôt>`.
 *
 * @param {'uploads'|'canvas'|'data'|'messages'|'translate'|'logs'} area
 * @returns {string}
 */
export function storageDir(area) {
  assertArea(area);
  const explicit = readEnv(ENV_BY_AREA[area]);
  if (explicit) return path.resolve(explicit);
  const legacy = readEnv(LEGACY_ENV_BY_AREA[area]);
  if (legacy) return path.resolve(legacy);
  const root = readEnv('SARICMS_STORAGE_ROOT');
  if (root) return path.resolve(root, ...DEFAULT_RELATIVE[area]);
  return path.join(process.cwd(), ...DEFAULT_RELATIVE[area]);
}

/**
 * Résout un fichier sous une zone mutable (`storageFile('data', 'seo.json')`).
 *
 * @param {'uploads'|'canvas'|'data'|'messages'|'translate'|'logs'} area
 * @param {...string} parts
 * @returns {string}
 */
export function storageFile(area, ...parts) {
  return path.join(storageDir(area), ...parts);
}
