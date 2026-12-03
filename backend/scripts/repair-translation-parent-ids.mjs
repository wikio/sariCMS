#!/usr/bin/env node
/**
 * Répare parentId pour les traductions enregistrées en base et normalise les
 * legacyId reconnus de forme module-ID vers l'ID de la fiche de référence.
 *
 * Par défaut, le script est en lecture seule. Il regroupe les lignes par
 * legacyId, trouve la fiche par défaut (isDefault, sinon locale=fr), puis
 * propose de mettre parentId de toutes les traductions à l'id de cette fiche.
 * Les groupes ambigus (fiche par défaut absente ou plusieurs fiches dans une
 * même langue) sont ignorés afin de ne pas créer de mauvais liens.
 *
 * Usage depuis backend/ :
 *   npm run db:repair-translation-parent-ids       # aperçu sans écriture
 *   npm run db:repair-translation-parent-ids -- --tables=news_articles,events --apply
 *   --tables accepte les noms de tables de ALL_TABLES; sans option, toutes sont traitées.
 *
 * Les id primaires ne sont jamais modifiés. Ils sont des clés techniques et
 * peuvent être référencés ailleurs; les URL publiques utilisent parentId à la
 * place. Les trous d'AUTO_INCREMENT sont normaux et ne nécessitent pas de
 * renumérotation.
 */
import { looksLikeMysql, readDatabaseUrl } from './db-url.mjs';
import { normalizeModuleLegacyId } from './content-legacy-id.mjs';

const APPLY = process.argv.includes('--apply');
const ALL_TABLES = [
  'pages',
  'hero_slides',
  'news_articles',
  'events',
  'products',
  'services',
  'solutions',
  'careers',
  'partners',
  'testimonials',
  'authors',
];
const requestedTablesArg = process.argv.find((arg) => arg.startsWith('--tables='));
const requestedTables = requestedTablesArg
  ? requestedTablesArg.slice('--tables='.length).split(',').map((table) => table.trim()).filter(Boolean)
  : ALL_TABLES;
const unknownTables = requestedTables.filter((table) => !ALL_TABLES.includes(table));
if (!requestedTables.length || unknownTables.length) {
  throw new Error(`Liste --tables invalide${unknownTables.length ? `: ${unknownTables.join(', ')}` : ''}.`);
}
const TABLES = [...new Set(requestedTables)];

function truthy(value) {
  return value === true || value === 1 || value === '1';
}

