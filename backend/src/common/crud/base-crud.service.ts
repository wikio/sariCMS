import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AppCacheService } from '../cache/cache.service';
import { AuditService } from '../audit/audit.service';
import { auditDiff, compactAuditPayload } from '../audit/audit-payload';
import { AutocompleteQueryDto, QueryDto, ViewMode } from './dto/query.dto';
import {
  AutocompleteHit,
  BaseEntity,
  ICrudRepository,
  PaginatedResult,
} from './interfaces/repository.interface';
import { queryDtoToOptions } from './query.util';

export interface ActorContext {
  id?: number;
  email?: string;
  ip?: string;
  userAgent?: string;
}

export interface CrudServiceOptions {
  resource: string;
  searchFields: string[];
  sortableFields?: string[];
  uniqueFields?: string[];
  cacheTtl?: number;
  listFields?: string[];
  cardFields?: string[];
  /**
   * La table porte-t-elle une colonne `legacyId` ?
   *
   * `legacyId` relie les versions FR/EN/AR d'une même fiche : il n'a de sens
   * que pour les contenus traduisibles. Les tables techniques (menus, rôles,
   * utilisateurs, permissions…) ne l'ont pas, et le leur envoyer faisait
   * échouer la création sous MySQL/Postgres avec « Unknown argument
   * `legacyId` ». Le défaut `true` reste juste pour les modules de contenu.
   */
  hasLegacyId?: boolean;
}

@Injectable()
export abstract class BaseCrudService<T extends BaseEntity> {
  protected abstract readonly repository: ICrudRepository<T>;
  protected abstract readonly options: CrudServiceOptions;
  private readonly translationLinkLogger = new Logger(BaseCrudService.name);

  constructor(
    protected readonly cache: AppCacheService,
    protected readonly audit: AuditService,
  ) {}

  protected cacheKey(suffix: string): string {
    return `crud:${this.options.resource}:${suffix}`;
  }

  async findAll(query: QueryDto): Promise<PaginatedResult<unknown>> {
    this.assertSortable(query.sortBy);
    const options = queryDtoToOptions(query, this.options.searchFields);
    const result = await this.repository.findMany(options);
    return {
      data: result.data.map((item) => this.toView(item, query.view ?? 'list')),
      meta: result.meta,
    };
  }

  async findOne(id: number, view: ViewMode = 'block', includeDeleted = false): Promise<unknown> {
    const entity = await this.requireById(id, includeDeleted);
    return this.toView(entity, view);
  }

  async create(dto: Partial<T>, actor?: ActorContext): Promise<unknown> {
    await this.assertUniques(dto);
    const now = new Date();
    const prepared = this.withLegacyId(this.beforeSave(dto, 'create'));
    const payload = {
      ...(await this.withParentId(prepared)),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      createdBy: actor?.id ?? null,
      updatedBy: actor?.id ?? null,
    } as Partial<T>;
    const created = await this.repository.create(payload);
    await this.invalidateCache();
    await this.audit.record({
      actorId: actor?.id,
      action: 'create',
      resource: this.options.resource,
      resourceId: created.id,
      payload: this.safeAuditPayload(created),
      ip: actor?.ip,
      userAgent: actor?.userAgent,
    });
    return this.toView(created, 'block');
  }

  async update(id: number, dto: Partial<T>, actor?: ActorContext): Promise<unknown> {
    const existing = await this.requireById(id);
    await this.assertUniques(dto, id);
    const prepared = this.beforeSave(dto, 'update', existing) as Record<string, unknown>;
    const withGroupId = this.withLegacyId({
      ...prepared,
      legacyId: prepared.legacyId ?? existing.legacyId,
    } as unknown as Partial<T>) as Record<string, unknown>;
    const linked = await this.withParentId({
      ...withGroupId,
      locale: withGroupId.locale ?? existing.locale,
    } as unknown as Partial<T>);
    const payload = {
      ...linked,
      updatedAt: new Date(),
      updatedBy: actor?.id ?? existing.updatedBy ?? null,
    } as Partial<T>;
    const updated = await this.repository.update(id, payload);
    await this.invalidateCache();
    await this.audit.record({
      actorId: actor?.id,
      action: 'update',
      resource: this.options.resource,
      resourceId: id,
      payload: this.auditUpdatePayload(existing, dto),
      ip: actor?.ip,
      userAgent: actor?.userAgent,
    });
    return this.toView(updated, 'block');
  }

