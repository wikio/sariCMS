import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AppCacheService } from '../../common/cache/cache.service';
import { AuditService } from '../../common/audit/audit.service';
import { PAGE_REPOSITORY } from '../../common/constants/tokens';
import { ActorContext, BaseCrudService, CrudServiceOptions } from '../../common/crud/base-crud.service';
import { ICrudRepository } from '../../common/crud/interfaces/repository.interface';
import { slugify } from '../../common/crud/query.util';
import { PageEntity } from './entities/page.entity';

@Injectable()
export class PagesService extends BaseCrudService<PageEntity> {
  private readonly pagesLogger = new Logger(PagesService.name);
  protected readonly repository: ICrudRepository<PageEntity>;
  protected readonly options: CrudServiceOptions = {
    resource: 'pages',
    // Les pages traduites partagent un legacyId, comme les autres fiches de contenu.
    searchFields: ['title', 'slug', 'subtitle', 'category', 'content'],
    sortableFields: ['createdAt', 'updatedAt', 'title', 'sortOrder', 'publishedAt', 'kind'],
    listFields: [
      'id', 'slug', 'locale', 'kind', 'subtype', 'title', 'legacyId', 'parentId', 'isDefault', 'status', 'updatedAt',
    ],
    cardFields: [
      'id',
      'slug',
      'locale',
      'kind',
      'subtype',
      'title',
      'legacyId',
      'parentId',
      'isDefault',
      'subtitle',
      'category',
      'media',
      'status',
      'updatedAt',
    ],
  };

  constructor(
    @Inject(PAGE_REPOSITORY) repository: ICrudRepository<PageEntity>,
    cache: AppCacheService,
    audit: AuditService,
  ) {
    super(cache, audit);
    this.repository = repository;
  }

  protected override beforeSave(
    dto: Partial<PageEntity>,
    op: 'create' | 'update',
    existing?: PageEntity,
  ): Partial<PageEntity> {
    const out = { ...dto };
    if (!out.slug && out.title) out.slug = slugify(String(out.title));
    if (op === 'create') {
      out.locale = out.locale || 'fr';
      out.subtype = out.subtype || 'simple';
      out.status = out.status || 'draft';
    }
    out.isDefault ??= existing?.isDefault ?? (out.locale ?? existing?.locale) === 'fr';
    if (!out.legacyId && op === 'update') {
      out.legacyId = existing?.legacyId || `page-${randomUUID()}`;
    }
    if (out.status === 'published' && !out.publishedAt && !existing?.publishedAt) {
      out.publishedAt = new Date().toISOString();
    }
    return out;
  }

  override async create(dto: Partial<PageEntity>, actor?: ActorContext): Promise<unknown> {
    try {
      return await super.create(dto, actor);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const code = (error as { code?: unknown } | null)?.code;
      if (code === 'P2002' || message.includes('pages_slug_locale_key')) {
        const slug = String(dto.slug ?? '');
        const locale = String(dto.locale ?? 'fr');
        try {
          const existing = slug ? await this.repository.findOne({ slug, locale }, true) : null;
          this.pagesLogger.error(
            `page-create unique-conflict slug=${slug || 'none'} locale=${locale} kind=${String(dto.kind ?? 'unknown')} existingId=${String(existing?.id ?? 'none')} existingKind=${String(existing?.kind ?? 'none')} existingStatus=${String(existing?.status ?? 'none')} existingDeleted=${String(existing?.deletedAt ?? 'none')} existingLegacyId=${String(existing?.legacyId ?? 'none')} existingParentId=${String(existing?.parentId ?? 'none')}`,
          );
        } catch (diagnosticError) {
          this.pagesLogger.error(
            `page-create unique-conflict diagnostics-failed slug=${slug || 'none'} locale=${locale} error=${diagnosticError instanceof Error ? diagnosticError.message : String(diagnosticError)}`,
          );
        }
      }
      throw error;
    }
  }

  async logEmptyPublicLocale(locale: string): Promise<void> {
    try {
      const [published, draft, archived, activeTotal, totalIncludingDeleted] = await Promise.all([
        this.repository.count({ locale, status: 'published' }),
        this.repository.count({ locale, status: 'draft' }),
        this.repository.count({ locale, status: 'archived' }),
        this.repository.count({ locale }),
        this.repository.count({ locale }, true),
      ]);
      this.pagesLogger.warn(
        `public-pages empty locale=${locale} published=${published} draft=${draft} archived=${archived} active=${activeTotal} includingDeleted=${totalIncludingDeleted}`,
      );
    } catch (error) {
      this.pagesLogger.error(
        `public-pages diagnostics failed locale=${locale} error=${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async findPublishedBySlug(slug: string, locale = 'fr') {
    const page = await this.repository.findOne({ slug, locale });
    if (!page || page.status !== 'published') return null;
    return this.toView(page, 'block');
  }
}
