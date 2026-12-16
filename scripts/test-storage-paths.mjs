import assert from 'node:assert/strict';
import path from 'node:path';
import { storageDir, storageFile } from '../lib/storage-paths.ts';

const original = Object.fromEntries([
  'SARICMS_STORAGE_ROOT',
  'SARICMS_DATA_DIR',
  'SARICMS_MESSAGES_DIR',
  'SARICMS_TRANSLATE_DIR',
  'SARICMS_LOGS_DIR',
].map((key) => [key, process.env[key]]));

try {
  for (const key of Object.keys(original)) delete process.env[key];
  const cwd = process.cwd();
  assert.equal(storageDir('data'), path.join(cwd, 'data'));
  assert.equal(storageFile('messages', 'fr.json'), path.join(cwd, 'messages', 'fr.json'));

  process.env.SARICMS_STORAGE_ROOT = '/tmp/saricms-runtime';
  assert.equal(storageDir('translate'), '/tmp/saricms-runtime/translate');
  assert.equal(storageDir('logs'), '/tmp/saricms-runtime/logs');
  process.env.SARICMS_DATA_DIR = '/mnt/cms/data-custom';
  assert.equal(storageDir('data'), '/mnt/cms/data-custom');
  assert.equal(storageFile('data', 'seo.json'), '/mnt/cms/data-custom/seo.json');
  process.env.SARICMS_MESSAGES_DIR = 'relative-messages';
  assert.equal(storageDir('messages'), path.resolve('relative-messages'));

  console.log('storage path tests passed');
} finally {
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
