import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppCacheService } from '../../common/cache/cache.service';
import { AuditService } from '../../common/audit/audit.service';
import { CAREER_REPOSITORY } from '../../common/constants/tokens';
import { ActorContext, BaseCrudService, CrudServiceOptions } from '../../common/crud/base-crud.service';
import { ICrudRepository } from '../../common/crud/interfaces/repository.interface';
import { slugify } from '../../common/crud/query.util';
import { CareerEntity } from './entities/career.entity';

@Injectable()
export class CareersService extends BaseCrudService<CareerEntity> {
  private readonly careersLogger = new Logger(CareersService.name);
  protected readonly repository: ICrudRepository<CareerEntity>;
  protected readonly options: CrudServiceOptions = {
    resource: 'careers',
    searchFields: ['title', 'location', 'type', 'shortDesc', 'mission'],
    sortableFields: ['createdAt', 'updatedAt', 'title', 'publishedAt'],
    listFields: ['id', 'slug', 'title', 'type', 'location', 'salary', 'status', 'locale'],
    cardFields: ['id', 'slug', 'title', 'type', 'location', 'salary', 'shortDesc', 'image', 'status'],
  };

  constructor(
    @Inject(CAREER_REPOSITORY) repository: ICrudRepository<CareerEntity>,
    cache: AppCacheService,
    audit: AuditService,
  ) {
    super(cache, audit);
    this.repository = repository;
  }

  override async update(id: number, dto: Partial<CareerEntity>, actor?: ActorContext): Promise<unknown> {
    const updated = await super.update(id, dto, actor);
    if (String(dto.status ?? '').trim().toLowerCase() !== 'archived') return updated;

    const localized = updated as CareerEntity;
    const legacyId = String(localized.legacyId ?? '').trim();
    const rootId = localized.parentId ? Number(localized.parentId) : id;
    const siblings = new Map<number, CareerEntity>();
    const knowsParent = this.repository.knowsField?.('parentId') !== false;
    const lookups = [];

    if (legacyId) {
      lookups.push(this.repository.findMany({
        filters: [{ field: 'legacyId', op: 'eq', value: legacyId }],
        limit: 100,
      }));
    }
    if (knowsParent && Number.isFinite(rootId)) {
      lookups.push(this.repository.findMany({
        filters: [{ field: 'parentId', op: 'eq', value: rootId }],
        limit: 100,
      }));
      const root = await this.repository.findById(rootId);
      if (root) siblings.set(root.id, root);
    }
    for (const result of await Promise.all(lookups)) {
      for (const sibling of result.data) siblings.set(sibling.id, sibling);
    }

    const archivedLocales: string[] = [];
    for (const sibling of siblings.values()) {
      if (sibling.id === id || String(sibling.status ?? '').toLowerCase() === 'archived') continue;
      await super.update(sibling.id, { status: 'archived' } as Partial<CareerEntity>, actor);
      archivedLocales.push(String(sibling.locale ?? 'unknown'));
    }
    this.careersLogger.log(
      `archive-translation-sync resource=careers sourceId=${id} rootId=${rootId} legacyId=${legacyId || 'none'} siblings=${siblings.size} updated=${archivedLocales.length} locales=${archivedLocales.join(',') || 'none'}`,
    );
    return updated;
  }

  protected override beforeSave(
    dto: Partial<CareerEntity>,
    op: 'create' | 'update',
    existing?: CareerEntity,
  ): Partial<CareerEntity> {
    const out = { ...dto };
    if (!out.slug && out.title) out.slug = slugify(String(out.title));
    if (op === 'create') {
      out.locale = out.locale || 'fr';
      out.status = out.status || 'draft';
    }
    if (out.status === 'published' && !out.publishedAt && !existing?.publishedAt) {
      out.publishedAt = new Date().toISOString();
    }
    return out;
  }

}
