-- Give page records a stable translation-group key so localized slugs can differ
-- while subsequent saves still update the existing locale row.
ALTER TABLE `pages`
  ADD COLUMN `legacyId` VARCHAR(191) NULL,
  ADD COLUMN `parentId` INT NULL,
  ADD COLUMN `isDefault` BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX `pages_legacyId_idx` ON `pages`(`legacyId`);
CREATE INDEX `pages_parentId_idx` ON `pages`(`parentId`);

-- Start with a distinct group per existing row, preserving legacy pages that
-- cannot be confidently paired. French rows are the default-language records.
UPDATE `pages`
SET `legacyId` = CONCAT('page_', `id`, '_', REPLACE(UUID(), '-', ''))
WHERE `legacyId` IS NULL;

UPDATE `pages`
SET `isDefault` = TRUE
WHERE `locale` = 'fr';

-- Existing locale rows with the same slug are an unambiguous sibling group.
-- Pair them with their French record so later saves use the stable key.
UPDATE `pages` AS child
INNER JOIN `pages` AS parent
  ON parent.`slug` = child.`slug`
  AND parent.`locale` = 'fr'
  AND parent.`id` <> child.`id`
SET child.`legacyId` = parent.`legacyId`,
    child.`parentId` = parent.`id`
WHERE child.`locale` <> 'fr';

-- About pages use their stable kind rather than a translated slug as their
-- identity. Legal pages are stable by kind and category.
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
