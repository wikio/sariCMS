import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { randomBytes, createHash } from 'crypto';
import { AuditService } from '../../common/audit/audit.service';
import { AppCacheService } from '../../common/cache/cache.service';
import { API_KEY_REPOSITORY } from '../../common/constants/tokens';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ActorContext, BaseCrudService, CrudServiceOptions } from '../../common/crud/base-crud.service';
import { ICrudRepository } from '../../common/crud/interfaces/repository.interface';
import { ApiKeyEntity } from './entities/api-key.entity';

/** Catalogue des permissions : c'est lui qui valide les scopes des clés. */
import { ALL_PERMISSIONS as KNOWN_PERMISSIONS } from '../../common/constants/permissions';

const KEY_PREFIX = 'sk_live_';
/** Longueur maximale d'une clé reçue : au-delà, c'est du bruit, pas une clé. */
const MAX_KEY_LENGTH = 200;
/** `lastUsedAt` est rafraîchi au plus une fois par minute et par clé. */
const LAST_USED_THROTTLE_MS = 60_000;

/** Scopes valides : `*` ou une permission déclarée au catalogue. */
function isKnownScope(scope: string): boolean {
  return scope === '*' || KNOWN_PERMISSIONS.includes(scope as (typeof KNOWN_PERMISSIONS)[number]);
}

/** Écriture (create/update) : refuse un scope inconnu plutôt que de l'ignorer. */
function assertScopes(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [];
  const out: string[] = [];
  for (const raw of list) {
    const scope = String(raw ?? '').trim();
    if (!scope) continue;
    if (!isKnownScope(scope)) {
      throw new BadRequestException(`Scope inconnu : « ${scope} » (format attendu : ressource:action ou *)`);
    }
    if (!out.includes(scope)) out.push(scope);
  }
  if (!out.length) throw new BadRequestException('Au moins un scope est requis');
  return out;
}

/** Lecture (authentification) : filtre au lieu de refuser, une donnée
 *  altérée en base ne doit pas faire tomber chaque requête de la clé. */
function sanitizeScopes(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [];
  return list.map((s) => String(s ?? '').trim()).filter((s) => s && isKnownScope(s));
}

@Injectable()
export class ApiKeysService extends BaseCrudService<ApiKeyEntity> {
  protected readonly repository: ICrudRepository<ApiKeyEntity>;
  protected readonly options: CrudServiceOptions = {
    resource: 'apiKeys',
    // Table technique : pas de colonne legacyId (cf. BaseCrudService).
    hasLegacyId: false,
    searchFields: ['name', 'keyPrefix'],
    sortableFields: ['createdAt', 'updatedAt', 'lastUsedAt', 'name'],
    listFields: ['id', 'name', 'keyPrefix', 'scopes', 'active', 'expiresAt', 'lastUsedAt', 'createdAt'],
    cardFields: ['id', 'name', 'keyPrefix', 'active', 'expiresAt', 'lastUsedAt'],
  };

  constructor(
    @Inject(API_KEY_REPOSITORY) repository: ICrudRepository<ApiKeyEntity>,
    cache: AppCacheService,
    audit: AuditService,
  ) {
    super(cache, audit);
    this.repository = repository;
  }

  /** Clé en clair : aléatoire 192 bits, affichable uniquement à ce moment-là. */
  static generateRawKey(): string {
    return `${KEY_PREFIX}${randomBytes(24).toString('hex')}`;
  }

