import { BaseEntity } from '../../../common/crud/interfaces/repository.interface';

/**
 * Une clé accordée à une application tierce (serveur local ou distant).
 *
 * `keyHash` n'est jamais exposé : `BaseCrudService.sanitize` le retire de toute
 * réponse, comme `passwordHash`. La clé en clair n'existe que pendant l'instant
 * où elle est créée ou régénérée — le service la renvoie alors une seule fois.
 */
export interface ApiKeyEntity extends BaseEntity {
  name: string;
  /** Préfixe public (`sk_live_…`) : sert à reconnaître la clé en administration. */
  keyPrefix: string;
  /** SHA-256 hexadécimal de la clé complète. Jamais la clé elle-même. */
  keyHash: string;
  /** Permissions `ressource:action` (ou `*`) accordées à l'application. */
  scopes: string[];
  active: boolean;
  expiresAt?: Date | string | null;
  lastUsedAt?: Date | string | null;
}
