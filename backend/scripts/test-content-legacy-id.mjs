import assert from 'node:assert/strict';
import { normalizeModuleLegacyId, remapModuleLegacyId } from './content-legacy-id.mjs';

assert.equal(remapModuleLegacyId('news_articles', 'news-46', 46, 3), 'news-3');
assert.equal(remapModuleLegacyId('events', 'event-12', 12, 5), 'event-5');
assert.equal(remapModuleLegacyId('services', 'serv-9', 9, 2), 'serv-2');
assert.equal(remapModuleLegacyId('news_articles', 'news-45', 46, 3), 'news-45', 'unrelated numeric suffixes stay unchanged');
assert.equal(remapModuleLegacyId('news_articles', 'news-opaque', 46, 3), 'news-opaque', 'opaque keys stay unchanged');
assert.equal(remapModuleLegacyId('news_articles', 'external-46', 46, 3), 'external-46', 'unknown module prefixes stay unchanged');
assert.equal(normalizeModuleLegacyId('news_articles', 'news-45', 46), 'news-46');
assert.equal(normalizeModuleLegacyId('news_articles', 'news-46', 46), 'news-46');
assert.equal(normalizeModuleLegacyId('news_articles', 'external-45', 46), 'external-45');

console.log('✓ module legacyId remapping and normalization');
