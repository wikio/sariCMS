import assert from 'node:assert/strict';
import {
  BULK_IMPORT_SCHEMAS,
  makeImportTemplate,
  parseCsv,
  parseImportFile,
  validateImportRecords,
} from '../lib/bulk-content-import.ts';

for (const schema of BULK_IMPORT_SCHEMAS) {
  for (const format of ['csv', 'json']) {
    const input = makeImportTemplate(schema, format);
    const rows = parseImportFile(input, `template.${format}`);
    const checked = validateImportRecords(schema.key, rows, 'fr');
    assert.equal(checked.length, 1, `${schema.key}/${format} template has one row`);
    assert.deepEqual(checked[0].errors, [], `${schema.key}/${format} template validates`);
  }
}

const csvRows = parseCsv('title;tags;fullContent\r\n"Article; médical";"santé|innovation";"Première ligne\nDeuxième ligne"');
const article = validateImportRecords('news', csvRows, 'fr')[0];
assert.deepEqual(article.errors, []);
assert.deepEqual(article.payload.tags, ['santé', 'innovation']);
assert.equal(article.payload.fullContent, 'Première ligne\nDeuxième ligne');

const invalidPage = validateImportRecords('pages', [{ slug: 'page', kind: 'other', title: 'X' }], 'fr')[0];
assert.ok(invalidPage.errors.some((error) => error.includes('kind')));
assert.ok(invalidPage.errors.some((error) => error.includes('title')));

const eventWithBadAgenda = validateImportRecords('events', [{ title: 'Salon médical', agenda: '[{"time":"09:00"}]' }], 'fr')[0];
assert.ok(eventWithBadAgenda.errors.some((error) => error.includes('title')));

assert.throws(() => parseImportFile('{invalid json', 'input.json'), /JSON invalide/);
assert.throws(() => parseCsv('title;status\nArticle;draft;unexpected'), /plus de cellules/);
console.log(`✓ Import templates, CSV parsing, coercion and module validation (${BULK_IMPORT_SCHEMAS.length} modules).`);