  async softDelete(id: number, actor?: ActorContext): Promise<unknown> {
    await this.requireById(id);
    const deleted = await this.repository.softDelete(id);
    await this.invalidateCache();
    await this.audit.record({
      actorId: actor?.id,
      action: 'soft_delete',
      resource: this.options.resource,
      resourceId: id,
      ip: actor?.ip,
      userAgent: actor?.userAgent,
    });
    return this.toView(deleted, 'block');
  }

  async restore(id: number, actor?: ActorContext): Promise<unknown> {
    const existing = await this.repository.findById(id, true);
    if (!existing) throw new NotFoundException(`${this.options.resource} not found`);
    if (!existing.deletedAt) {
      throw new BadRequestException('Item is not in the trash');
    }
    const restored = await this.repository.restore(id);
    await this.invalidateCache();
    await this.audit.record({
      actorId: actor?.id,
      action: 'restore',
      resource: this.options.resource,
      resourceId: id,
      ip: actor?.ip,
      userAgent: actor?.userAgent,
    });
    return this.toView(restored, 'block');
  }

  async requestPurge(id: number, actor?: ActorContext): Promise<{ confirm: string; expiresIn: number }> {
    await this.requireById(id, true);
    const token = randomUUID();
    const ttl = Number(process.env.PURGE_CONFIRM_TTL_SECONDS ?? 300);
    await this.cache.set(`purge:${this.options.resource}:${id}`, token, ttl);
    await this.audit.record({
      actorId: actor?.id,
      action: 'purge_requested',
      resource: this.options.resource,
      resourceId: id,
      ip: actor?.ip,
      userAgent: actor?.userAgent,
    });
    return { confirm: token, expiresIn: ttl };
  }

  async confirmPurge(id: number, token: string, actor?: ActorContext): Promise<{ deleted: true }> {
    if (!token) {
      throw new BadRequestException('Confirmation token is required for permanent deletion');
    }
    const expected = await this.cache.get<string>(`purge:${this.options.resource}:${id}`);
    if (!expected || expected !== token) {
      throw new BadRequestException('Invalid or expired confirmation token');
    }
    await this.requireById(id, true);
    await this.repository.hardDelete(id);
    await this.cache.del(`purge:${this.options.resource}:${id}`);
    await this.invalidateCache();
    await this.audit.record({
      actorId: actor?.id,
      action: 'purge',
      resource: this.options.resource,
      resourceId: id,
      ip: actor?.ip,
      userAgent: actor?.userAgent,
    });
    return { deleted: true };
  }

  async purgeExpired(olderThan: Date): Promise<number> {
    const count = await this.repository.purgeExpired(olderThan);
    if (count > 0) await this.invalidateCache();
    return count;
  }

  async autocomplete(query: AutocompleteQueryDto): Promise<AutocompleteHit[]> {
    const field = query.field || this.options.searchFields[0] || 'id';
    if (this.options.searchFields.length && !this.options.searchFields.includes(field) && field !== 'id') {
      throw new BadRequestException(`Field ${field} is not searchable`);
    }
    return this.repository.autocomplete(field, query.q, query.limit ?? 10);
  }

  async trash(query: QueryDto): Promise<PaginatedResult<unknown>> {
    return this.findAll({ ...query, onlyDeleted: true, includeDeleted: true });
  }

