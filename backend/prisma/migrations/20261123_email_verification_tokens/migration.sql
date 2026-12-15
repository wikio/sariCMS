-- Durable, one-time tokens for confirming public account email addresses.
-- Token plaintext is never stored; only its SHA-256 hash is persisted.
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
