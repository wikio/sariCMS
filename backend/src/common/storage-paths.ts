import * as path from 'path';

/**
 * Répertoires mutables du backend (NestJS) — même convention que le frontend
 * (`lib/storage-paths.mjs`) :
 *
 * - les variables historiques gardent la priorité (`JSON_STORE_PATH`,
 *   `CACHE_L2_PATH`, `CATALOG_JSON_PATH`, `GED_UPLOAD_DIR`, `GED_CANVAS_DIR`) ;
 * - puis la variable par zone du frontend (`SARICMS_UPLOADS_DIR`,
 *   `SARICMS_CANVAS_DIR`, `SARICMS_DATA_DIR` pour le catalogue) ;
 * - sinon `SARICMS_STORAGE_ROOT` place chaque zone au même endroit relatif que
 *   dans le dépôt (`<root>/public/uploads`, `<root>/public/canvas`,
 *   `<root>/backend/storage/json`, `<root>/runtime/data`) — utile quand les deux
 *   services partagent un seul volume monté (Coolify, Docker Compose) ;
 * - sinon les valeurs par défaut du dépôt restent inchangées (dev local, tests).
 *
 * `get` est injecté (généralement `ConfigService.get`) pour que le calcul reste
 * testable sans variable d'environnement globale.
 */
export type BackendStorageArea = 'uploads' | 'canvas' | 'json' | 'cache' | 'catalogData';

type EnvGetter = (key: string) => string | undefined;

const LEGACY_ENV: Record<BackendStorageArea, string> = {
  uploads: 'GED_UPLOAD_DIR',
  canvas: 'GED_CANVAS_DIR',
  json: 'JSON_STORE_PATH',
  cache: 'CACHE_L2_PATH',
  catalogData: 'CATALOG_JSON_PATH',
};

/**
 * Variables par zone du frontend (`lib/storage-paths.mjs`), lues ici en repli
 * pour qu'une seule paire de réglages — une variable identique dans les deux
 * services — suffise quand le volume est monté séparément par dossier.
 */
const SHARED_ENV: Partial<Record<BackendStorageArea, string>> = {
  uploads: 'SARICMS_UPLOADS_DIR',
  canvas: 'SARICMS_CANVAS_DIR',
  catalogData: 'SARICMS_DATA_DIR',
};

/** Chemin, relatif à `SARICMS_STORAGE_ROOT`, de chaque zone. */
const UNDER_ROOT: Record<BackendStorageArea, string[]> = {
  uploads: ['public', 'uploads'],
  canvas: ['public', 'canvas'],
  json: ['backend', 'storage', 'json'],
  cache: ['backend', 'storage', 'cache', 'keyv.json'],
  catalogData: ['data'],
};

/** Chemin par défaut, relatif au répertoire de travail du processus Nest (`backend/`). */
const DEFAULT_RELATIVE: Record<BackendStorageArea, string[]> = {
  uploads: ['..', 'public', 'uploads'],
  canvas: ['..', 'public', 'canvas'],
  json: ['storage', 'json'],
  cache: ['storage', 'cache', 'keyv.json'],
  // `CATALOG_JSON_PATH` n'a pas de valeur par défaut unique : l'import catalogue
  // essaie plusieurs candidats (voir `CatalogImportService.resolveDataRoot`).
  catalogData: ['..', 'data'],
};

function clean(value: string | undefined): string {
  return String(value ?? '').trim();
}

/**
 * Résout un répertoire (ou fichier) mutable du backend en chemin absolu.
 * Rend `undefined` pour `catalogData` quand rien n'est configuré : l'appelant
 * garde alors sa propre liste de candidats.
 */
export function backendStoragePath(
  area: BackendStorageArea,
  get: EnvGetter,
  options: { fallbackToDefault?: boolean } = {},
): string | undefined {
  const legacy = clean(get(LEGACY_ENV[area]));
  if (legacy) return path.resolve(legacy);
  const shared = SHARED_ENV[area] ? clean(get(SHARED_ENV[area] as string)) : '';
  if (shared) return path.resolve(shared);
  const root = clean(get('SARICMS_STORAGE_ROOT'));
  if (root) return path.resolve(root, ...UNDER_ROOT[area]);
  if (area === 'catalogData' || options.fallbackToDefault === false) return undefined;
  return path.resolve(process.cwd(), ...DEFAULT_RELATIVE[area]);
}

/** Variante pour les services qui lisent directement `process.env` (cache L2). */
export function backendStoragePathFromEnv(area: BackendStorageArea): string | undefined {
  return backendStoragePath(area, (key) => process.env[key]);
}