  /**
   * Retrouve une fiche publiée par son id, son slug, ou le segment `id-slug`
   * utilisé dans les URLs de la vitrine (`/fr/news/1-nouvelle-gamme`).
   *
   * Le slug complet est essayé en premier : il est le plus spécifique, et un
   * slug commençant par des chiffres resterait sinon inaccessible.
   */
  async findPublishedEntity(idOrSlug: string, locale?: string): Promise<T | null> {
    const key = decodeURIComponent(String(idOrSlug || '')).trim();
    if (!key) return null;

    const bySlug = await this.repository.findOne(
      locale ? { slug: key, locale } : { slug: key },
    );
    if (bySlug) return bySlug;

    // Segment `12-mon-slug` : l'id préfixe, le slug suit (cf. lib/entity-url).
    const head = key.split('-')[0];
    const numeric = /^\d+$/.test(key) ? key : /^\d+$/.test(head) ? head : '';
    if (numeric) {
      // Les URLs de traduction portent l'ID de la fiche par défaut. Chercher
      // d'abord sa contrepartie dans la langue demandée, repérée par parentId.
      if (locale && this.repository.knowsField?.('parentId') !== false) {
        const translated = await this.repository.findOne({ parentId: Number(numeric), locale });
        if (translated) return translated;
      }

      const byId = await this.repository.findById(Number(numeric));
      // Si l'ID correspond à la fiche racine, ou si le slug traduit est absent,
      // le contrôleur de langue pourra valider ensuite la locale exacte.
      if (byId) return byId;
    }

    // Dernier recours : la partie slug du segment (URL dont l'id a changé).
    if (numeric && key.length > numeric.length + 1) {
      const tail = key.slice(numeric.length + 1);
      const byTail = await this.repository.findOne(
        locale ? { slug: tail, locale } : { slug: tail },
      );
      if (byTail) return byTail;
    }
    return null;
  }

  /**
   * Fiche publiée exposée à la vitrine, ou `null` si elle n'est pas visible.
   *
   * Accepte l'id, le slug ou le segment `id-slug` des URLs publiques.
   */
  async findPublished(idOrSlug: string, locale?: string): Promise<unknown | null> {
    const entity = await this.findPublishedEntity(idOrSlug, locale);
    if (!entity || entity.status !== 'published') return null;
    if (locale && entity.locale && entity.locale !== locale) return null;
    return this.toView(entity, 'block');
  }

  /**
   * Versions linguistiques d'une fiche, reliées par `legacyId`.
   *
   * C'est ce qui permet au sélecteur de langue de retrouver les fiches sœurs
   * par legacyId. Les URLs gardent l'ID de la fiche par défaut :
   * `/fr/news/1-slug-fr` → `/ar/news/1-slug-ar`; le `parentId` de chaque
   * traduction permet à l'API de résoudre cet identifiant dans la bonne langue.
   *
   * Une fiche sans `legacyId` n'a pas de groupe de traductions : elle se
   * renvoie elle-même, ce qui laisse l'appelant retomber sur son repli.
   */
  async findTranslations(idOrSlug: string): Promise<unknown[]> {
    const source = await this.findPublishedEntity(idOrSlug);
    if (!source) return [];

    const legacyId = source.legacyId != null ? String(source.legacyId) : '';
    if (!legacyId) return [this.toView(source, 'block')];

    const { data } = await this.repository.findMany({
      filters: [
        { field: 'legacyId', op: 'eq', value: legacyId },
        { field: 'status', op: 'eq', value: 'published' },
      ],
      limit: 20,
    });

    // La fiche source peut être un brouillon : on la garde pour que l'appelant
    // dispose toujours d'au moins un résultat.
    const rows = data.length ? data : [source];
    return rows.map((row) => this.toView(row, 'block'));
  }

