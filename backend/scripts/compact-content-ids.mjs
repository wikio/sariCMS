#!/usr/bin/env node
/**
 * Renumérote les clés primaires des modules de contenu de façon dense, en ordre
 * croissant, et réécrit les dépendances connues.
 *
 * PRUDENCE : les IDs sont utilisés dans les URL, des intégrations externes et
 * le localStorage des navigateurs. Le script ne peut pas réécrire ces copies.
 * Le mode par défaut est en lecture seule. Avant --apply, arrêter les écritures,
 * faire une sauvegarde complète de la base et vérifier le fichier de mapping.
 *
 *   cd backend
 *   npm run db:repair-translation-parent-ids                 # aperçu des liens à réparer
 *   npm run db:repair-translation-parent-ids -- --apply      # appliquer les parentId validés
 *   npm run db:compact-content-ids                            # audit + mapping proposé
 *   npm run db:compact-content-ids -- --tables=news_articles,events --apply --confirm-renumber --acknowledge-external-ids
 *   --tables accepte les noms de tables de TARGETS; sans option, toutes les tables sont traitées.
 *
 * Tables compactées : careers, authors, events, hero_slides, news_articles,
 * pages, partners, products, services, solutions et testimonials.
 * Dépendances gérées : clés étrangères (dont news_articles.authorId et
 * job_applications.careerId), parentId, legacyId explicites de forme module-ID,
 * audit_logs.resourceId, les sélections
 * JSON de home_sections, menus.items, solutions.productIds, orders.items,
 * quotes.items et les inscriptions d'événements JSON.
 * Un manifeste ancien→nouveau est écrit dans backend/storage/.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { looksLikeMysql, readDatabaseUrl, databaseName } from './db-url.mjs';
import { normalizeModuleLegacyId } from './content-legacy-id.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const APPLY = process.argv.includes('--apply');
const CONFIRMED = process.argv.includes('--confirm-renumber');
const ACK_EXTERNAL = process.argv.includes('--acknowledge-external-ids');
const ALL_TARGETS = [
  'careers',
  'authors',
  'events',
  'hero_slides',
  'news_articles',
  'pages',
  'partners',
  'products',
  'services',
  'solutions',
  'testimonials',
];
const requestedTablesArg = process.argv.find((arg) => arg.startsWith('--tables='));
const requestedTables = requestedTablesArg
  ? requestedTablesArg.slice('--tables='.length).split(',').map((table) => table.trim()).filter(Boolean)
  : ALL_TARGETS;
const unknownTables = requestedTables.filter((table) => !ALL_TARGETS.includes(table));
if (!requestedTables.length || unknownTables.length) {
  throw new Error(`Liste --tables invalide${unknownTables.length ? `: ${unknownTables.join(', ')}` : ''}.`);
}
const TARGETS = [...new Set(requestedTables)];
const KNOWN_ID_REFERENCES = [
  { table: 'news_articles', column: 'authorId', parent: 'authors' },
  { table: 'job_applications', column: 'careerId', parent: 'careers' },
];
const AUDIT_RESOURCE_BY_TABLE = {
  careers: 'careers',
  authors: 'authors',
  events: 'events',
  hero_slides: 'hero',
  news_articles: 'news',
  pages: 'pages',
  partners: 'partners',
  products: 'products',
  services: 'services',
  solutions: 'solutions',
  testimonials: 'testimonials',
};
const JSON_REFS = [
  { table: 'solutions', column: 'productIds', kind: 'id-array' },
  { table: 'orders', column: 'items', kind: 'item-array' },
  { table: 'quotes', column: 'items', kind: 'item-array' },
  { table: 'menus', column: 'items', kind: 'menu-auto' },
  { table: 'home_sections', column: 'selection', kind: 'home-selection' },
];
const IDENT = /^[A-Za-z0-9_]+$/;

function ident(value) {
  if (!IDENT.test(String(value))) throw new Error(`Identifiant SQL inattendu: ${value}`);
  return `\`${value}\``;
}

function numeric(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

function isTruthy(value) {
  return value === true || value === 1 || value === '1';
}

function parseJson(value) {
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return null; }
  }
  return value;
}

function stringifyJson(value) {
  return JSON.stringify(value);
}

function mapJson(value, idMapOrMaps, kind) {
  const parsed = parseJson(value);
  if (kind === 'home-selection') {
    if (!parsed || typeof parsed !== 'object') return { value, changed: false };
    const tableBySection = {
      hero: 'hero_slides', products: 'products', testimonials: 'testimonials',
      events: 'events', news: 'news_articles', partners: 'partners',
      'partners-marquee': 'partners',
    };
    const sourceTable = tableBySection[String(idMapOrMaps.key || '')];
    const sourceMap = sourceTable ? idMapOrMaps.maps.get(sourceTable) : null;
    if (!sourceMap || !Array.isArray(parsed.ids)) return { value, changed: false };
    let changed = false;
    const next = { ...parsed, ids: parsed.ids.map((value) => {
      const old = numeric(value);
      if (old !== null && sourceMap.has(old)) {
        changed = true;
        return typeof value === 'string' ? String(sourceMap.get(old)) : sourceMap.get(old);
      }
      return value;
    }) };
    return changed ? { value: stringifyJson(next), changed: true } : { value, changed: false };
  }
  if (kind === 'menu-auto') {
    if (!parsed || typeof parsed !== 'object') return { value, changed: false };
    const next = JSON.parse(JSON.stringify(parsed));
    const tableBySource = {
      news: 'news_articles', events: 'events', products: 'products',
      services: 'services', solutions: 'solutions', careers: 'careers', jobs: 'careers',
      pages: 'pages', hero: 'hero_slides', partners: 'partners',
      testimonials: 'testimonials', authors: 'authors',
    };
    let changed = false;
    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(visit);
        return;
      }
      const rule = node.auto;
      const sourceTable = rule && tableBySource[String(rule.source || '')];
      const sourceMap = sourceTable ? idMapOrMaps.get(sourceTable) : null;
      if (sourceMap && Array.isArray(rule.ids)) {
        rule.ids = rule.ids.map((value) => {
          const old = numeric(value);
          if (old !== null && sourceMap.has(old)) {
            changed = true;
            return typeof value === 'string' ? String(sourceMap.get(old)) : sourceMap.get(old);
          }
          return value;
        });
      }
      Object.values(node).forEach(visit);
    };
    visit(next);
    return changed ? { value: stringifyJson(next), changed: true } : { value, changed: false };
  }
  const idMap = idMapOrMaps;
  if (!Array.isArray(parsed)) return { value, changed: false };
  let changed = false;
  const next = parsed.map((item) => {
    if (kind === 'id-array') {
      const old = numeric(item);
      if (old !== null && idMap.has(old)) {
        changed = true;
        return typeof item === 'string' ? String(idMap.get(old)) : idMap.get(old);
      }
      return item;
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const copy = { ...item };
    for (const key of ['id', 'productId']) {
      const old = numeric(copy[key]);
      if (old !== null && idMap.has(old)) {
        copy[key] = typeof copy[key] === 'string' ? String(idMap.get(old)) : idMap.get(old);
        changed = true;
      }
    }
    return copy;
  });
  return changed ? { value: stringifyJson(next), changed: true } : { value, changed: false };
}

function buildMap(rows) {
  const out = new Map();
  rows.forEach((row, index) => out.set(Number(row.id), index + 1));
  return out;
}

async function atomicWrite(file, content) {
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, content, { encoding: 'utf8', mode: 0o600 });
  await fs.rename(temp, file);
}

async function main() {
  if (APPLY && (!CONFIRMED || !ACK_EXTERNAL)) {
    throw new Error(
      'Application bloquée. Pour renuméroter, fournir --apply --confirm-renumber ' +
      '--acknowledge-external-ids après sauvegarde et validation du rapport.',
    );
  }
  const url = readDatabaseUrl();
  if (!url) throw new Error('DATABASE_URL introuvable (environnement ou backend/.env).');
  if (!looksLikeMysql(url)) throw new Error('Ce script ne prend en charge que MySQL/MariaDB.');

  let PrismaClient;
  try { ({ PrismaClient } = await import('@prisma/client')); }
  catch { throw new Error('Client Prisma absent; exécuter `npm run prisma:generate` dans backend/.'); }

  const prisma = new PrismaClient({ datasources: { db: { url } } });
  let registrationsPath = process.env.EVENT_REGISTRATIONS_FILE || path.join(ROOT, 'data', 'event-registrations.json');
  let registrationsOriginal = null;
  let registrationsBackup = null;
  let registrationsNext = null;
  let dbCommitted = false;
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const outputDir = path.join(HERE, '../storage');
  const manifestPath = path.join(outputDir, `content-id-map-${stamp}.json`);
  const backupSuffix = stamp.slice(0, 12);

  try {
    const tableRows = await prisma.$queryRawUnsafe(
      `SELECT TABLE_NAME AS tableName, ENGINE AS engine FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'`,
    );
    const existingTables = new Set(tableRows.map((r) => String(r.tableName)));
    const engines = new Map(tableRows.map((r) => [String(r.tableName), String(r.engine || '')]));
    const columns = await prisma.$queryRawUnsafe(
      `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName
         FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()`,
    );
    const columnsByTable = new Map();
    for (const row of columns) {
      const table = String(row.tableName);
      if (!columnsByTable.has(table)) columnsByTable.set(table, new Set());
      columnsByTable.get(table).add(String(row.columnName));
    }

    const targets = TARGETS.filter((table) => existingTables.has(table) && columnsByTable.get(table)?.has('id'));
    if (!targets.length) throw new Error('Aucune table cible trouvée dans cette base.');
    const targetSet = new Set(targets);
    const groups = new Map();
    const idMaps = new Map();
    const manifests = {};
    const parentOrphans = [];
    const parentLinkIssues = [];
    const legacyIdPlans = [];
    const plannedRows = new Map();
    const sequenceInfo = [];

    for (const table of targets) {
      const cols = columnsByTable.get(table);
      const selectFields = ['id', ...['parentId', 'locale', 'slug', 'legacyId', 'isDefault'].filter((f) => cols.has(f))];
      const rows = await prisma.$queryRawUnsafe(
        `SELECT ${selectFields.map(ident).join(', ')} FROM ${ident(table)} ORDER BY ${ident('id')} ASC`,
      );
      if (rows.some((r) => numeric(r.id) === null || Number(r.id) <= 0)) {
        throw new Error(`${table}: ID non positif ou hors plage sécuritaire; arrêt sans écriture.`);
      }
      const map = buildMap(rows);
      groups.set(table, rows);
      idMaps.set(table, map);
      plannedRows.set(table, rows.map((row) => {
        const parentId = row.parentId == null ? null : Number(row.parentId);
        if (parentId !== null && !map.has(parentId)) parentOrphans.push(`${table}#${row.id} parentId=${parentId}`);
        return {
          oldId: Number(row.id),
          newId: map.get(Number(row.id)),
          parentId,
          newParentId: parentId === null ? null : map.get(parentId) ?? parentId,
          locale: row.locale == null ? undefined : String(row.locale),
          slug: row.slug == null ? undefined : String(row.slug),
          legacyId: row.legacyId == null ? undefined : String(row.legacyId),
        };
      }));
      const [seq] = await prisma.$queryRawUnsafe(
        `SELECT AUTO_INCREMENT AS nextId FROM information_schema.TABLES
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, table,
      );
      const maxId = rows.length ? Number(rows[rows.length - 1].id) : 0;
      const missing = Math.max(0, maxId - rows.length);
      sequenceInfo.push({
        table,
        count: rows.length,
        maxId,
        currentAutoIncrement: seq?.nextId == null ? null : Number(seq.nextId),
        existingGaps: missing,
      });
      manifests[table] = plannedRows.get(table);
    }

    for (const table of targets) {
      // Certaines tables ciblées (par ex. pages ou hero_slides) n'ont pas de
      // parentId : elles ne participent pas au modèle de traduction parent/enfant.
      if (!columnsByTable.get(table)?.has('parentId')) continue;
      const rows = groups.get(table);
      const grouped = new Map();
      for (const row of rows) {
        const legacyId = String(row.legacyId ?? '').trim();
        const locale = String(row.locale || 'fr').toLowerCase();
        if (legacyId) {
          if (!grouped.has(legacyId)) grouped.set(legacyId, []);
          grouped.get(legacyId).push(row);
        } else if (locale !== 'fr' && row.parentId == null) {
          parentLinkIssues.push(`${table}#${row.id}: traduction ${locale} sans legacyId ni parentId`);
        }
      }
      for (const [legacyId, group] of grouped) {
        const marked = group.filter((row) => isTruthy(row.isDefault));
        const french = group.filter((row) => String(row.locale || 'fr').toLowerCase() === 'fr');
        const roots = marked.length ? marked : french;
        if (roots.length !== 1) {
          if (group.some((row) => String(row.locale || 'fr').toLowerCase() !== 'fr')) {
            parentLinkIssues.push(`${table} legacyId=${legacyId}: fiche par défaut absente ou ambiguë`);
          }
          continue;
        }
        const rootId = Number(roots[0].id);
        const nextRootId = idMaps.get(table)?.get(rootId);
        const correctedLegacyId = normalizeModuleLegacyId(table, legacyId, nextRootId);
        if (correctedLegacyId !== legacyId) {
          for (const row of group) {
            legacyIdPlans.push({ table, oldId: Number(row.id), newId: idMaps.get(table).get(Number(row.id)), oldLegacyId: legacyId, legacyId: correctedLegacyId });
          }
        }
        for (const row of group) {
          const expected = Number(row.id) === rootId ? null : rootId;
          const actual = row.parentId == null ? null : Number(row.parentId);
          if (actual !== expected) {
            parentLinkIssues.push(`${table}#${row.id}: parentId=${actual ?? 'NULL'}, attendu ${expected ?? 'NULL'} (legacyId=${legacyId})`);
          }
        }
      }
    }

    const fkRows = await prisma.$queryRawUnsafe(
      `SELECT k.TABLE_NAME AS tableName, k.COLUMN_NAME AS columnName,
              k.REFERENCED_TABLE_NAME AS referencedTable, k.REFERENCED_COLUMN_NAME AS referencedColumn,
              k.CONSTRAINT_NAME AS constraintName, r.UPDATE_RULE AS updateRule
         FROM information_schema.KEY_COLUMN_USAGE k
         JOIN information_schema.REFERENTIAL_CONSTRAINTS r
           ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
          AND r.TABLE_NAME = k.TABLE_NAME
        WHERE k.TABLE_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL
          AND k.REFERENCED_COLUMN_NAME = 'id'`,
    );
    const foreignRefs = fkRows.filter((r) => targetSet.has(String(r.referencedTable)));
    const nonCascading = foreignRefs.filter((r) => String(r.updateRule).toUpperCase() !== 'CASCADE');
    if (APPLY && nonCascading.length) {
      throw new Error(
        `Renumérotation annulée: ces clés étrangères ne cascade pas les changements d'ID: ${
          nonCascading.map((r) => `${r.tableName}.${r.columnName} (${r.updateRule})`).join(', ')
        }`,
      );
    }
    const knownReferencePlans = [];
    for (const ref of KNOWN_ID_REFERENCES) {
      if (!existingTables.has(ref.table) || !columnsByTable.get(ref.table)?.has(ref.column)) continue;
      if (!targetSet.has(ref.parent)) continue;
      // Les références FK sont déjà suivies par ON UPDATE CASCADE, après
      // vérification de cette règle ci-dessus. N'introduisons pas de valeur
      // temporaire qui violerait leur contrainte pendant la transaction.
      if (foreignRefs.some((fk) => String(fk.tableName) === ref.table
        && String(fk.columnName) === ref.column
        && String(fk.referencedTable) === ref.parent)) continue;
      const rows = await prisma.$queryRawUnsafe(
        `SELECT ${ident('id')}, ${ident(ref.column)} FROM ${ident(ref.table)} WHERE ${ident(ref.column)} IS NOT NULL`,
      );
      const parentMap = idMaps.get(ref.parent);
      for (const row of rows) {
        const oldId = numeric(row[ref.column]);
        if (oldId !== null && parentMap?.has(oldId)) {
          const parentRows = groups.get(ref.parent);
          const index = parentRows.findIndex((content) => Number(content.id) === oldId);
          knownReferencePlans.push({
            ...ref, rowId: Number(row.id), oldId, newId: parentMap.get(oldId), tempId: -(index + 1),
          });
        }
      }
    }
    const dependencyTables = new Set([
      ...targets,
      ...foreignRefs.map((r) => String(r.tableName)),
      ...knownReferencePlans.map((r) => r.table),
    ]);
    const auditPlans = [];
    if (
      existingTables.has('audit_logs') &&
      columnsByTable.get('audit_logs')?.has('resource') &&
      columnsByTable.get('audit_logs')?.has('resourceId')
    ) {
      dependencyTables.add('audit_logs');
      const resources = targets.map((table) => AUDIT_RESOURCE_BY_TABLE[table]).filter(Boolean);
      if (resources.length) {
        const placeholders = resources.map(() => '?').join(', ');
        const rows = await prisma.$queryRawUnsafe(
          `SELECT id, resource, resourceId FROM ${ident('audit_logs')}
            WHERE resource IN (${placeholders}) AND resourceId IS NOT NULL`,
          ...resources,
        );
        for (const row of rows) {
          const table = Object.keys(AUDIT_RESOURCE_BY_TABLE).find(
            (candidate) => AUDIT_RESOURCE_BY_TABLE[candidate] === String(row.resource),
          );
          const oldId = numeric(row.resourceId);
          const map = table ? idMaps.get(table) : null;
          if (oldId !== null && map?.has(oldId)) {
            auditPlans.push({
              rowId: Number(row.id), table, oldId, newId: map.get(oldId),
              tempId: -(groups.get(table).findIndex((content) => Number(content.id) === oldId) + 1),
            });
          }
        }
      }
    }

    const jsonTables = JSON_REFS.filter((ref) =>
      existingTables.has(ref.table) && columnsByTable.get(ref.table)?.has(ref.column),
    );
    for (const ref of jsonTables) dependencyTables.add(ref.table);
    const nonTransactional = [...dependencyTables].filter((table) => engines.get(table)?.toLowerCase() !== 'innodb');
    if (APPLY && nonTransactional.length) {
      throw new Error(`Renumérotation annulée: tables non-InnoDB (transaction impossible): ${nonTransactional.join(', ')}`);
    }

    const productMap = idMaps.get('products') || new Map();
    const jsonPlans = [];
    for (const ref of jsonTables) {
      const extra = ref.kind === 'home-selection' ? `, ${ident('key')}` : '';
      const rows = await prisma.$queryRawUnsafe(
        `SELECT ${ident('id')}, ${ident(ref.column)}${extra} FROM ${ident(ref.table)} WHERE ${ident(ref.column)} IS NOT NULL`,
      );
      for (const row of rows) {
        let source = productMap;
        if (ref.kind === 'menu-auto') source = idMaps;
        if (ref.kind === 'home-selection') source = { maps: idMaps, key: String(row.key || '') };
        const result = mapJson(row[ref.column], source, ref.kind);
        if (result.changed) jsonPlans.push({ ...ref, rowId: Number(row.id), next: result.value });
      }
    }

    const eventMap = idMaps.get('events') || new Map();
    try {
      registrationsOriginal = await fs.readFile(registrationsPath, 'utf8');
      const store = JSON.parse(registrationsOriginal);
      if (!Array.isArray(store?.rows)) throw new Error('structure rows absente');
      const rows = store.rows.map((row) => {
        const old = numeric(row?.eventId);
        if (old === null || !eventMap.has(old)) return row;
        return { ...row, eventId: String(eventMap.get(old)) };
      });
      registrationsNext = JSON.stringify({ ...store, rows }, null, 2);
      registrationsBackup = `${registrationsPath}.backup-${stamp}`;
    } catch (error) {
      if (error?.code !== 'ENOENT') throw new Error(`Inscriptions événements illisibles (${registrationsPath}): ${error.message}`);
      registrationsOriginal = null;
    }

    const manifest = {
      createdAt: new Date().toISOString(),
      database: databaseName(url),
      mode: APPLY ? 'apply' : 'dry-run',
      tables: sequenceInfo,
      idMaps: manifests,
      brokenParentIds: parentOrphans,
      translationParentIssues: parentLinkIssues,
      legacyIdsToUpdate: legacyIdPlans,
      sqlForeignKeys: foreignRefs.map((r) => ({
        table: String(r.tableName), column: String(r.columnName), references: String(r.referencedTable),
      })),
      jsonRowsToUpdate: jsonPlans.length,
      auditLogRowsToUpdate: auditPlans.length,
      eventRegistrationsFile: registrationsOriginal === null ? null : registrationsPath,
      warnings: [
        'Les URL déjà partagées, signets, applications externes et localStorage des navigateurs ne peuvent pas être réécrits par ce script.',
        'Le manifeste ancien→nouveau doit être conservé pour mettre en place des redirections et corriger les références hors base.',
      ],
    };

    console.log(`Base: ${databaseName(url)} (${APPLY ? 'APPLICATION' : 'APERÇU — aucune écriture'})`);
    for (const s of sequenceInfo) {
      console.log(`  ${s.table}: ${s.count} lignes, MAX(id)=${s.maxId}, AUTO_INCREMENT=${s.currentAutoIncrement ?? 'n/a'}, trous=${s.existingGaps}`);
    }
    console.log(`Dépendances SQL détectées: ${foreignRefs.length}; journaux d'audit à corriger: ${auditPlans.length}; lignes JSON: ${jsonPlans.length}; legacyId module-parentId à mettre à jour: ${legacyIdPlans.length}`);
    console.log(`Inscriptions événement fichier: ${registrationsOriginal === null ? 'aucun fichier trouvé' : registrationsPath}`);
    if (parentLinkIssues.length) console.warn(`! Liens parentId à réparer avant compaction: ${parentLinkIssues.length}`);

    await fs.mkdir(outputDir, { recursive: true, mode: 0o700 });
    await atomicWrite(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`Mapping ${APPLY ? 'et sauvegarde logique' : 'proposé'}: ${manifestPath}`);
    if (!APPLY) {
      console.log('Aucune ligne modifiée. Vérifier le mapping et les dépendances avant --apply.');
      return;
    }

    // Les références FK et parentId sont contrôlées avant de muter quoi que ce soit.
    if (parentOrphans.length) {
      throw new Error(`parentId orphelins détectés; aucun ID modifié:\n${parentOrphans.slice(0, 30).join('\n')}`);
    }
    if (parentLinkIssues.length) {
      throw new Error(
        `Liens de traduction incomplets. Exécuter d'abord db:repair-translation-parent-ids, puis auditer les groupes sans legacyId:\n${parentLinkIssues.slice(0, 30).join('\n')}`,
      );
    }
    const orphans = [];
    for (const ref of foreignRefs) {
      const child = String(ref.tableName);
      const col = String(ref.columnName);
      const parent = String(ref.referencedTable);
      const [result] = await prisma.$queryRawUnsafe(
        `SELECT COUNT(*) AS n FROM ${ident(child)} c LEFT JOIN ${ident(parent)} p
           ON p.${ident('id')} = c.${ident(col)}
          WHERE c.${ident(col)} IS NOT NULL AND p.${ident('id')} IS NULL`,
      );
      if (Number(result?.n ?? 0) > 0) orphans.push(`${child}.${col}: ${result.n} référence(s) orpheline(s)`);
    }
    if (orphans.length) throw new Error(`Dépendances FK orphelines détectées; aucun ID modifié:\n${orphans.join('\n')}`);

    // Crée des tables de sauvegarde persistantes avant l'opération destructive.
    const backupTables = [];
    for (const table of dependencyTables) {
      const backup = `idbak_${backupSuffix}_${table}`;
      const [exists] = await prisma.$queryRawUnsafe(
        `SELECT COUNT(*) AS n FROM information_schema.TABLES
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, backup,
      );
      if (Number(exists?.n ?? 0)) throw new Error(`Table de sauvegarde déjà existante: ${backup}`);
      await prisma.$executeRawUnsafe(`CREATE TABLE ${ident(backup)} LIKE ${ident(table)}`);
      await prisma.$executeRawUnsafe(`INSERT INTO ${ident(backup)} SELECT * FROM ${ident(table)}`);
      backupTables.push({ source: table, backup });
    }
    manifest.backupTables = backupTables;
    await atomicWrite(manifestPath, JSON.stringify(manifest, null, 2));

    if (registrationsOriginal !== null) {
      await fs.copyFile(registrationsPath, registrationsBackup, 1);
      await fs.chmod(registrationsBackup, 0o600);
    }

    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          `CREATE TEMPORARY TABLE ${ident('content_id_remap')} (
            table_name VARCHAR(64) NOT NULL,
            old_id BIGINT NOT NULL,
            new_id BIGINT NOT NULL,
            temp_id BIGINT NOT NULL,
            PRIMARY KEY (table_name, old_id),
            UNIQUE KEY (table_name, new_id),
            UNIQUE KEY (table_name, temp_id)
          ) ENGINE=InnoDB`,
        );
        const tuples = [];
        for (const table of targets) {
          const rows = groups.get(table);
          rows.forEach((row, index) => tuples.push([table, Number(row.id), index + 1, -(index + 1)]));
        }
        for (let i = 0; i < tuples.length; i += 100) {
          const batch = tuples.slice(i, i + 100);
          const values = batch.map(() => '(?, ?, ?, ?)').join(', ');
          await tx.$executeRawUnsafe(
            `INSERT INTO ${ident('content_id_remap')} (table_name, old_id, new_id, temp_id) VALUES ${values}`,
            ...batch.flat(),
          );
        }
        // Réécrire les références connues sans FK (et les rendre indépendantes
        // de la règle ON UPDATE éventuelle), en passant par les mêmes IDs temporaires.
        for (const plan of knownReferencePlans) {
          await tx.$executeRawUnsafe(
            `UPDATE ${ident(plan.table)} SET ${ident(plan.column)} = ? WHERE ${ident('id')} = ?`,
            plan.tempId,
            plan.rowId,
          );
        }
        // Garder les journaux d'audit pointés pendant la phase temporaire.
        for (const plan of auditPlans) {
          await tx.$executeRawUnsafe(
            `UPDATE ${ident('audit_logs')} SET ${ident('resourceId')} = ? WHERE ${ident('id')} = ?`,
            plan.tempId,
            plan.rowId,
          );
        }

        // Phase 1: déplacer toutes les PK en espace temporaire négatif, sans collisions.
        for (const table of targets) {
          await tx.$executeRawUnsafe(
            `UPDATE ${ident(table)} t JOIN ${ident('content_id_remap')} m
               ON m.table_name = ? AND m.old_id = t.${ident('id')}
                SET t.${ident('id')} = m.temp_id`, table,
          );
        }
        // Mettre à jour les pointeurs parentId vers la même zone temporaire.
        for (const table of targets) {
          if (!columnsByTable.get(table)?.has('parentId')) continue;
          await tx.$executeRawUnsafe(
            `UPDATE ${ident(table)} c JOIN ${ident('content_id_remap')} m
               ON m.table_name = ? AND m.old_id = c.${ident('parentId')}
                SET c.${ident('parentId')} = m.temp_id`, table,
          );
        }

        // Phase 2: installer la nouvelle séquence 1..N.
        for (const table of targets) {
          await tx.$executeRawUnsafe(
            `UPDATE ${ident(table)} t JOIN ${ident('content_id_remap')} m
               ON m.table_name = ? AND m.temp_id = t.${ident('id')}
                SET t.${ident('id')} = m.new_id`, table,
          );
        }
        for (const table of targets) {
          if (!columnsByTable.get(table)?.has('parentId')) continue;
          await tx.$executeRawUnsafe(
            `UPDATE ${ident(table)} c JOIN ${ident('content_id_remap')} m
               ON m.table_name = ? AND m.temp_id = c.${ident('parentId')}
                SET c.${ident('parentId')} = m.new_id`, table,
          );
        }

        for (const plan of legacyIdPlans) {
          await tx.$executeRawUnsafe(
            `UPDATE ${ident(plan.table)} SET ${ident('legacyId')} = ? WHERE ${ident('id')} = ?`,
            plan.legacyId,
            plan.newId,
          );
        }

        for (const plan of knownReferencePlans) {
          await tx.$executeRawUnsafe(
            `UPDATE ${ident(plan.table)} SET ${ident(plan.column)} = ? WHERE ${ident('id')} = ?`,
            plan.newId,
            idMaps.get(plan.table)?.get(plan.rowId) ?? plan.rowId,
          );
        }
        for (const plan of auditPlans) {
          await tx.$executeRawUnsafe(
            `UPDATE ${ident('audit_logs')} SET ${ident('resourceId')} = ? WHERE ${ident('id')} = ?`,
            plan.newId,
            plan.rowId,
          );
        }

        // Dépendances JSON vers les produits et sélections de la page d'accueil.
        for (const plan of jsonPlans) {
          await tx.$executeRawUnsafe(
            `UPDATE ${ident(plan.table)} SET ${ident(plan.column)} = ? WHERE ${ident('id')} = ?`,
            plan.next,
            idMaps.get(plan.table)?.get(plan.rowId) ?? plan.rowId,
          );
        }

        for (const ref of foreignRefs) {
          const [result] = await tx.$queryRawUnsafe(
            `SELECT COUNT(*) AS n FROM ${ident(String(ref.tableName))} c LEFT JOIN ${ident(String(ref.referencedTable))} p
               ON p.${ident('id')} = c.${ident(String(ref.columnName))}
              WHERE c.${ident(String(ref.columnName))} IS NOT NULL AND p.${ident('id')} IS NULL`,
          );
          if (Number(result?.n ?? 0) > 0) throw new Error(`Vérification FK après renumérotation échouée: ${ref.tableName}.${ref.columnName}`);
        }
        await tx.$executeRawUnsafe(`DROP TEMPORARY TABLE ${ident('content_id_remap')}`);
      }, { maxWait: 30_000, timeout: 180_000 });
      dbCommitted = true;

      if (registrationsOriginal !== null && registrationsNext !== null) {
        await atomicWrite(registrationsPath, registrationsNext);
      }
    } catch (error) {
      if (!dbCommitted && registrationsBackup) {
        // Le fichier n'est écrit qu'après le commit, donc il reste intact ici.
      }
      throw error;
    }

    // ALTER TABLE n'est pas transactionnel. Si un compteur ne peut être abaissé,
    // les IDs sont déjà cohérents; le rapport le signale pour correction manuelle.
    for (const table of targets) {
      const count = groups.get(table).length;
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE ${ident(table)} AUTO_INCREMENT = ${Math.max(1, count + 1)}`);
      } catch (error) {
        console.warn(`! ${table}: IDs réattribués, mais AUTO_INCREMENT non ajusté: ${error.message}`);
      }
    }

    manifest.mode = 'applied';
    manifest.appliedAt = new Date().toISOString();
    await atomicWrite(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`✓ IDs compacts appliqués. Sauvegardes DB: ${manifest.backupTables.map((x) => x.backup).join(', ')}`);
    console.log(`✓ Mapping à conserver pour URL/références externes: ${manifestPath}`);
    if (registrationsBackup) console.log(`✓ Sauvegarde inscriptions événements: ${registrationsBackup}`);
    console.warn('Les URLs déjà partagées et les références des navigateurs/intégrations externes doivent être redirigées ou corrigées avec le manifeste.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(`✗ ${error.message || error}`);
  process.exitCode = 1;
});
