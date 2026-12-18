-- ---------------------------------------------------------------------------
-- SARI CMS — schéma MySQL
--
-- FICHIER GÉNÉRÉ : ne pas modifier à la main.
-- Source : backend/prisma/schema.prisma
-- Régénérer : node backend/sql/generate-schema.mjs
--
-- ATTENTION : DROP TABLE sur la base sari_cms. Installation neuve uniquement.
-- Pour une base existante : sauvegarde puis npm run db:schema-check dans backend/.
--
-- Encodage utf8mb4 sur toute la base : indispensable pour l'arabe et pour
-- les emojis éventuels des contenus éditoriaux.
-- ---------------------------------------------------------------------------

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS `sari_cms`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE `sari_cms`;

-- Role
DROP TABLE IF EXISTS `roles`;
CREATE TABLE `roles` (
  `id`            INT          NOT NULL AUTO_INCREMENT,
  `name`          VARCHAR(255) NOT NULL,
  `slug`          VARCHAR(255) NOT NULL,
  `description`   TEXT         NULL,
  `isSystem`      TINYINT(1)   NOT NULL DEFAULT 0,
  `permissionIds` JSON         NULL,
  `createdAt`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`     DATETIME(3)  NULL,
  `createdBy`     INT          NULL,
  `updatedBy`     INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `roles_slug_key` (`slug`),
  KEY `roles_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- User
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id`           INT          NOT NULL AUTO_INCREMENT,
  `email`        VARCHAR(255) NOT NULL,
  `passwordHash` VARCHAR(255) NOT NULL,
  `firstName`    VARCHAR(255) NOT NULL DEFAULT '',
  `lastName`     VARCHAR(255) NOT NULL DEFAULT '',
  `phone`        VARCHAR(255) NULL,
  `company`      VARCHAR(255) NULL,
  `avatar`       VARCHAR(255) NULL,
  `type`         VARCHAR(255) NOT NULL DEFAULT 'client',
  `status`       VARCHAR(255) NOT NULL DEFAULT 'pending',
  `locale`       VARCHAR(255) NOT NULL DEFAULT 'fr',
  `roleId`       INT          NULL,
  `totpEnabled`  TINYINT(1)   NOT NULL DEFAULT 0,
  `totpSecret`   VARCHAR(255) NULL,
  `partnerCode`  VARCHAR(255) NULL,
  `partnerKey`   VARCHAR(255) NULL,
  `address`      TEXT         NULL,
  `wilaya`       VARCHAR(255) NULL,
  `country`      VARCHAR(255) NULL,
  `position`     VARCHAR(255) NULL,
  `experience`   VARCHAR(255) NULL,
  `motivation`   TEXT         NULL,
  `cvUrl`        VARCHAR(255) NULL,
  `lastLoginAt`  DATETIME(3)  NULL,
  `createdAt`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`    DATETIME(3)  NULL,
  `createdBy`    INT          NULL,
  `updatedBy`    INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_email_key` (`email`),
  KEY `users_type_status_idx` (`type`, `status`),
  KEY `users_deletedAt_idx` (`deletedAt`),
  KEY `users_roleId_idx` (`roleId`),
  CONSTRAINT `users_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `roles` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- RefreshToken
DROP TABLE IF EXISTS `refresh_tokens`;
CREATE TABLE `refresh_tokens` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `userId`    INT          NOT NULL,
  `tokenHash` VARCHAR(255) NOT NULL,
  `expiresAt` DATETIME(3)  NOT NULL,
  `revokedAt` DATETIME(3)  NULL,
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  `userAgent` TEXT         NULL,
  `ip`        VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  KEY `refresh_tokens_userId_idx` (`userId`),
  KEY `refresh_tokens_expiresAt_idx` (`expiresAt`),
  KEY `refresh_tokens_deletedAt_idx` (`deletedAt`),
  CONSTRAINT `refresh_tokens_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ApiKey
DROP TABLE IF EXISTS `api_keys`;
CREATE TABLE `api_keys` (
  `id`         INT          NOT NULL AUTO_INCREMENT,
  `name`       VARCHAR(255) NOT NULL,
  `keyPrefix`  VARCHAR(255) NOT NULL,
  `keyHash`    VARCHAR(255) NOT NULL,
  `scopes`     JSON         NOT NULL,
  `active`     TINYINT(1)   NOT NULL DEFAULT 1,
  `expiresAt`  DATETIME(3)  NULL,
  `lastUsedAt` DATETIME(3)  NULL,
  `createdAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`  DATETIME(3)  NULL,
  `createdBy`  INT          NULL,
  `updatedBy`  INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `api_keys_keyHash_key` (`keyHash`),
  KEY `api_keys_keyHash_idx` (`keyHash`),
  KEY `api_keys_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- PasswordResetToken
DROP TABLE IF EXISTS `password_reset_tokens`;
CREATE TABLE `password_reset_tokens` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `userId`    INT          NOT NULL,
  `tokenHash` VARCHAR(255) NOT NULL,
  `expiresAt` DATETIME(3)  NOT NULL,
  `usedAt`    DATETIME(3)  NULL,
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  `ip`        VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `password_reset_tokens_tokenHash_key` (`tokenHash`),
  KEY `password_reset_tokens_userId_idx` (`userId`),
  KEY `password_reset_tokens_expiresAt_idx` (`expiresAt`),
  KEY `password_reset_tokens_deletedAt_idx` (`deletedAt`),
  CONSTRAINT `password_reset_tokens_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- EmailVerificationToken
DROP TABLE IF EXISTS `email_verification_tokens`;
CREATE TABLE `email_verification_tokens` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `userId`    INT          NOT NULL,
  `tokenHash` VARCHAR(255) NOT NULL,
  `expiresAt` DATETIME(3)  NOT NULL,
  `usedAt`    DATETIME(3)  NULL,
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  `ip`        VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email_verification_tokens_tokenHash_key` (`tokenHash`),
  KEY `email_verification_tokens_userId_idx` (`userId`),
  KEY `email_verification_tokens_expiresAt_idx` (`expiresAt`),
  KEY `email_verification_tokens_deletedAt_idx` (`deletedAt`),
  CONSTRAINT `email_verification_tokens_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Permission
DROP TABLE IF EXISTS `permissions`;
CREATE TABLE `permissions` (
  `id`          INT          NOT NULL AUTO_INCREMENT,
  `resource`    VARCHAR(255) NOT NULL,
  `action`      VARCHAR(255) NOT NULL,
  `description` TEXT         NULL,
  `createdAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`   DATETIME(3)  NULL,
  `createdBy`   INT          NULL,
  `updatedBy`   INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `permissions_resource_action_key` (`resource`, `action`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- RolePermission
DROP TABLE IF EXISTS `role_permissions`;
CREATE TABLE `role_permissions` (
  `roleId`       INT NOT NULL,
  `permissionId` INT NOT NULL,
  PRIMARY KEY (`roleId`, `permissionId`),
  CONSTRAINT `role_permissions_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `role_permissions_permissionId_fkey` FOREIGN KEY (`permissionId`) REFERENCES `permissions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Page
DROP TABLE IF EXISTS `pages`;
CREATE TABLE `pages` (
  `id`          INT          NOT NULL AUTO_INCREMENT,
  `slug`        VARCHAR(255) NOT NULL,
  `locale`      VARCHAR(255) NOT NULL DEFAULT 'fr',
  `kind`        VARCHAR(255) NOT NULL,
  `subtype`     VARCHAR(255) NOT NULL DEFAULT 'simple',
  `title`       VARCHAR(255) NOT NULL,
  `subtitle`    VARCHAR(255) NULL,
  `category`    VARCHAR(255) NULL,
  `content`     TEXT         NULL,
  `media`       JSON         NULL,
  `slides`      JSON         NULL,
  `sections`    JSON         NULL,
  `features`    JSON         NULL,
  `pdfUrl`      VARCHAR(255) NULL,
  `status`      VARCHAR(255) NOT NULL DEFAULT 'draft',
  `publishedAt` DATETIME(3)  NULL,
  `legacyId`    VARCHAR(191) NULL,
  `parentId`    INT          NULL,
  `isDefault`   TINYINT(1)   NOT NULL DEFAULT 0,
  `sortOrder`   INT          NOT NULL DEFAULT 0,
  `createdAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`   DATETIME(3)  NULL,
  `createdBy`   INT          NULL,
  `updatedBy`   INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `pages_slug_locale_key` (`slug`, `locale`),
  KEY `pages_kind_subtype_idx` (`kind`, `subtype`),
  KEY `pages_status_idx` (`status`),
  KEY `pages_legacyId_idx` (`legacyId`),
  KEY `pages_parentId_idx` (`parentId`),
  KEY `pages_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Faq
DROP TABLE IF EXISTS `faqs`;
CREATE TABLE `faqs` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `locale`    VARCHAR(255) NOT NULL DEFAULT 'fr',
  `question`  TEXT         NOT NULL,
  `answer`    TEXT         NOT NULL,
  `category`  VARCHAR(255) NULL,
  `sortOrder` INT          NOT NULL DEFAULT 0,
  `status`    VARCHAR(255) NOT NULL DEFAULT 'published',
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  PRIMARY KEY (`id`),
  KEY `faqs_locale_category_idx` (`locale`, `category`),
  KEY `faqs_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Testimonial
DROP TABLE IF EXISTS `testimonials`;
CREATE TABLE `testimonials` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `locale`    VARCHAR(255) NOT NULL DEFAULT 'fr',
  `name`      VARCHAR(255) NOT NULL,
  `role`      VARCHAR(255) NULL,
  `clinic`    VARCHAR(255) NULL,
  `text`      TEXT         NOT NULL,
  `image`     VARCHAR(255) NULL,
  `rating`    INT          NOT NULL DEFAULT 5,
  `sortOrder` INT          NOT NULL DEFAULT 0,
  `legacyId`  VARCHAR(255) NULL,
  `parentId`  INT          NULL,
  `isDefault` TINYINT(1)   NOT NULL DEFAULT 0,
  `status`    VARCHAR(255) NOT NULL DEFAULT 'published',
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  PRIMARY KEY (`id`),
  KEY `testimonials_locale_status_idx` (`locale`, `status`),
  KEY `testimonials_legacyId_idx` (`legacyId`),
  KEY `testimonials_parentId_idx` (`parentId`),
  KEY `testimonials_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Menu
DROP TABLE IF EXISTS `menus`;
CREATE TABLE `menus` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `locale`    VARCHAR(255) NOT NULL DEFAULT 'fr',
  `name`      VARCHAR(255) NOT NULL,
  `location`  VARCHAR(255) NOT NULL,
  `items`     JSON         NOT NULL,
  `status`    VARCHAR(255) NOT NULL DEFAULT 'published',
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `menus_location_locale_key` (`location`, `locale`),
  KEY `menus_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ContactInfo
DROP TABLE IF EXISTS `contact_info`;
CREATE TABLE `contact_info` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `locale`    VARCHAR(255) NOT NULL DEFAULT 'fr',
  `company`   VARCHAR(255) NULL,
  `tagline`   VARCHAR(255) NULL,
  `phone`     VARCHAR(255) NULL,
  `email`     VARCHAR(255) NULL,
  `address`   TEXT         NULL,
  `hours`     VARCHAR(255) NULL,
  `currency`  VARCHAR(255) NULL,
  `logo`      VARCHAR(255) NULL,
  `social`    JSON         NULL,
  `extras`    JSON         NULL,
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `contact_info_locale_key` (`locale`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ContactMessage
DROP TABLE IF EXISTS `contact_messages`;
CREATE TABLE `contact_messages` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `name`      VARCHAR(255) NOT NULL,
  `email`     VARCHAR(255) NOT NULL,
  `phone`     VARCHAR(255) NULL,
  `subject`   VARCHAR(255) NULL,
  `message`   TEXT         NOT NULL,
  `status`    VARCHAR(255) NOT NULL DEFAULT 'new',
  `meta`      JSON         NULL,
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  PRIMARY KEY (`id`),
  KEY `contact_messages_status_idx` (`status`),
  KEY `contact_messages_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ContactPenalty
DROP TABLE IF EXISTS `contact_penalties`;
CREATE TABLE `contact_penalties` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `userId`    INT          NOT NULL,
  `reason`    VARCHAR(255) NOT NULL,
  `points`    INT          NOT NULL,
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  PRIMARY KEY (`id`),
  KEY `contact_penalties_userId_createdAt_idx` (`userId`, `createdAt`),
  CONSTRAINT `contact_penalties_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Translation
DROP TABLE IF EXISTS `translations`;
CREATE TABLE `translations` (
  `id`         INT          NOT NULL AUTO_INCREMENT,
  `entityType` VARCHAR(255) NOT NULL,
  `entityId`   INT          NOT NULL,
  `locale`     VARCHAR(255) NOT NULL,
  `field`      VARCHAR(255) NOT NULL,
  `value`      TEXT         NOT NULL,
  `createdAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`  DATETIME(3)  NULL,
  `createdBy`  INT          NULL,
  `updatedBy`  INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `translations_entityType_entityId_locale_field_key` (`entityType`, `entityId`, `locale`, `field`),
  KEY `translations_entityType_entityId_idx` (`entityType`, `entityId`),
  KEY `translations_locale_idx` (`locale`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- AuditLog
DROP TABLE IF EXISTS `audit_logs`;
CREATE TABLE `audit_logs` (
  `id`         INT          NOT NULL AUTO_INCREMENT,
  `actorId`    INT          NULL,
  `action`     VARCHAR(255) NOT NULL,
  `resource`   VARCHAR(255) NOT NULL,
  `resourceId` INT          NULL,
  `payload`    JSON         NULL,
  `ip`         VARCHAR(255) NULL,
  `userAgent`  TEXT         NULL,
  `createdAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`  DATETIME(3)  NULL,
  `createdBy`  INT          NULL,
  `updatedBy`  INT          NULL,
  PRIMARY KEY (`id`),
  KEY `audit_logs_resource_resourceId_idx` (`resource`, `resourceId`),
  KEY `audit_logs_actorId_idx` (`actorId`),
  KEY `audit_logs_createdAt_idx` (`createdAt`),
  CONSTRAINT `audit_logs_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Setting
DROP TABLE IF EXISTS `settings`;
CREATE TABLE `settings` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `key`       VARCHAR(255) NOT NULL,
  `value`     JSON         NOT NULL,
  `group`     VARCHAR(255) NOT NULL DEFAULT 'general',
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `settings_key_key` (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Author
DROP TABLE IF EXISTS `authors`;
CREATE TABLE `authors` (
  `id`          INT          NOT NULL AUTO_INCREMENT,
  `locale`      VARCHAR(255) NOT NULL DEFAULT 'fr',
  `slug`        VARCHAR(255) NULL,
  `name`        VARCHAR(255) NOT NULL,
  `email`       VARCHAR(255) NULL,
  `role`        VARCHAR(255) NULL,
  `bio`         TEXT         NULL,
  `photo`       VARCHAR(255) NULL,
  `isFallback`  TINYINT(1)   NOT NULL DEFAULT 0,
  `sortOrder`   INT          NOT NULL DEFAULT 0,
  `status`      VARCHAR(255) NOT NULL DEFAULT 'published',
  `legacyId`    VARCHAR(255) NULL,
  `parentId`    INT          NULL,
  `isDefault`   TINYINT(1)   NOT NULL DEFAULT 0,
  `publishedAt` DATETIME(3)  NULL,
  `createdAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`   DATETIME(3)  NULL,
  `createdBy`   INT          NULL,
  `updatedBy`   INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `authors_slug_locale_key` (`slug`, `locale`),
  KEY `authors_status_sortOrder_idx` (`status`, `sortOrder`),
  KEY `authors_isFallback_idx` (`isFallback`),
  KEY `authors_legacyId_idx` (`legacyId`),
  KEY `authors_parentId_idx` (`parentId`),
  KEY `authors_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- NewsArticle
DROP TABLE IF EXISTS `news_articles`;
CREATE TABLE `news_articles` (
  `id`              INT          NOT NULL AUTO_INCREMENT,
  `locale`          VARCHAR(255) NOT NULL DEFAULT 'fr',
  `slug`            VARCHAR(255) NOT NULL,
  `title`           VARCHAR(255) NOT NULL,
  `category`        VARCHAR(255) NULL,
  `classification`  VARCHAR(255) NULL,
  `sujet`           VARCHAR(255) NULL,
  `authorName`      VARCHAR(255) NULL,
  `authorId`        INT          NULL,
  `date`            DATETIME(3)  NULL,
  `publicationDate` DATETIME(3)  NULL,
  `readTime`        VARCHAR(255) NULL,
  `shortDesc`       TEXT         NULL,
  `fullContent`     TEXT         NULL,
  `image`           VARCHAR(255) NULL,
  `tags`            JSON         NULL,
  `status`          VARCHAR(255) NOT NULL DEFAULT 'draft',
  `publishedAt`     DATETIME(3)  NULL,
  `legacyId`        VARCHAR(255) NULL,
  `parentId`        INT          NULL,
  `isDefault`       TINYINT(1)   NOT NULL DEFAULT 0,
  `createdAt`       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`       DATETIME(3)  NULL,
  `createdBy`       INT          NULL,
  `updatedBy`       INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `news_articles_slug_locale_key` (`slug`, `locale`),
  KEY `news_articles_status_date_idx` (`status`, `date`),
  KEY `news_articles_authorId_idx` (`authorId`),
  KEY `news_articles_legacyId_idx` (`legacyId`),
  KEY `news_articles_parentId_idx` (`parentId`),
  KEY `news_articles_deletedAt_idx` (`deletedAt`),
  CONSTRAINT `news_articles_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `authors` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- EventItem
DROP TABLE IF EXISTS `events`;
CREATE TABLE `events` (
  `id`              INT          NOT NULL AUTO_INCREMENT,
  `locale`          VARCHAR(255) NOT NULL DEFAULT 'fr',
  `slug`            VARCHAR(255) NOT NULL,
  `title`           VARCHAR(255) NOT NULL,
  `type`            VARCHAR(255) NULL,
  `category`        VARCHAR(255) NULL,
  `targetAudience`  VARCHAR(255) NULL,
  `date`            DATETIME(3)  NULL,
  `startDate`       DATETIME(3)  NULL,
  `endDate`         DATETIME(3)  NULL,
  `location`        VARCHAR(255) NULL,
  `shortDesc`       TEXT         NULL,
  `fullContent`     TEXT         NULL,
  `image`           VARCHAR(255) NULL,
  `agenda`          JSON         NULL,
  `isSariEvent`     TINYINT(1)   NOT NULL DEFAULT 1,
  `registrationUrl` TEXT         NULL,
  `status`          VARCHAR(255) NOT NULL DEFAULT 'draft',
  `publishedAt`     DATETIME(3)  NULL,
  `legacyId`        VARCHAR(255) NULL,
  `parentId`        INT          NULL,
  `isDefault`       TINYINT(1)   NOT NULL DEFAULT 0,
  `createdAt`       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`       DATETIME(3)  NULL,
  `createdBy`       INT          NULL,
  `updatedBy`       INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `events_slug_locale_key` (`slug`, `locale`),
  KEY `events_date_idx` (`date`),
  KEY `events_startDate_idx` (`startDate`),
  KEY `events_legacyId_idx` (`legacyId`),
  KEY `events_parentId_idx` (`parentId`),
  KEY `events_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Product
DROP TABLE IF EXISTS `products`;
CREATE TABLE `products` (
  `id`           INT          NOT NULL AUTO_INCREMENT,
  `locale`       VARCHAR(255) NOT NULL DEFAULT 'fr',
  `slug`         VARCHAR(255) NOT NULL,
  `name`         VARCHAR(255) NOT NULL,
  `category`     VARCHAR(255) NULL,
  `sku`          VARCHAR(255) NULL,
  `price`        VARCHAR(255) NULL,
  `shortDesc`    TEXT         NULL,
  `fullDesc`     TEXT         NULL,
  `image`        VARCHAR(255) NULL,
  `gallery`      JSON         NULL,
  `inStock`      TINYINT(1)   NOT NULL DEFAULT 1,
  `stockQty`     INT          NULL,
  `stockFinal`   TINYINT(1)   NOT NULL DEFAULT 0,
  `currency`     VARCHAR(255) NULL,
  `sortOrder`    INT          NOT NULL DEFAULT 0,
  `deliveryTime` VARCHAR(255) NULL,
  `features`     JSON         NULL,
  `specs`        JSON         NULL,
  `options`      JSON         NULL,
  `catalogPdf`   VARCHAR(255) NULL,
  `legacyId`     VARCHAR(255) NULL,
  `parentId`     INT          NULL,
  `isDefault`    TINYINT(1)   NOT NULL DEFAULT 0,
  `status`       VARCHAR(255) NOT NULL DEFAULT 'draft',
  `publishedAt`  DATETIME(3)  NULL,
  `createdAt`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`    DATETIME(3)  NULL,
  `createdBy`    INT          NULL,
  `updatedBy`    INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `products_slug_locale_key` (`slug`, `locale`),
  KEY `products_category_inStock_idx` (`category`, `inStock`),
  KEY `products_legacyId_idx` (`legacyId`),
  KEY `products_parentId_idx` (`parentId`),
  KEY `products_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ServiceItem
DROP TABLE IF EXISTS `services`;
CREATE TABLE `services` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `locale`    VARCHAR(255) NOT NULL DEFAULT 'fr',
  `slug`      VARCHAR(255) NOT NULL,
  `title`     VARCHAR(255) NOT NULL,
  `icon`      VARCHAR(255) NULL,
  `color`     VARCHAR(255) NULL,
  `image`     VARCHAR(255) NULL,
  `shortDesc` TEXT         NULL,
  `fullDesc`  TEXT         NULL,
  `features`  JSON         NULL,
  `faq`       JSON         NULL,
  `sortOrder` INT          NOT NULL DEFAULT 0,
  `legacyId`  VARCHAR(255) NULL,
  `parentId`  INT          NULL,
  `isDefault` TINYINT(1)   NOT NULL DEFAULT 0,
  `status`    VARCHAR(255) NOT NULL DEFAULT 'draft',
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `services_slug_locale_key` (`slug`, `locale`),
  KEY `services_status_idx` (`status`),
  KEY `services_legacyId_idx` (`legacyId`),
  KEY `services_parentId_idx` (`parentId`),
  KEY `services_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Partner
DROP TABLE IF EXISTS `partners`;
CREATE TABLE `partners` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `locale`    VARCHAR(255) NOT NULL DEFAULT 'fr',
  `slug`      VARCHAR(255) NOT NULL,
  `name`      VARCHAR(255) NOT NULL,
  `logo`      VARCHAR(255) NULL,
  `category`  VARCHAR(255) NULL,
  `website`   VARCHAR(255) NULL,
  `sortOrder` INT          NOT NULL DEFAULT 0,
  `legacyId`  VARCHAR(255) NULL,
  `parentId`  INT          NULL,
  `isDefault` TINYINT(1)   NOT NULL DEFAULT 0,
  `status`    VARCHAR(255) NOT NULL DEFAULT 'draft',
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `partners_slug_locale_key` (`slug`, `locale`),
  KEY `partners_locale_status_idx` (`locale`, `status`),
  KEY `partners_legacyId_idx` (`legacyId`),
  KEY `partners_parentId_idx` (`parentId`),
  KEY `partners_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Career
DROP TABLE IF EXISTS `careers`;
CREATE TABLE `careers` (
  `id`          INT          NOT NULL AUTO_INCREMENT,
  `locale`      VARCHAR(255) NOT NULL DEFAULT 'fr',
  `slug`        VARCHAR(255) NOT NULL,
  `title`       VARCHAR(255) NOT NULL,
  `type`        VARCHAR(255) NULL,
  `location`    VARCHAR(255) NULL,
  `salary`      VARCHAR(255) NULL,
  `shortDesc`   TEXT         NULL,
  `fullDesc`    TEXT         NULL,
  `image`       VARCHAR(255) NULL,
  `typeTravail` VARCHAR(255) NULL,
  `mission`     TEXT         NULL,
  `objectifs`   JSON         NULL,
  `prerequis`   JSON         NULL,
  `experience`  VARCHAR(255) NULL,
  `workflow`    JSON         NULL,
  `benefits`    JSON         NULL,
  `contact`     VARCHAR(255) NULL,
  `legacyId`    VARCHAR(255) NULL,
  `parentId`    INT          NULL,
  `isDefault`   TINYINT(1)   NOT NULL DEFAULT 0,
  `status`      VARCHAR(255) NOT NULL DEFAULT 'draft',
  `publishedAt` DATETIME(3)  NULL,
  `createdAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`   DATETIME(3)  NULL,
  `createdBy`   INT          NULL,
  `updatedBy`   INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `careers_slug_locale_key` (`slug`, `locale`),
  KEY `careers_status_location_idx` (`status`, `location`),
  KEY `careers_legacyId_idx` (`legacyId`),
  KEY `careers_parentId_idx` (`parentId`),
  KEY `careers_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- SolutionCategory
DROP TABLE IF EXISTS `solutions`;
CREATE TABLE `solutions` (
  `id`         INT          NOT NULL AUTO_INCREMENT,
  `locale`     VARCHAR(255) NOT NULL DEFAULT 'fr',
  `slug`       VARCHAR(255) NOT NULL,
  `title`      VARCHAR(255) NOT NULL,
  `shortDesc`  TEXT         NULL,
  `fullDesc`   TEXT         NULL,
  `icon`       VARCHAR(255) NULL,
  `image`      VARCHAR(255) NULL,
  `color`      VARCHAR(255) NULL,
  `productIds` JSON         NULL,
  `features`   JSON         NULL,
  `faq`        JSON         NULL,
  `sortOrder`  INT          NOT NULL DEFAULT 0,
  `legacyId`   VARCHAR(255) NULL,
  `parentId`   INT          NULL,
  `isDefault`  TINYINT(1)   NOT NULL DEFAULT 0,
  `status`     VARCHAR(255) NOT NULL DEFAULT 'draft',
  `createdAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`  DATETIME(3)  NULL,
  `createdBy`  INT          NULL,
  `updatedBy`  INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `solutions_slug_locale_key` (`slug`, `locale`),
  KEY `solutions_status_idx` (`status`),
  KEY `solutions_legacyId_idx` (`legacyId`),
  KEY `solutions_parentId_idx` (`parentId`),
  KEY `solutions_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- HeroSlide
DROP TABLE IF EXISTS `hero_slides`;
CREATE TABLE `hero_slides` (
  `id`          INT          NOT NULL AUTO_INCREMENT,
  `locale`      VARCHAR(255) NOT NULL DEFAULT 'fr',
  `title`       VARCHAR(255) NOT NULL,
  `eyebrow`     VARCHAR(120) NULL,
  `subtitle`    VARCHAR(255) NULL,
  `description` TEXT         NULL,
  `image`       VARCHAR(255) NULL,
  `cta`         VARCHAR(255) NULL,
  `ctaLink`     VARCHAR(255) NULL,
  `sortOrder`   INT          NOT NULL DEFAULT 0,
  `legacyId`    INT          NULL,
  `status`      VARCHAR(255) NOT NULL DEFAULT 'draft',
  `createdAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`   DATETIME(3)  NULL,
  `createdBy`   INT          NULL,
  `updatedBy`   INT          NULL,
  PRIMARY KEY (`id`),
  KEY `hero_slides_locale_status_sortOrder_idx` (`locale`, `status`, `sortOrder`),
  KEY `hero_slides_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Order
DROP TABLE IF EXISTS `orders`;
CREATE TABLE `orders` (
  `id`              INT            NOT NULL AUTO_INCREMENT,
  `code`            VARCHAR(255)   NULL,
  `userId`          INT            NULL,
  `client`          VARCHAR(255)   NOT NULL,
  `email`           VARCHAR(255)   NOT NULL,
  `phone`           VARCHAR(255)   NULL,
  `company`         VARCHAR(255)   NULL,
  `date`            DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `status`          VARCHAR(255)   NOT NULL DEFAULT 'pending',
  `total`           DECIMAL(14, 2) NOT NULL DEFAULT 0,
  `cost`            DECIMAL(14, 2) NULL,
  `currency`        VARCHAR(255)   NOT NULL DEFAULT 'DZD',
  `items`           JSON           NULL,
  `address`         TEXT           NULL,
  `payment`         VARCHAR(255)   NULL,
  `paid`            TINYINT(1)     NOT NULL DEFAULT 0,
  `trackingNumber`  VARCHAR(80)    NULL,
  `carrier`         VARCHAR(80)    NULL,
  `shippedAt`       DATETIME(3)    NULL,
  `deliveredAt`     DATETIME(3)    NULL,
  `paidAt`          DATETIME(3)    NULL,
  `coupon`          VARCHAR(255)   NULL,
  `quoteId`         INT            NULL,
  `zone`            VARCHAR(255)   NULL,
  `ip`              VARCHAR(255)   NULL,
  `history`         JSON           NULL,
  `invoice`         JSON           NULL,
  `subtotal`        DECIMAL(14, 2) NULL,
  `discountTotal`   DECIMAL(14, 2) NULL,
  `productDiscount` DECIMAL(14, 2) NULL,
  `globalDiscount`  DECIMAL(14, 2) NULL,
  `couponDiscount`  DECIMAL(14, 2) NULL,
  `shippingFee`     DECIMAL(14, 2) NULL,
  `productShipping` DECIMAL(14, 2) NULL,
  `globalShipping`  DECIMAL(14, 2) NULL,
  `taxTotal`        DECIMAL(14, 2) NULL,
  `taxLines`        JSON           NULL,
  `deliveryZone`    VARCHAR(80)    NULL,
  `saleZone`        VARCHAR(80)    NULL,
  `deliveryAddress` TEXT           NULL,
  `country`         VARCHAR(80)    NULL,
  `notes`           TEXT           NULL,
  `adminNotes`      TEXT           NULL,
  `createdAt`       DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`       DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`       DATETIME(3)    NULL,
  `createdBy`       INT            NULL,
  `updatedBy`       INT            NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `orders_code_key` (`code`),
  KEY `orders_status_date_idx` (`status`, `date`),
  KEY `orders_email_idx` (`email`),
  KEY `orders_userId_idx` (`userId`),
  KEY `orders_deletedAt_idx` (`deletedAt`),
  CONSTRAINT `orders_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Quote
DROP TABLE IF EXISTS `quotes`;
CREATE TABLE `quotes` (
  `id`              INT            NOT NULL AUTO_INCREMENT,
  `reference`       VARCHAR(255)   NULL,
  `userId`          INT            NULL,
  `client`          VARCHAR(255)   NOT NULL,
  `email`           VARCHAR(255)   NOT NULL,
  `phone`           VARCHAR(255)   NULL,
  `company`         VARCHAR(255)   NULL,
  `date`            DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `status`          VARCHAR(255)   NOT NULL DEFAULT 'submitted',
  `total`           DECIMAL(14, 2) NOT NULL DEFAULT 0,
  `currency`        VARCHAR(255)   NOT NULL DEFAULT 'DZD',
  `validity`        VARCHAR(255)   NULL,
  `items`           JSON           NULL,
  `coupon`          VARCHAR(255)   NULL,
  `orderId`         INT            NULL,
  `zone`            VARCHAR(255)   NULL,
  `ip`              VARCHAR(255)   NULL,
  `history`         JSON           NULL,
  `nature`          VARCHAR(255)   NULL,
  `natureOther`     VARCHAR(255)   NULL,
  `note`            TEXT           NULL,
  `desiredDate`     DATETIME(3)    NULL,
  `address`         TEXT           NULL,
  `country`         VARCHAR(255)   NULL,
  `attachments`     JSON           NULL,
  `response`        JSON           NULL,
  `subtotal`        DECIMAL(14, 2) NULL,
  `discountTotal`   DECIMAL(14, 2) NULL,
  `productDiscount` DECIMAL(14, 2) NULL,
  `globalDiscount`  DECIMAL(14, 2) NULL,
  `couponDiscount`  DECIMAL(14, 2) NULL,
  `shippingFee`     DECIMAL(14, 2) NULL,
  `productShipping` DECIMAL(14, 2) NULL,
  `globalShipping`  DECIMAL(14, 2) NULL,
  `taxTotal`        DECIMAL(14, 2) NULL,
  `taxLines`        JSON           NULL,
  `deliveryZone`    VARCHAR(80)    NULL,
  `saleZone`        VARCHAR(80)    NULL,
  `deliveryAddress` TEXT           NULL,
  `adminNotes`      TEXT           NULL,
  `createdAt`       DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`       DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`       DATETIME(3)    NULL,
  `createdBy`       INT            NULL,
  `updatedBy`       INT            NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `quotes_reference_key` (`reference`),
  KEY `quotes_status_date_idx` (`status`, `date`),
  KEY `quotes_email_idx` (`email`),
  KEY `quotes_userId_idx` (`userId`),
  KEY `quotes_deletedAt_idx` (`deletedAt`),
  CONSTRAINT `quotes_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Coupon
DROP TABLE IF EXISTS `coupons`;
CREATE TABLE `coupons` (
  `id`             INT          NOT NULL AUTO_INCREMENT,
  `code`           VARCHAR(40)  NOT NULL,
  `type`           VARCHAR(255) NOT NULL DEFAULT 'percent',
  `amount`         DOUBLE       NOT NULL DEFAULT 0,
  `maxDiscount`    DOUBLE       NULL,
  `minOrder`       DOUBLE       NULL,
  `startDate`      DATETIME(3)  NULL,
  `endDate`        DATETIME(3)  NULL,
  `limitGlobal`    INT          NULL,
  `limitPerClient` INT          NULL,
  `used`           INT          NOT NULL DEFAULT 0,
  `scope`          VARCHAR(255) NOT NULL DEFAULT 'all',
  `scopeValues`    JSON         NULL,
  `excludeValues`  JSON         NULL,
  `stackable`      TINYINT(1)   NOT NULL DEFAULT 0,
  `active`         TINYINT(1)   NOT NULL DEFAULT 1,
  `revenue`        DOUBLE       NOT NULL DEFAULT 0,
  `notes`          TEXT         NULL,
  `createdAt`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`      DATETIME(3)  NULL,
  `createdBy`      INT          NULL,
  `updatedBy`      INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `coupons_code_key` (`code`),
  KEY `coupons_active_idx` (`active`),
  KEY `coupons_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- TaxRule
DROP TABLE IF EXISTS `tax_rules`;
CREATE TABLE `tax_rules` (
  `id`          INT          NOT NULL AUTO_INCREMENT,
  `name`        VARCHAR(255) NOT NULL,
  `names`       JSON         NULL,
  `labels`      JSON         NULL,
  `mode`        VARCHAR(255) NOT NULL DEFAULT 'percent',
  `rate`        DOUBLE       NOT NULL DEFAULT 0,
  `zone`        VARCHAR(255) NOT NULL DEFAULT 'DZ',
  `category`    VARCHAR(255) NULL,
  `scope`       VARCHAR(255) NOT NULL DEFAULT 'all',
  `scopeValues` JSON         NULL,
  `included`    TINYINT(1)   NOT NULL DEFAULT 0,
  `priority`    INT          NOT NULL DEFAULT 0,
  `active`      TINYINT(1)   NOT NULL DEFAULT 1,
  `isDefault`   TINYINT(1)   NOT NULL DEFAULT 0,
  `startDate`   DATETIME(3)  NULL,
  `endDate`     DATETIME(3)  NULL,
  `createdAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`   DATETIME(3)  NULL,
  `createdBy`   INT          NULL,
  `updatedBy`   INT          NULL,
  PRIMARY KEY (`id`),
  KEY `tax_rules_active_priority_idx` (`active`, `priority`),
  KEY `tax_rules_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- PaymentRecord
DROP TABLE IF EXISTS `payment_records`;
CREATE TABLE `payment_records` (
  `id`          INT            NOT NULL AUTO_INCREMENT,
  `externalId`  VARCHAR(64)    NOT NULL,
  `orderId`     INT            NULL,
  `orderCode`   VARCHAR(40)    NULL,
  `client`      VARCHAR(160)   NOT NULL,
  `email`       VARCHAR(160)   NULL,
  `method`      VARCHAR(24)    NOT NULL,
  `methodName`  VARCHAR(60)    NULL,
  `amount`      DECIMAL(14, 2) NOT NULL DEFAULT 0,
  `status`      VARCHAR(20)    NOT NULL DEFAULT 'pending',
  `cardLast4`   VARCHAR(4)     NULL,
  `note`        TEXT           NULL,
  `date`        DATETIME(3)    NOT NULL,
  `validatedAt` DATETIME(3)    NULL,
  `createdAt`   DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`   DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`   DATETIME(3)    NULL,
  `createdBy`   INT            NULL,
  `updatedBy`   INT            NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `payment_records_externalId_key` (`externalId`),
  KEY `payment_records_status_date_idx` (`status`, `date`),
  KEY `payment_records_orderId_idx` (`orderId`),
  KEY `payment_records_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- JobApplication
DROP TABLE IF EXISTS `job_applications`;
CREATE TABLE `job_applications` (
  `id`         INT          NOT NULL AUTO_INCREMENT,
  `reference`  VARCHAR(255) NULL,
  `userId`     INT          NULL,
  `careerId`   INT          NULL,
  `candidate`  VARCHAR(255) NOT NULL,
  `email`      VARCHAR(255) NOT NULL,
  `phone`      VARCHAR(255) NULL,
  `jobTitle`   VARCHAR(255) NULL,
  `status`     VARCHAR(255) NOT NULL DEFAULT 'new',
  `date`       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `experience` VARCHAR(255) NULL,
  `motivation` TEXT         NULL,
  `rating`     INT          NULL,
  `score`      INT          NULL,
  `note`       TEXT         NULL,
  `cv`         VARCHAR(255) NULL,
  `lm`         VARCHAR(255) NULL,
  `history`    JSON         NULL,
  `createdAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`  DATETIME(3)  NULL,
  `createdBy`  INT          NULL,
  `updatedBy`  INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `job_applications_reference_key` (`reference`),
  KEY `job_applications_status_date_idx` (`status`, `date`),
  KEY `job_applications_email_idx` (`email`),
  KEY `job_applications_userId_idx` (`userId`),
  KEY `job_applications_careerId_idx` (`careerId`),
  KEY `job_applications_deletedAt_idx` (`deletedAt`),
  CONSTRAINT `job_applications_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `job_applications_careerId_fkey` FOREIGN KEY (`careerId`) REFERENCES `careers` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- HomeSection
DROP TABLE IF EXISTS `home_sections`;
CREATE TABLE `home_sections` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `key`       VARCHAR(255) NOT NULL,
  `locale`    VARCHAR(255) NOT NULL DEFAULT 'fr',
  `label`     VARCHAR(255) NULL,
  `enabled`   TINYINT(1)   NOT NULL DEFAULT 1,
  `sortOrder` INT          NOT NULL DEFAULT 0,
  `texts`     JSON         NULL,
  `selection` JSON         NULL,
  `settings`  JSON         NULL,
  `style`     JSON         NULL,
  `items`     JSON         NULL,
  `builder`   JSON         NULL,
  `status`    VARCHAR(255) NOT NULL DEFAULT 'published',
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt` DATETIME(3)  NULL,
  `createdBy` INT          NULL,
  `updatedBy` INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `home_sections_key_locale_key` (`key`, `locale`),
  KEY `home_sections_locale_status_sortOrder_idx` (`locale`, `status`, `sortOrder`),
  KEY `home_sections_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- NewsletterSubscriber
DROP TABLE IF EXISTS `newsletter_subscribers`;
CREATE TABLE `newsletter_subscribers` (
  `id`                INT          NOT NULL AUTO_INCREMENT,
  `email`             VARCHAR(255) NOT NULL,
  `name`              VARCHAR(255) NULL,
  `locale`            VARCHAR(255) NOT NULL DEFAULT 'fr',
  `status`            VARCHAR(255) NOT NULL DEFAULT 'subscribed',
  `source`            VARCHAR(255) NULL,
  `consent`           TINYINT(1)   NOT NULL DEFAULT 0,
  `topics`            JSON         NULL,
  `notes`             TEXT         NULL,
  `token`             VARCHAR(255) NULL,
  `ip`                VARCHAR(255) NULL,
  `userAgent`         TEXT         NULL,
  `subscribedAt`      DATETIME(3)  NULL,
  `unsubscribedAt`    DATETIME(3)  NULL,
  `unsubscribeReason` VARCHAR(255) NULL,
  `unsubscribeNote`   TEXT         NULL,
  `createdAt`         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deletedAt`         DATETIME(3)  NULL,
  `createdBy`         INT          NULL,
  `updatedBy`         INT          NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `newsletter_subscribers_email_key` (`email`),
  KEY `newsletter_subscribers_unsubscribeReason_idx` (`unsubscribeReason`),
  KEY `newsletter_subscribers_status_locale_idx` (`status`, `locale`),
  KEY `newsletter_subscribers_source_idx` (`source`),
  KEY `newsletter_subscribers_deletedAt_idx` (`deletedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