  /**
   * Champs toujours exposés, quelle que soit la vue.
   *
   * `legacyId` relie les versions linguistiques d'une même fiche, `locale`
   * indique laquelle on tient, et `parentId` fournit l'ID canonique de route.
   * Les vues « list » / « card » les filtraient :
   * la vitrine recevait donc des listes sans legacyId, et le sélecteur de
   * langue ne pouvait plus rapprocher la fiche FR de son équivalent AR/EN —
   * il retombait sur l'id courant, qui désigne une autre fiche dans la langue
   * cible. Ces clés sont de la plomberie de routage, jamais des données
   * sensibles : on les conserve systématiquement.
   */
  private static readonly ROUTING_FIELDS = ['id', 'legacyId', 'locale', 'slug', 'parentId'];

  protected toView(entity: T, view: ViewMode): unknown {
    const clone = this.sanitize(entity);
    if (view === 'block') return clone;
    const fields =
      view === 'card'
        ? this.options.cardFields ?? this.options.listFields
        : this.options.listFields;
    if (!fields?.length) return clone;
    const picked: Record<string, unknown> = {};
    for (const field of [...BaseCrudService.ROUTING_FIELDS, ...fields]) {
      if (field in clone && !(field in picked)) picked[field] = clone[field];
    }
    return picked;
  }

  protected sanitize(entity: T): Record<string, unknown> {
    const clone = { ...entity } as Record<string, unknown>;
    delete clone.passwordHash;
    delete clone.totpSecret;
    delete clone.partnerKey;
    // Empreinte des clés d'API : la valeur en clair n'existe qu'à la création
    // ou à la régénération, jamais dans une réponse.
    delete clone.keyHash;
    return clone;
  }

  protected beforeSave(dto: Partial<T>, _op: 'create' | 'update', _existing?: T): Partial<T> {
    return { ...dto };
  }

