import assert from 'node:assert/strict';
import {
  BULK_IMPORT_SCHEMAS,
  applyImportColumnMap,
  createDefaultColumnMap,
  findImportMatch,
  getImportSchema,
  makeImportTemplate,
  normalizeImportDate,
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

const translatedModules = ['news', 'events', 'careers', 'authors', 'testimonials', 'services', 'solutions', 'partners'];
for (const moduleKey of translatedModules) {
  const keys = getImportSchema(moduleKey).fields.map((field) => field.key);
  assert.ok(keys.includes('parentId'), `${moduleKey} exposes its table parentId column`);
  assert.ok(keys.includes('isDefault'), `${moduleKey} exposes its table isDefault column`);
}
assert.ok(!getImportSchema('pages').fields.some((field) => ['parentId', 'isDefault'].includes(field.key)), 'pages do not advertise translation columns absent from their table');
for (const schema of BULK_IMPORT_SCHEMAS) {
  assert.ok(schema.matchFields.length > 0, `${schema.key} has default comparison fields`);
  assert.ok(schema.matchFields.every((key) => schema.fields.some((field) => field.key === key)), `${schema.key} comparison fields belong to its schema`);
}
const existingNews = [{ id: 7, slug: 'article-existant', title: 'Article existant', locale: 'fr' }];
assert.equal(findImportMatch({ slug: 'ARTICLE-EXISTANT', locale: 'FR' }, existingNews, ['slug', 'locale']).match.id, 7, 'comparison ignores letter case');
assert.equal(findImportMatch({ title: 'Article Existant', locale: 'fr' }, existingNews, ['slug', 'locale']).match.id, 7, 'a missing slug is derived from its title for comparison');
assert.deepEqual(findImportMatch({ locale: 'fr' }, existingNews, ['slug', 'locale']).missingFields, ['slug'], 'missing comparison values are surfaced instead of creating a duplicate');
assert.equal(findImportMatch({ slug: 'article-existant', locale: 'fr' }, [...existingNews, { id: 8, slug: 'article-existant', locale: 'fr' }], ['slug', 'locale']).ambiguous, true, 'ambiguous matches are not chosen arbitrarily');

assert.equal(normalizeImportDate('2026-11-11'), '2026-11-11T00:00:00.000Z');
assert.equal(normalizeImportDate('11/11/2026', 'fr'), '2026-11-11T00:00:00.000Z');
assert.equal(normalizeImportDate('11/12/2026', 'fr'), '2026-12-11T00:00:00.000Z');
assert.equal(normalizeImportDate('11/12/2026', 'en'), '2026-11-12T00:00:00.000Z');
assert.equal(normalizeImportDate('47:59,2'), null, 'time-only values are not mistaken for dates');
assert.equal(normalizeImportDate(1), '1899-12-31T00:00:00.000Z', 'Excel date serials are converted');
const csvDateRows = parseCsv('title;slug;date;publicationDate\r\nArticle avec date;article-avec-date;47:59,2;2026-11-11');
const malformedNewsDate = validateImportRecords('news', csvDateRows, 'fr')[0];
assert.deepEqual(malformedNewsDate.errors, []);
assert.equal(malformedNewsDate.payload.date, '2026-11-11T00:00:00.000Z', 'an invalid article date falls back to its valid publication date');
assert.deepEqual(malformedNewsDate.warnings, ['date']);
const invalidNewsDateFallback = validateImportRecords('news', [{ title: 'Article sans date valide', slug: 'article-sans-date-valide', date: '47:59,2', publicationDate: 'also invalid' }], 'fr')[0];
assert.deepEqual(invalidNewsDateFallback.errors, []);
assert.ok(Number.isNaN(Date.parse(invalidNewsDateFallback.payload.date)) === false, 'invalid optional dates receive a safe current-date fallback');
const localizedEventDate = validateImportRecords('events', [{ title: 'Événement daté', date: '20/09/2026' }], 'fr')[0];
assert.deepEqual(localizedEventDate.errors, []);
assert.equal(localizedEventDate.payload.date, '2026-09-20T00:00:00.000Z');
const eventImportFields = getImportSchema('events').fields.map((field) => field.key);
assert.ok(eventImportFields.includes('isSariEvent') && eventImportFields.includes('registrationUrl'), 'event bulk import exposes organizer and registration URL columns');
const eventWithRegistration = validateImportRecords('events', [{
  title: 'Salon médical international',
  slug: 'salon-medical-international',
  startDate: '2026-09-20',
  isSariEvent: 'false',
  registrationUrl: 'https://example.com/register',
}], 'fr')[0];
assert.deepEqual(eventWithRegistration.errors, []);
assert.equal(eventWithRegistration.payload.isSariEvent, false);
assert.equal(eventWithRegistration.payload.registrationUrl, 'https://example.com/register');

const schemaForMapping = getImportSchema('news');
const mapping = createDefaultColumnMap(['Titre', 'ID parent', 'Par défaut', 'colonne inutilisée'], schemaForMapping.fields);
assert.deepEqual(mapping, { Titre: 'title', 'ID parent': 'parentId', 'Par défaut': 'isDefault', 'colonne inutilisée': '' });
const mappedRows = applyImportColumnMap([{ Titre: 'Article associé', 'ID parent': '42', 'Par défaut': 'false', 'colonne inutilisée': 'à ignorer' }], mapping, ['title', 'parentId', 'isDefault']);
const mappedArticle = validateImportRecords('news', mappedRows, 'fr')[0];
assert.deepEqual(mappedArticle.errors, []);
assert.equal(mappedArticle.payload.parentId, 42);
assert.equal(mappedArticle.payload.isDefault, false);
assert.ok(!Object.hasOwn(mappedArticle.payload, 'colonne inutilisée'));
const selectedTemplate = parseImportFile(makeImportTemplate(schemaForMapping, 'csv', ['title', 'parentId', 'isDefault']), 'selected.csv');
assert.deepEqual(Object.keys(selectedTemplate[0]), ['title', 'parentId', 'isDefault'], 'templates follow the chosen field columns');

const csvRows = parseCsv('title;tags;fullContent\r\n"Article; médical";"santé|innovation";"Première ligne\nDeuxième ligne"');
const article = validateImportRecords('news', csvRows, 'fr')[0];
assert.deepEqual(article.errors, []);
assert.deepEqual(article.payload.tags, ['santé', 'innovation']);
assert.equal(article.payload.fullContent, 'Première ligne\nDeuxième ligne');

const invalidPage = validateImportRecords('pages', [{ slug: 'page', kind: 'other', title: 'X' }], 'fr')[0];
assert.ok(invalidPage.errors.some((error) => error.includes('kind')));
assert.ok(invalidPage.errors.some((error) => error.includes('title')));

const csvEventAgenda = parseCsv('title;agenda\r\n"Salon médical";"[""10h00: Inauguration"",""14h00: Démo""]"');
const eventWithStringAgenda = validateImportRecords('events', csvEventAgenda, 'fr')[0];
assert.deepEqual(eventWithStringAgenda.errors, [], 'event agenda accepts a JSON array of schedule strings from CSV');
assert.deepEqual(eventWithStringAgenda.payload.agenda, ['10h00: Inauguration', '14h00: Démo']);
const csvEventAgendaMap = parseCsv('title;agenda\r\n"Salon médical";"[""10h00"": ""Inauguration"",""14h00"": ""Démo""]"');
const eventWithAgendaMap = validateImportRecords('events', csvEventAgendaMap, 'fr')[0];
assert.deepEqual(eventWithAgendaMap.errors, [], 'event agenda accepts the requested time-to-description CSV shorthand');
assert.deepEqual(eventWithAgendaMap.payload.agenda, ['10h00: Inauguration', '14h00: Démo']);
const eventWithBadAgenda = validateImportRecords('events', [{ title: 'Salon médical', agenda: '[{"time":"09:00"}]' }], 'fr')[0];
assert.ok(eventWithBadAgenda.errors.some((error) => error.includes('title')));

assert.throws(() => parseImportFile('{invalid json', 'input.json'), /JSON invalide/);
assert.throws(() => parseCsv('title;status\nArticle;draft;unexpected'), /plus de cellules/);
console.log(`✓ Import templates, CSV parsing, coercion and module validation (${BULK_IMPORT_SCHEMAS.length} modules).`);
