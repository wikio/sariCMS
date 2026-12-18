import * as path from 'path';
import { backendStoragePath } from './storage-paths';

const env = (values: Record<string, string | undefined>) => (key: string) => values[key];

/**
 * Chemin attendu, construit avec `path.resolve` comme le code testé.
 *
 * Une chaîne littérale `/srv/saricms/shared/...` ne vaut que sur POSIX : sous
 * Windows, `path.resolve` préfixe le lecteur courant et emploie `\`, si bien
 * que ces assertions échouaient sur un poste Windows alors que le code était
 * juste. Comparer deux chemins résolus garde le même contrôle partout.
 */
const at = (...parts: string[]) => path.resolve(...parts);

describe('Chemin de stockage du backend', () => {
  it('sans variable : les défauts du dépôt sont inchangés', () => {
    const cwd = process.cwd();
    expect(backendStoragePath('uploads', env({}))).toBe(path.resolve(cwd, '..', 'public', 'uploads'));
    expect(backendStoragePath('canvas', env({}))).toBe(path.resolve(cwd, '..', 'public', 'canvas'));
    expect(backendStoragePath('json', env({}))).toBe(path.resolve(cwd, 'storage', 'json'));
    expect(backendStoragePath('cache', env({}))).toBe(path.resolve(cwd, 'storage', 'cache', 'keyv.json'));
    expect(backendStoragePath('catalogData', env({}))).toBeUndefined();
  });

  it('SARICMS_STORAGE_ROOT place chaque zone comme le frontend', () => {
    const root = env({ SARICMS_STORAGE_ROOT: '/srv/saricms/shared' });
    expect(backendStoragePath('uploads', root)).toBe(at('/srv/saricms/shared/public/uploads'));
    expect(backendStoragePath('canvas', root)).toBe(at('/srv/saricms/shared/public/canvas'));
    expect(backendStoragePath('json', root)).toBe(at('/srv/saricms/shared/backend/storage/json'));
    expect(backendStoragePath('cache', root)).toBe(at('/srv/saricms/shared/backend/storage/cache/keyv.json'));
    expect(backendStoragePath('catalogData', root)).toBe(at('/srv/saricms/shared/data'));
  });

  it('les variables historiques gardent la priorité', () => {
    const value = env({
      SARICMS_STORAGE_ROOT: '/srv/saricms/shared',
      GED_UPLOAD_DIR: '/custom/uploads',
      GED_CANVAS_DIR: '/custom/canvas',
      JSON_STORE_PATH: '/custom/json',
      CACHE_L2_PATH: '/custom/cache/keyv.json',
      CATALOG_JSON_PATH: '/custom/data',
    });
    expect(backendStoragePath('uploads', value)).toBe(at('/custom/uploads'));
    expect(backendStoragePath('canvas', value)).toBe(at('/custom/canvas'));
    expect(backendStoragePath('json', value)).toBe(at('/custom/json'));
    expect(backendStoragePath('cache', value)).toBe(at('/custom/cache/keyv.json'));
    expect(backendStoragePath('catalogData', value)).toBe(at('/custom/data'));
  });

  it('les variables par zone du frontend s’appliquent en repli', () => {
    const value = env({
      SARICMS_STORAGE_ROOT: '/srv/saricms/shared',
      SARICMS_UPLOADS_DIR: '/mnt/uploads',
      SARICMS_CANVAS_DIR: '/mnt/canvas',
      SARICMS_DATA_DIR: '/mnt/data',
    });
    expect(backendStoragePath('uploads', value)).toBe(at('/mnt/uploads'));
    expect(backendStoragePath('canvas', value)).toBe(at('/mnt/canvas'));
    expect(backendStoragePath('catalogData', value)).toBe(at('/mnt/data'));
    // La variable historique garde le dernier mot quand les deux sont posées.
    const both = env({
      SARICMS_UPLOADS_DIR: '/mnt/uploads',
      GED_UPLOAD_DIR: '/ged',
      SARICMS_STORAGE_ROOT: '/srv/saricms/shared',
    });
    expect(backendStoragePath('uploads', both)).toBe(at('/ged'));
  });

  it('une valeur vide ou espacée ne masque pas le repli', () => {
    const value = env({ GED_UPLOAD_DIR: '   ', SARICMS_STORAGE_ROOT: '/srv/saricms/shared' });
    expect(backendStoragePath('uploads', value)).toBe(at('/srv/saricms/shared/public/uploads'));
  });
});