async function main() {
  const url = readDatabaseUrl();
  if (!url) {
    throw new Error('DATABASE_URL introuvable (environnement ou backend/.env).');
  }
  if (!looksLikeMysql(url)) {
    throw new Error('Ce script utilise information_schema MySQL/MariaDB; DATABASE_URL doit pointer vers MySQL.');
  }

  let PrismaClient;
  try {
    ({ PrismaClient } = await import('@prisma/client'));
  } catch {
    throw new Error('Client Prisma absent; exécuter `npm run prisma:generate` dans backend/.');
  }

  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const present = await prisma.$queryRawUnsafe(
      `SELECT TABLE_NAME AS tableName FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
          AND TABLE_NAME IN (${TABLES.map((table) => `'${table}'`).join(', ')})`,
    );
    const presentTables = new Set(present.map((row) => row.tableName));
    const plans = [];
    let skipped = 0;

    for (const table of TABLES) {
      if (!presentTables.has(table)) {
        console.log(`— ${table}: table absente, ignorée`);
        continue;
      }
      const columns = await prisma.$queryRawUnsafe(
        `SELECT COLUMN_NAME AS columnName FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}'`,
      );
      const columnNames = new Set(columns.map((row) => row.columnName));
      if (!['id', 'locale', 'legacyId', 'parentId'].every((column) => columnNames.has(column))) {
        console.log(`— ${table}: colonnes de traduction incomplètes, ignorée`);
        continue;
      }
      const hasDefault = columnNames.has('isDefault');
      const rows = await prisma.$queryRawUnsafe(
        `SELECT id, locale, legacyId, parentId${hasDefault ? ', isDefault' : ''}
           FROM \`${table}\` WHERE legacyId IS NOT NULL AND legacyId <> '' ORDER BY id ASC`,
      );
      const groups = new Map();
      for (const row of rows) {
        const key = String(row.legacyId);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }

      for (const [legacyId, group] of groups) {
        const localeCounts = new Map();
        for (const row of group) {
          const locale = String(row.locale || 'fr').toLowerCase();
          localeCounts.set(locale, (localeCounts.get(locale) || 0) + 1);
        }
        if ([...localeCounts.values()].some((count) => count > 1)) {
          skipped += 1;
          console.warn(`! ${table} legacyId=${legacyId}: plusieurs lignes dans la même langue; groupe ignoré`);
          continue;
        }

        const marked = hasDefault ? group.filter((row) => truthy(row.isDefault)) : [];
        const french = group.filter((row) => String(row.locale || 'fr').toLowerCase() === 'fr');
        const roots = marked.length ? marked : french;
        if (roots.length !== 1) {
          skipped += 1;
          console.warn(`! ${table} legacyId=${legacyId}: fiche par défaut absente ou ambiguë; groupe ignoré`);
          continue;
        }
        const root = roots[0];
        const correctedLegacyId = normalizeModuleLegacyId(table, legacyId, root.id);
        for (const row of group) {
          const expectedParent = String(row.id) === String(root.id) ? null : Number(root.id);
          const currentParent = row.parentId == null ? null : Number(row.parentId);
          const legacyIdChanged = correctedLegacyId !== legacyId;
          if (currentParent !== expectedParent || legacyIdChanged) {
            plans.push({ table, id: Number(row.id), parentId: expectedParent, legacyId: correctedLegacyId, legacyIdChanged });
          }
        }
      }

      const [ungrouped] = await prisma.$queryRawUnsafe(
        `SELECT COUNT(*) AS count FROM \`${table}\` WHERE legacyId IS NULL OR legacyId = ''`,
      );
      const [sequence] = await prisma.$queryRawUnsafe(
        `SELECT AUTO_INCREMENT AS nextId FROM information_schema.TABLES
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}'`,
      );
      const [maximum] = await prisma.$queryRawUnsafe(`SELECT COALESCE(MAX(id), 0) AS maxId FROM \`${table}\``);
      console.log(
        `  ${table}: ${rows.length} fiches groupées; ${ungrouped?.count ?? 0} sans legacyId; ` +
          `AUTO_INCREMENT=${sequence?.nextId ?? 'n/a'}, MAX(id)=${maximum?.maxId ?? 0}`,
      );
    }

    const legacyIdChanges = plans.filter((plan) => plan.legacyIdChanged).length;
    console.log(`\n${APPLY ? 'Réparation' : 'Aperçu'}: ${plans.length} ligne(s) parentId/legacyId à corriger; ${legacyIdChanges} legacyId à mettre au format module-parentId; ${skipped} groupe(s) ambigu(s) ignoré(s).`);
    if (!APPLY) {
      console.log('Aucune écriture effectuée. Relancer avec --apply pour appliquer ces liens.');
      return;
    }
    if (!plans.length) {
      console.log('La base ne nécessite aucune correction parentId.');
      return;
    }

    await prisma.$transaction(async (tx) => {
      const byTable = new Map();
      for (const plan of plans) {
        if (!byTable.has(plan.table)) byTable.set(plan.table, []);
        byTable.get(plan.table).push(plan);
      }
      for (const [table, tablePlans] of byTable) {
        // Une mise à jour par table évite une transaction interactive expirant
        // après 194+ allers-retours individuels vers un serveur distant.
        const parentCases = tablePlans.map(() => 'WHEN ? THEN ?').join(' ');
        const legacyCases = tablePlans.map(() => 'WHEN ? THEN ?').join(' ');
        const ids = tablePlans.map(() => '?').join(', ');
        const parentValues = tablePlans.flatMap((plan) => [plan.id, plan.parentId]);
        const legacyValues = tablePlans.flatMap((plan) => [plan.id, plan.legacyId]);
        await tx.$executeRawUnsafe(
          `UPDATE \`${table}\` SET parentId = CASE id ${parentCases} ELSE parentId END, legacyId = CASE id ${legacyCases} ELSE legacyId END WHERE id IN (${ids})`,
          ...parentValues,
          ...legacyValues,
          ...tablePlans.map((plan) => plan.id),
        );
      }
    }, { maxWait: 30_000, timeout: 120_000 });
    console.log(`✓ ${plans.length} lien(s) parentId corrigé(s). Aucun id primaire n'a été renuméroté.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(`✗ ${error.message || error}`);
  process.exitCode = 1;
});
