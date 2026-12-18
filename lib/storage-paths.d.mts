/** Types de `lib/storage-paths.mjs` (implémentation unique, voir le fichier). */
export type StorageArea = 'uploads' | 'canvas' | 'data' | 'messages' | 'translate' | 'logs';
export const STORAGE_AREAS: readonly StorageArea[];
export function storageDir(area: StorageArea): string;
export function storageFile(area: StorageArea, ...parts: string[]): string;
