import { AuditService } from '../../common/audit/audit.service';
import { AppCacheService } from '../../common/cache/cache.service';
import { ICrudRepository } from '../../common/crud/interfaces/repository.interface';
import { PageEntity } from './entities/page.entity';
import { PagesService } from './pages.service';

const cache = { delByPrefix: jest.fn() } as unknown as AppCacheService;
const audit = { record: jest.fn() } as unknown as AuditService;

describe('PagesService translation metadata', () => {
  it('creates pages with a translation group and marks French as the default locale', async () => {
    const create = jest.fn(
      async (data: Partial<PageEntity>) => ({ id: 7, ...data }) as PageEntity,
    );
    const repository = {
      create,
      findOne: jest.fn().mockResolvedValue(null),
    } as unknown as ICrudRepository<PageEntity>;
    const service = new PagesService(repository, cache, audit);

    const page = (await service.create({
      slug: 'about',
      title: 'À propos',
      kind: 'about',
      locale: 'fr',
    })) as PageEntity;

    expect(page.legacyId).toMatch(/^page-/);
    expect(page.isDefault).toBe(true);
  });

  it('backfills a missing translation group when an existing page is edited', async () => {
    const existing = {
      id: 8,
      slug: 'about',
      locale: 'fr',
      kind: 'about',
      title: 'À propos',
    } as PageEntity;
    const update = jest.fn(async (_id: number, data: Partial<PageEntity>) => ({
      ...existing,
      ...data,
    }));
    const repository = {
      findById: jest.fn().mockResolvedValue(existing),
      findOne: jest.fn().mockResolvedValue(null),
      update,
    } as unknown as ICrudRepository<PageEntity>;
    const service = new PagesService(repository, cache, audit);

    const page = (await service.update(8, {
      title: 'À propos de nous',
    })) as PageEntity;

    expect(page.legacyId).toMatch(/^page-/);
    expect(page.isDefault).toBe(true);
  });

  it('links a newly created localized page to its French page', async () => {
    const create = jest.fn(
      async (data: Partial<PageEntity>) => ({ id: 19, ...data }) as PageEntity,
    );
    const findOne = jest.fn(async (query: Record<string, unknown>) =>
      query.locale === 'fr' && query.legacyId === 'page-group-1'
        ? ({ id: 11, legacyId: 'page-group-1', locale: 'fr' } as PageEntity)
        : null,
    );
    const repository = {
      create,
      findOne,
      knowsField: jest.fn(() => true),
    } as unknown as ICrudRepository<PageEntity>;
    const service = new PagesService(repository, cache, audit);

    const page = (await service.create({
      slug: 'about-us',
      title: 'About us',
      kind: 'about',
      locale: 'en',
      legacyId: 'page-group-1',
      isDefault: false,
    })) as PageEntity;

    expect(page.parentId).toBe(11);
    expect(page.legacyId).toBe('page-group-1');
    expect(page.isDefault).toBe(false);
  });
});
