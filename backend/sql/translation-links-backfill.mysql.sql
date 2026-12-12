-- Rattrapage des liens de traduction pour une base historique sans baseline Prisma.
-- Prérequis :
--   1. sauvegarder la base ;
--   2. depuis backend/, exécuter `npm run db:schema-fix` pour ajouter les colonnes absentes ;
--   3. exécuter ce fichier une seule fois (les UPDATE sont rejouables).
-- Ce fichier ne modifie ni les textes, ni les slugs, ni les statuts.

START TRANSACTION;

-- Toutes les pages existantes reçoivent d'abord une identité stable. Les liens
-- historiques certains (slug identique, page about, catégorie legal) sont ensuite
-- regroupés sous l'identifiant français.
UPDATE `pages`
SET `legacyId` = CONCAT('page_', `id`, '_', REPLACE(UUID(), '-', ''))
WHERE `legacyId` IS NULL;

UPDATE `pages`
SET `isDefault` = TRUE
WHERE `locale` = 'fr' AND `isDefault` = FALSE;

UPDATE `pages` AS child
INNER JOIN `pages` AS parent
  ON parent.`slug` = child.`slug`
  AND parent.`locale` = 'fr'
  AND parent.`id` <> child.`id`
SET child.`legacyId` = parent.`legacyId`,
    child.`parentId` = parent.`id`
WHERE child.`locale` <> 'fr';

UPDATE `pages` AS child
INNER JOIN `pages` AS parent
  ON parent.`kind` = 'about'
  AND child.`kind` = 'about'
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`legacyId` = parent.`legacyId`,
    child.`parentId` = parent.`id`;

UPDATE `pages` AS child
INNER JOIN `pages` AS parent
  ON parent.`kind` = 'legal'
  AND child.`kind` = 'legal'
  AND parent.`category` <=> child.`category`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`legacyId` = parent.`legacyId`,
    child.`parentId` = parent.`id`;

-- ParentId pointe vers la fiche française du groupe déjà partagé par legacyId.
UPDATE `news_articles` AS child
INNER JOIN `news_articles` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

UPDATE `events` AS child
INNER JOIN `events` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

UPDATE `products` AS child
INNER JOIN `products` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

UPDATE `services` AS child
INNER JOIN `services` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

UPDATE `partners` AS child
INNER JOIN `partners` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

UPDATE `careers` AS child
INNER JOIN `careers` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

UPDATE `solutions` AS child
INNER JOIN `solutions` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

UPDATE `testimonials` AS child
INNER JOIN `testimonials` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

UPDATE `authors` AS child
INNER JOIN `authors` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

COMMIT;