  /** SHA-256 de la clé complète : comparer des hachages évite toute fuite par timing. */
  static hashKey(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  protected override beforeSave(
    dto: Partial<ApiKeyEntity>,
    op: 'create' | 'update',
    _existing?: ApiKeyEntity,
  ): Partial<ApiKeyEntity> {
    const out = { ...dto } as Record<string, unknown>;
    // Champ de formulaire, jamais stocké : converti en expiresAt par create().
    delete out.expiresInDays;
    if (typeof out.name === 'string') out.name = out.name.trim();
    if (out.scopes !== undefined) out.scopes = assertScopes(out.scopes);
    if (out.expiresAt === '') out.expiresAt = null;
    if (op === 'create') {
      out.active = out.active ?? true;
      if (!out.keyHash || !out.keyPrefix) {
        throw new BadRequestException('Clé manquante : la création passe par ApiKeysService.create()');
      }
    }
    return out as Partial<ApiKeyEntity>;
  }

  /**
   * Crée la clé et renvoie la valeur en clair **une seule fois** : ensuite,
   * seul `keyHash` subsiste en base. `apiKey` est le seul champ que la réponse
   * ajoute à la vue standard — il ne réapparaît jamais à la lecture.
   */
  override async create(dto: Partial<ApiKeyEntity>, actor?: ActorContext): Promise<unknown> {
    const raw = ApiKeysService.generateRawKey();
    const payload: Partial<ApiKeyEntity> & { expiresInDays?: number } = {
      ...dto,
      keyPrefix: raw.slice(0, KEY_PREFIX.length + 8),
      keyHash: ApiKeysService.hashKey(raw),
    };
    const days = Number(payload.expiresInDays);
    if (Number.isFinite(days) && days > 0) {
      payload.expiresAt = new Date(Date.now() + days * 86_400_000);
    }
    delete payload.expiresInDays;
    const view = (await super.create(payload, actor)) as Record<string, unknown>;
    return { ...view, apiKey: raw };
  }

  /**
   * Remplace la clé : l'ancienne valeur cesse immédiatement de fonctionner.
   * La nouvelle n'est renvoyée qu'ici, jamais relue ensuite.
   */
  async regenerate(id: number, actor?: ActorContext): Promise<Record<string, unknown>> {
    const existing = await this.requireById(id);
    const raw = ApiKeysService.generateRawKey();
    const updated = await this.repository.update(id, {
      keyPrefix: raw.slice(0, KEY_PREFIX.length + 8),
      keyHash: ApiKeysService.hashKey(raw),
      updatedAt: new Date(),
    });
    await this.invalidateCache();
    await this.audit.record({
      actorId: actor?.id,
      action: 'update',
      resource: this.options.resource,
      resourceId: existing.id,
      payload: { keyRegenerated: true, keyPrefix: updated.keyPrefix },
      ip: actor?.ip,
      userAgent: actor?.userAgent,
    });
    return {
      id: updated.id,
      name: updated.name,
      keyPrefix: updated.keyPrefix,
      active: updated.active,
      apiKey: raw,
    };
  }

  /**
   * Authentifie une requête portant l'en-tête `x-api-key`.
   *
   * @param given valeur brute reçue — jamais journalisée
   * @returns l'utilisateur synthétique dont `permissions` vaut les scopes de la
   *          clé, ou null (clé inconnue, révoquée ou expirée). Le garde en fait
   *          un 401 : échouer bruyamment vaut mieux qu'un anonymat silencieux.
   */
  async authenticate(given: unknown): Promise<AuthUser | null> {
    const raw = typeof given === 'string' ? given.trim() : '';
    if (!raw || raw.length > MAX_KEY_LENGTH) return null;

    const row = await this.repository.findOne({ keyHash: ApiKeysService.hashKey(raw) });
    if (!row) return null;
    // `active` est un booléen en base, mais un JSON relu après un import peut
    // le livrer sous forme de chaîne ou de 0/1 : on écarte tout faux explicite.
    const active = row.active as unknown;
    if (active === false || active === 'false' || active === 0) return null;
    if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) return null;

    // Dernière utilisation : au plus une écriture par minute — un compteur à
    // chaque requête coûterait plus cher que ce qu'il apporte.
    const last = row.lastUsedAt ? new Date(row.lastUsedAt).getTime() : 0;
    if (Date.now() - last > LAST_USED_THROTTLE_MS) {
      try {
        await this.repository.update(row.id, { lastUsedAt: new Date() });
      } catch {
        // Mesure best-effort : une écriture ratée ne doit pas bloquer l'appel.
      }
    }

    return {
      id: row.id,
      email: `apikey:${row.keyPrefix}`,
      type: 'api_key',
      permissions: sanitizeScopes(row.scopes),
    };
  }
}