  /**
   * Garantit un `legacyId` à la création et au premier enregistrement d'une
   * ancienne fiche qui n'en a pas encore : c'est la clé qui relie FR / EN / AR.
   *
   * Fournir explicitement le `legacyId` d'une fiche existante crée sa
   * traduction ; sinon un nouveau groupe démarre. Les modules qui gèrent déjà
   * leur `legacyId` dans `beforeSave` ne sont pas affectés, la valeur présente
   * étant conservée.
   */
  protected withLegacyId(dto: Partial<T>): Partial<T> {
    // Table sans colonne `legacyId` : ne rien injecter, sinon Prisma rejette
    // l'argument inconnu et la création répond 500. Le drapeau du service est la
    // déclaration d'intention ; quand le magasin répond, lui, on ne lui demande
    // pas la permission deux fois — et une valeur déjà présente est retirée, parce
    // qu'elle n'a nulle part où être stockée.
    if (this.options.hasLegacyId === false) return this.withoutLegacyId(dto);
    if (this.rejectsLegacyId()) return this.withoutLegacyId(dto);
    if (dto.legacyId) return dto;
    const prefix = this.options.resource.slice(0, 4).replace(/[^a-z0-9]/gi, '') || 'ent';
    return {
      ...dto,
      legacyId: `${prefix}-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
    };
  }

  /**
   * Pour une nouvelle fiche traduite, rattache automatiquement parentId à la
   * fiche FR du même legacyId. L'ID de ligne reste indépendant; parentId devient
   * la clé stable utilisée pour fabriquer les URL localisées.
   */
  private async withParentId(dto: Partial<T>): Promise<Partial<T>> {
    const data = dto as Record<string, unknown>;
    const legacyId = data.legacyId == null ? '' : String(data.legacyId);
    const locale = String(data.locale ?? 'fr').toLowerCase();
    const knowsField = this.repository.knowsField?.bind(this.repository);
    if (knowsField && (!knowsField('legacyId') || !knowsField('locale') || !knowsField('parentId'))) {
      return dto;
    }
    if (!legacyId || locale === 'fr') return dto;

    const defaultRecord = await this.repository.findOne({ legacyId, locale: 'fr' });
    if (!defaultRecord) {
      this.translationLinkLogger.warn(
        `translation-link unresolved resource=${this.options.resource} locale=${locale} legacyId=${legacyId} reason=french-parent-not-found`,
      );
      return dto;
    }

    const suppliedParentId = data.parentId == null ? null : Number(data.parentId);
    if (suppliedParentId !== defaultRecord.id) {
      if (suppliedParentId !== null) {
        this.translationLinkLogger.warn(
          `translation-link corrected resource=${this.options.resource} locale=${locale} legacyId=${legacyId} suppliedParentId=${suppliedParentId} canonicalParentId=${defaultRecord.id}`,
        );
      } else {
        this.translationLinkLogger.log(
          `translation-link created resource=${this.options.resource} locale=${locale} legacyId=${legacyId} parentId=${defaultRecord.id}`,
        );
      }
      return { ...dto, parentId: defaultRecord.id };
    }

    return dto;
  }

  /**
   * Le magasin connaît-il la colonne ? Un magasin muet — un document JSON, qui
   * accepte n'importe quelle clé — laisse passer : seule une réponse explicite
   * « non » arrête l'injection.
   */
  private rejectsLegacyId(): boolean {
    const repository = this.repository;
    return repository.knowsField ? repository.knowsField('legacyId') === false : false;
  }

  /**
   * Retire un `legacyId` que le modèle ne peut pas stocker. La valeur peut venir du
   * client — une fiche reprise avec son lien de traduction, un lot rejoué — et
   * l'écarter vaut mieux que de perdre la ligne : le lien, lui, n'a nulle part où
   * vivre tant que la colonne n'existe pas.
   */
  private withoutLegacyId(dto: Partial<T>): Partial<T> {
    if (dto.legacyId === undefined) return dto;
    const rest: Record<string, unknown> = { ...dto };
    delete rest.legacyId;
    return rest as Partial<T>;
  }

  /**
   * Payload destinée à `audit_logs` : secrets retirés, valeurs bornées.
   * La logique vit dans `common/audit/audit-payload.ts` pour rester testable
   * sans base de données.
   */
  protected safeAuditPayload(data: unknown): Record<string, unknown> | undefined {
    return compactAuditPayload(data);
  }

  /**
   * Sur une mise à jour, seuls les champs réellement modifiés sont journalisés.
   * Sans ça, un `PUT` renvoyait tout le DTO — corps HTML compris — pour une
   * simple correction de titre, et la table d'audit enflait d'autant.
   */
  protected auditUpdatePayload(before: unknown, after: unknown): Record<string, unknown> | undefined {
    return this.safeAuditPayload(auditDiff(before, after));
  }

  protected async requireById(id: number, includeDeleted = false): Promise<T> {
    const entity = await this.repository.findById(id, includeDeleted);
    if (!entity) throw new NotFoundException(`${this.options.resource} not found`);
    return entity;
  }

  protected async assertUniques(dto: Partial<T>, excludeId?: number): Promise<void> {
    const fields = this.options.uniqueFields ?? [];
    for (const field of fields) {
      const value = (dto as Record<string, unknown>)[field];
      if (value === undefined || value === null || value === '') continue;
      const existing = await this.repository.findOne({ [field]: value }, true);
      if (existing && existing.id !== excludeId) {
        throw new ConflictException(`${field} already in use`);
      }
    }
  }

  protected assertSortable(sortBy?: string): void {
    if (!sortBy) return;
    const allowed = this.options.sortableFields ?? [
      'createdAt',
      'updatedAt',
      'id',
      ...this.options.searchFields,
    ];
    if (!allowed.includes(sortBy)) {
      throw new BadRequestException(`Cannot sort by ${sortBy}`);
    }
  }

  protected async invalidateCache(): Promise<void> {
    await this.cache.delByPrefix(`crud:${this.options.resource}:`);
  }
}
