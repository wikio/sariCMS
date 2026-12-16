import path from 'node:path';

/**
 * Runtime filesystem locations for mutable Next.js data.
 *
 * Set SARICMS_STORAGE_ROOT to a persistent mounted directory, or override an
 * individual directory with SARICMS_DATA_DIR / SARICMS_MESSAGES_DIR /
 * SARICMS_TRANSLATE_DIR / SARICMS_LOGS_DIR. Defaults preserve the repository's
 * historic layout for local development.
 */
export type StorageArea = 'data' | 'messages' | 'translate' | 'logs';

const ENV_BY_AREA: Record<StorageArea, string> = {
  data: 'SARICMS_DATA_DIR',
  messages: 'SARICMS_MESSAGES_DIR',
  translate: 'SARICMS_TRANSLATE_DIR',
  logs: 'SARICMS_LOGS_DIR',
};

const DEFAULT_DIRS: Record<StorageArea, (...parts: string[]) => string> = {
  data: (...parts) => path.join(process.cwd(), 'data', ...parts),
  messages: (...parts) => path.join(process.cwd(), 'messages', ...parts),
  translate: (...parts) => path.join(process.cwd(), 'translate', ...parts),
  logs: (...parts) => path.join(process.cwd(), 'logs', ...parts),
};

/** Resolve an application-owned mutable directory to its configured runtime path. */
export function storageDir(area: StorageArea): string {
  const explicit = String(process.env[ENV_BY_AREA[area]] || '').trim();
  if (explicit) return path.resolve(explicit);
  const root = String(process.env.SARICMS_STORAGE_ROOT || '').trim();
  if (root) return path.resolve(root, area);
  return DEFAULT_DIRS[area]();
}

/** Resolve a file below a configured mutable directory. */
export function storageFile(area: StorageArea, ...parts: string[]): string {
  return path.join(storageDir(area), ...parts);
}
