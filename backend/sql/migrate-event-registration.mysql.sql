-- ---------------------------------------------------------------------------
-- Migration additive : mode d'inscription des événements
-- ---------------------------------------------------------------------------
-- À exécuter sur une base existante, après sauvegarde, et non sur une base neuve.
-- Pour une installation neuve, backend/sql/schema.mysql.sql inclut déjà ces champs.
-- Ne jamais lancer schema.mysql.sql sur une base existante : il contient des DROP.
--
-- Idempotent : les colonnes ne sont ajoutées que si elles sont absentes.
-- `isSariEvent` vaut TRUE par défaut pour conserver le formulaire interne des
-- événements existants. `registrationUrl` est vide tant qu'aucun lien externe
-- n'est configuré.
-- ---------------------------------------------------------------------------

SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'events' AND COLUMN_NAME = 'isSariEvent'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `events` ADD COLUMN `isSariEvent` TINYINT(1) NOT NULL DEFAULT 1',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'events' AND COLUMN_NAME = 'registrationUrl'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `events` ADD COLUMN `registrationUrl` TEXT NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
