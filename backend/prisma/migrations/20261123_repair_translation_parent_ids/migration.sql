-- Rebuild the canonical French parent pointer for translation groups that
-- already share a legacyId. parentId is an ID reference (not a foreign key),
-- while legacyId remains the stable cross-locale group key.
UPDATE `pages` AS child
INNER JOIN `pages` AS parent
  ON parent.`legacyId` = child.`legacyId`
  AND parent.`locale` = 'fr'
  AND child.`locale` <> 'fr'
SET child.`parentId` = parent.`id`
WHERE child.`parentId` IS NULL OR child.`parentId` <> parent.`id`;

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
