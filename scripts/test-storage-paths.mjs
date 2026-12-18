#!/usr/bin/env node
/**
 * scripts/test-storage-paths.mjs — résolution des chemins de stockage et
 * service des médias.
 *
 *   npm run storage:test
 *
 * Ce qui est vérifié :
 *
 * 1. `lib/storage-paths.mjs` : les défauts du dépôt sont inchangés sans
 *    variable ; `SARICMS_STORAGE_ROOT` reproduit l'arborescence ; une variable
 *    par zone l'emporte sur la racine ; `SARI_GED_ROOT`/`SARI_CANVAS_ROOT`
 *    restent lus en repli ; un chemin relatif est résolu depuis le cwd ;
 *    le module est chargeable en ESM **et** en CommonJS (les tests qui
 *    transpilent les modules TypeScript le `require`).
 * 2. `backend/src/common/storage-paths.ts` : les variables historiques
 *    (`GED_UPLOAD_DIR`, `GED_CANVAS_DIR`, `JSON_STORE_PATH`, `CACHE_L2_PATH`,
 *    `CATALOG_JSON_PATH`) gardent la priorité, `SARICMS_STORAGE_ROOT` sert de
 *    repli cohérent avec le frontend, sinon les défauts du dépôt.
 * 3. La route `app/api/storage/[area]/[...segments]` : elle sert les fichiers
 *    écrits à l'exécution (hors `public/` connu au démarrage) avec la CSP
 *    restrictive, répond 404 au fichier absent et refuse toute évasion de
 *    chemin (`..`, segment caché, zone inconnue).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const ENV_KEYS = [
  'SARICMS_STORAGE_ROOT',
  'SARICMS_UPLOADS_DIR',
  'SARICMS_CANVAS_DIR',
  'SARICMS_DATA_DIR',
  'SARICMS_MESSAGES_DIR',
  'SARICMS_TRANSLATE_DIR',
  'SARICMS_LOGS_DIR',
  'SARICMS_FONTS_DIR',
  'SARI_GED_ROOT',
  'SARI_CANVAS_ROOT',
  'GED_UPLOAD_DIR',
  'GED_CANVAS_DIR',
  'JSON_STORE_PATH',
  'CACHE_L2_PATH',
  'CATALOG_JSON_PATH',
];

const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
const clearEnv = () => {
  for (const key of ENV_KEYS) delete process.env[key];
};

let passed = 0;
let failed = 0;
async function check(label, fn) {
  try {
    clearEnv();
    await fn();
    passed += 1;
    console.log(`  ✓ ${label}`);
  } catch (error) {
    failed += 1;
    console.error(`  ✗ ${label}\n    ${error?.stack || error}`);
  } finally {
    clearEnv();
  }
}

/** Charge un module TypeScript isolé (transpilation CommonJS), comme les tests du dépôt. */
function loadTs(relativePath, imports = {}) {
  const abs = path.resolve(ROOT, relativePath);
  const source = fs.readFileSync(abs, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: abs,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const localRequire = (id) => {
    if (Object.prototype.hasOwnProperty.call(imports, id)) return imports[id];
    if (id.startsWith('./') || id.startsWith('../')) {
      const target = path.resolve(path.dirname(abs), id);
      if (fs.existsSync(target)) return require(target);
      if (fs.existsSync(`${target}.ts`)) return loadTs(path.relative(ROOT, `${target}.ts`), imports);
    }
    return require(id);
  };
  const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', outputText);
  fn(localRequire, mod, mod.exports, abs, path.dirname(abs));
  return mod.exports;
}

const storage = await import(pathToFileURL(path.join(ROOT, 'lib/storage-paths.mjs')).href);
const cwd = process.cwd();
/**
 * Chemin attendu, construit avec `path.resolve` comme le module testé.
 *
 * Les valeurs littérales `/srv/saricms/shared/...` ne valent que sur POSIX :
 * sous Windows, `path.resolve('/srv/...')` préfixe le lecteur courant et mêle
 * les séparateurs. Comparer à une chaîne portable garde le même contrôle des
 * deux côtés.
 */
const at = (...parts) => path.resolve(...parts);

try {
  console.log('— lib/storage-paths.mjs —');

  await check('sans variable : les défauts du dépôt sont inchangés', () => {
    assert.equal(storage.storageDir('uploads'), path.join(cwd, 'public', 'uploads'));
    assert.equal(storage.storageDir('canvas'), path.join(cwd, 'public', 'canvas'));
    assert.equal(storage.storageDir('data'), path.join(cwd, 'data'));
    assert.equal(storage.storageDir('messages'), path.join(cwd, 'messages'));
    assert.equal(storage.storageDir('translate'), path.join(cwd, 'translate'));
    assert.equal(storage.storageDir('logs'), path.join(cwd, 'logs'));
    assert.equal(storage.storageFile('data', 'seo.json'), path.join(cwd, 'data', 'seo.json'));
    assert.equal(storage.storageFile('messages', 'fr.json'), path.join(cwd, 'messages', 'fr.json'));
  });

  await check('SARICMS_STORAGE_ROOT reproduit l’arborescence du dépôt', () => {
    process.env.SARICMS_STORAGE_ROOT = '/srv/saricms/shared';
    assert.equal(storage.storageDir('uploads'), at('/srv/saricms/shared/public/uploads'));
    assert.equal(storage.storageDir('canvas'), at('/srv/saricms/shared/public/canvas'));
    assert.equal(storage.storageDir('data'), at('/srv/saricms/shared/data'));
    assert.equal(storage.storageDir('messages'), at('/srv/saricms/shared/messages'));
    assert.equal(storage.storageDir('translate'), at('/srv/saricms/shared/translate'));
    assert.equal(storage.storageDir('logs'), at('/srv/saricms/shared/logs'));
    assert.equal(storage.storageFile('translate', 'fr', 'home.json'), path.join(at('/srv/saricms/shared/translate'), 'fr', 'home.json'));
  });

  await check('une variable par zone l’emporte sur la racine', () => {
    process.env.SARICMS_STORAGE_ROOT = '/srv/saricms/shared';
    process.env.SARICMS_DATA_DIR = '/mnt/cms/data-custom';
    process.env.SARICMS_UPLOADS_DIR = '/mnt/cms/uploads';
    assert.equal(storage.storageDir('data'), at('/mnt/cms/data-custom'));
    assert.equal(storage.storageFile('data', 'mail', 'policy.json'), path.join(at('/mnt/cms/data-custom'), 'mail', 'policy.json'));
    assert.equal(storage.storageDir('uploads'), at('/mnt/cms/uploads'));
    assert.equal(storage.storageDir('canvas'), at('/srv/saricms/shared/public/canvas'));
  });

  await check('SARI_GED_ROOT / SARI_CANVAS_ROOT restent lus en repli', () => {
    process.env.SARICMS_STORAGE_ROOT = '/srv/saricms/shared';
    process.env.SARI_GED_ROOT = '/legacy/uploads';
    process.env.SARI_CANVAS_ROOT = '/legacy/canvas';
    assert.equal(storage.storageDir('uploads'), at('/legacy/uploads'));
    assert.equal(storage.storageDir('canvas'), at('/legacy/canvas'));
    process.env.SARICMS_UPLOADS_DIR = '/override/uploads';
    assert.equal(storage.storageDir('uploads'), at('/override/uploads'));
  });

  await check('un chemin relatif est résolu depuis le répertoire de travail (et les espaces ignorés)', () => {
    process.env.SARICMS_MESSAGES_DIR = '  relative-messages  ';
    assert.equal(storage.storageDir('messages'), path.resolve('relative-messages'));
    process.env.SARICMS_LOGS_DIR = '   ';
    assert.equal(storage.storageDir('logs'), path.join(cwd, 'logs'));
  });

  await check('une zone inconnue est refusée', () => {
    assert.throws(() => storage.storageDir('secrets'), /Zone de stockage inconnue/);
  });

  await check('le module est chargeable en CommonJS (require) sans await de premier niveau', () => {
    const cjs = require(path.join(ROOT, 'lib/storage-paths.mjs'));
    assert.equal(typeof cjs.storageDir, 'function');
    assert.equal(typeof cjs.storageFile, 'function');
    assert.equal(cjs.storageDir('data'), path.join(cwd, 'data'));
    process.env.SARICMS_STORAGE_ROOT = '/srv/saricms/shared';
    assert.equal(cjs.storageDir('data'), at('/srv/saricms/shared/data'));
  });

  console.log('\n— backend/src/common/storage-paths.ts —');

  const backend = loadTs('backend/src/common/storage-paths.ts');
  const resolve = (env, area, options) => backend.backendStoragePath(area, (key) => env[key], options);

  await check('sans variable : défauts du dépôt, résolus depuis le processus courant', () => {
    assert.equal(resolve({}, 'uploads'), path.resolve(cwd, '..', 'public', 'uploads'));
    assert.equal(resolve({}, 'canvas'), path.resolve(cwd, '..', 'public', 'canvas'));
    assert.equal(resolve({}, 'json'), path.resolve(cwd, 'storage', 'json'));
    assert.equal(resolve({}, 'cache'), path.resolve(cwd, 'storage', 'cache', 'keyv.json'));
    assert.equal(resolve({}, 'catalogData'), undefined);
  });

  await check('SARICMS_STORAGE_ROOT place chaque zone au même emplacement que le frontend', () => {
    const env = { SARICMS_STORAGE_ROOT: '/srv/saricms/shared' };
    assert.equal(resolve(env, 'uploads'), at('/srv/saricms/shared/public/uploads'));
    assert.equal(resolve(env, 'canvas'), at('/srv/saricms/shared/public/canvas'));
    assert.equal(resolve(env, 'json'), at('/srv/saricms/shared/backend/storage/json'));
    assert.equal(resolve(env, 'cache'), at('/srv/saricms/shared/backend/storage/cache/keyv.json'));
    assert.equal(resolve(env, 'catalogData'), at('/srv/saricms/shared/data'));
  });

  await check('les variables historiques gardent la priorité sur la racine', () => {
    const env = {
      SARICMS_STORAGE_ROOT: '/srv/saricms/shared',
      GED_UPLOAD_DIR: '/custom/uploads',
      GED_CANVAS_DIR: '/custom/canvas',
      JSON_STORE_PATH: '/custom/json',
      CACHE_L2_PATH: '/custom/cache/keyv.json',
      CATALOG_JSON_PATH: '/custom/data',
    };
    assert.equal(resolve(env, 'uploads'), at('/custom/uploads'));
    assert.equal(resolve(env, 'canvas'), at('/custom/canvas'));
    assert.equal(resolve(env, 'json'), at('/custom/json'));
    assert.equal(resolve(env, 'cache'), at('/custom/cache/keyv.json'));
    assert.equal(resolve(env, 'catalogData'), at('/custom/data'));
    // Le repli GED du frontend coïncide avec celui du backend par la racine.
    process.env.SARICMS_STORAGE_ROOT = '/srv/saricms/shared';
    assert.equal(storage.storageDir('uploads'), resolve({ SARICMS_STORAGE_ROOT: '/srv/saricms/shared' }, 'uploads'));
  });

  await check('les variables par zone du frontend s’appliquent aussi au backend', () => {
    const env = {
      SARICMS_STORAGE_ROOT: '/srv/saricms/shared',
      SARICMS_UPLOADS_DIR: '/mnt/uploads',
      SARICMS_CANVAS_DIR: '/mnt/canvas',
      SARICMS_DATA_DIR: '/mnt/data',
    };
    assert.equal(resolve(env, 'uploads'), at('/mnt/uploads'));
    assert.equal(resolve(env, 'canvas'), at('/mnt/canvas'));
    assert.equal(resolve(env, 'catalogData'), at('/mnt/data'));
    // La variable historique garde le dernier mot si les deux sont posées.
    assert.equal(resolve({ ...env, GED_UPLOAD_DIR: '/ged' }, 'uploads'), at('/ged'));
  });

  await check('une chaîne vide ou espacée ne masque pas le repli', () => {
    assert.equal(
      resolve({ GED_UPLOAD_DIR: '   ', SARICMS_STORAGE_ROOT: '/srv/saricms/shared' }, 'uploads'),
      at('/srv/saricms/shared/public/uploads'),
    );
  });

  console.log('\n— route /api/storage (fichiers écrits à l’exécution) —');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sari-storage-'));
  fs.mkdirSync(path.join(tmpRoot, 'public', 'uploads', 'ged'), { recursive: true });
  fs.mkdirSync(path.join(tmpRoot, 'public', 'canvas', 'templates'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, 'public', 'uploads', 'ged', 'IMG_1_visuel.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
  fs.writeFileSync(path.join(tmpRoot, 'public', 'uploads', 'ged', 'piege.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  fs.writeFileSync(path.join(tmpRoot, 'public', 'canvas', 'templates', 'index.json'), '{"version":1,"templates":[]}');
  fs.writeFileSync(path.join(tmpRoot, 'secret.txt'), 'hors zone publique');

  const storageMjs = require(path.join(ROOT, 'lib/storage-paths.mjs'));
  const prefixMjs = require(path.join(ROOT, 'lib/ged/prefix.mjs'));
  const route = loadTs('app/api/storage/[area]/[...segments]/route.ts', {
    '@/lib/storage-paths.mjs': storageMjs,
    '@/lib/ged/prefix.mjs': prefixMjs,
    'next/server': {},
  });
  const fakeRequest = { headers: { get: () => null } };
  const params = (area, segments) => ({ params: Promise.resolve({ area, segments }) });

  await check('un fichier écrit après démarrage est servi depuis la zone résolue, avec sa CSP', async () => {
    process.env.SARICMS_STORAGE_ROOT = tmpRoot;
    const response = await route.GET(fakeRequest, params('uploads', ['ged', 'IMG_1_visuel.png']));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.match(response.headers.get('content-security-policy') || '', /default-src 'none'/);
    assert.equal((await response.arrayBuffer()).byteLength, 7);
  });

  await check('un SVG servi reste inerte (CSP document) et un gabarit JSON est lisible', async () => {
    process.env.SARICMS_STORAGE_ROOT = tmpRoot;
    const svg = await route.GET(fakeRequest, params('uploads', ['ged', 'piege.svg']));
    assert.equal(svg.status, 200);
    assert.equal(svg.headers.get('content-type'), 'image/svg+xml');
    assert.match(svg.headers.get('content-security-policy') || '', /default-src 'none'/);
    const tpl = await route.GET(fakeRequest, params('canvas', ['templates', 'index.json']));
    assert.equal(tpl.status, 200);
    assert.match(tpl.headers.get('content-type') || '', /^application\/json/);
  });

  await check('HEAD répond sans corps, 304 sur ETag identique', async () => {
    process.env.SARICMS_STORAGE_ROOT = tmpRoot;
    const head = await route.HEAD(fakeRequest, params('uploads', ['ged', 'IMG_1_visuel.png']));
    assert.equal(head.status, 200);
    assert.equal(head.body, null);
    const etag = head.headers.get('etag');
    assert.ok(etag);
    const cached = await route.GET({ headers: { get: (name) => (name === 'if-none-match' ? etag : null) } }, params('uploads', ['ged', 'IMG_1_visuel.png']));
    assert.equal(cached.status, 304);
  });

  await check('fichier absent : 404 ; zone inconnue : 404', async () => {
    process.env.SARICMS_STORAGE_ROOT = tmpRoot;
    assert.equal((await route.GET(fakeRequest, params('uploads', ['ged', 'absent.png']))).status, 404);
    assert.equal((await route.GET(fakeRequest, params('data', ['seo.json']))).status, 404);
  });

  await check('toute évasion de chemin est refusée (.., segment caché, séparateur, chemin vers la racine)', async () => {
    process.env.SARICMS_STORAGE_ROOT = tmpRoot;
    for (const segments of [
      ['..', 'secret.txt'],
      ['ged', '..', '..', 'secret.txt'],
      ['.env'],
      ['ged', '.sari.json'],
      ['ged%2F..%2Fsecret.txt'],
    ]) {
      const response = await route.GET(fakeRequest, params('uploads', segments));
      assert.notEqual(response.status, 200, JSON.stringify(segments));
    }
    // Une zone résolue hors de `public/` (ex. `SARICMS_UPLOADS_DIR` seul) ne donne
    // pas accès au dossier parent.
    process.env.SARICMS_UPLOADS_DIR = path.join(tmpRoot, 'public', 'uploads');
    assert.equal((await route.GET(fakeRequest, params('uploads', ['..', '..', 'secret.txt']))).status, 400);
  });

  await check('les routes qui écrivent dans une zone résolue restent confinées (upload, traductions)', () => {
    // Grep de contrat : la racine des uploads vient du magasin GED résolu, la
    // suppression/renommage passe par le résolveur confiné, et l'arbre de
    // traduction a sa liste blanche de langues.
    const upload = fs.readFileSync(path.join(ROOT, 'app/api/admin/upload/route.ts'), 'utf8');
    assert.match(upload, /const UPLOAD_DIR = gedStore\.uploadRoot;/);
    assert.match(upload, /function resolveUploadedFile\(/);
    assert.match(upload, /const filePath = resolveUploadedFile\(file\);/);
    assert.match(upload, /const oldPath = resolveUploadedFile\(oldFile\);/);
    assert.match(upload, /const newPath = resolveUploadedFile\(newFile\);/);
    const tree = fs.readFileSync(path.join(ROOT, 'app/api/admin/translations/tree/route.ts'), 'utf8');
    assert.match(tree, /ALLOWED_LOCALES\.includes\(locale\)/);
    assert.match(tree, /storageDir\('translate'\)/);
    const store = fs.readFileSync(path.join(ROOT, 'lib/ged/store.mjs'), 'utf8');
    assert.match(store, /options\.uploadRoot \|\| storageDir\('uploads'\)/);
    assert.match(store, /options\.templateRoot \|\| storageDir\('canvas'\)/);
    // Toutes les zones mutables du frontend passent par le résolveur.
    for (const file of [
      'lib/newsletter-store.ts', 'lib/seo.ts', 'lib/verification.ts', 'lib/placeholder-settings.ts',
      'lib/event-registrations.ts', 'lib/mail-center-store.ts', 'lib/home/store.ts', 'lib/home/legacy.ts',
      'lib/translate-store.ts', 'lib/analytics-engine.ts', 'lib/audit-log.ts', 'i18n/request.ts',
      'lib/canvasRenderer.js', 'app/api/social-card/route.js',
      'app/api/admin/translations/route.ts', 'app/api/admin/taxonomies/translations/route.ts',
    ]) {
      const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
      assert.match(source, /storage(?:Dir|File)\b/, `${file} doit résoudre ses chemins via storage-paths`);
    }
    // Et aucun ne revient à un chemin figé sous `process.cwd()`.
    const fixed = [
      /path\.join\(process\.cwd\(\), 'data'/,
      /path\.join\(process\.cwd\(\), 'messages'/,
      /path\.join\(process\.cwd\(\), 'translate'/,
      /path\.join\(process\.cwd\(\), 'logs'/,
      /path\.join\(process\.cwd\(\), 'public'/,
    ];
    const offenders = [];
    for (const dir of ['app', 'lib', 'i18n']) {
      const walk = (current) => {
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
          const full = path.join(current, entry.name);
          if (entry.isDirectory()) { walk(full); continue; }
          if (!/\.(?:ts|tsx|js|mjs)$/.test(entry.name)) continue;
          // Les polices du rendu social sont un contenu livré avec la release
          // (`public/fonts`, surchargeable par `SARICMS_FONTS_DIR`) : leur repli
          // sous `process.cwd()` est assumé, ce n'est pas une donnée mutable.
          const source = fs
            .readFileSync(full, 'utf8')
            .split('\n')
            .filter((line) => !line.includes('SARICMS_FONTS_DIR'))
            .join('\n');
          if (fixed.some((pattern) => pattern.test(source))) offenders.push(path.relative(ROOT, full));
        }
      };
      walk(path.join(ROOT, dir));
    }
    assert.deepEqual(offenders, [], `chemins fixes restants : ${offenders.join(', ')}`);
  });

  await check('un lien symbolique qui sort de la zone est refusé', async () => {
    process.env.SARICMS_STORAGE_ROOT = tmpRoot;
    const link = path.join(tmpRoot, 'public', 'uploads', 'ged', 'fuite.txt');
    try {
      fs.symlinkSync(path.join(tmpRoot, 'secret.txt'), link);
    } catch {
      return; // système sans liens symboliques : rien à vérifier
    }
    const response = await route.GET(fakeRequest, params('uploads', ['ged', 'fuite.txt']));
    assert.equal(response.status, 400);
  });

  fs.rmSync(tmpRoot, { recursive: true, force: true });

  console.log(`\n${passed} vérification(s) réussie(s)${failed ? `, ${failed} échec(s)` : ''}.`);
  if (failed) process.exitCode = 1;
} finally {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
