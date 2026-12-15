import { AuditService } from '../../common/audit/audit.service';
import { AppCacheService } from '../../common/cache/cache.service';
import { ICrudRepository } from '../../common/crud/interfaces/repository.interface';
import { CareerEntity } from './entities/career.entity';
import { CareersService } from './careers.service';

const cache = { delByPrefix: jest.fn(), get: jest.fn(), set: jest.fn(), del: jest.fn() } as unknown as AppCacheService;
const audit = { record: jest.fn() } as unknown as AuditService;

describe('CareersService', () => {
  it('builds a slug and stamps publishedAt when status=published', async () => {
    const create = jest.fn(async (d: Partial<CareerEntity>) => d as CareerEntity);
    const repo = {
      collection: 'careers',
      create,
      findOne: jest.fn().mockResolvedValue(null),
    } as unknown as ICrudRepository<CareerEntity>;
    const service = new CareersService(repo, cache, audit);
    const created = (await service.create({
      title: 'Technicien Biomédical H/F',
      type: 'CDI',
      status: 'published',
    } as Partial<CareerEntity>)) as CareerEntity;
    expect(created.slug).toBe('technicien-biomedical-h-f');
    expect(created.locale).toBe('fr');
    expect(created.status).toBe('published');
    expect(created.publishedAt).toBeTruthy();
  });

  it('archives linked careers even when legacyId differs but parentId points to the French record', async () => {
    const records = new Map<number, CareerEntity>([
      [1, { id: 1, locale: 'fr', status: 'published', legacyId: 10, title: 'Technicien', slug: 'technicien' } as CareerEntity],
      [2, { id: 2, locale: 'en', status: 'published', legacyId: 10, parentId: 1, title: 'Technician', slug: 'technician' } as CareerEntity],
      [3, { id: 3, locale: 'ar', status: 'published', legacyId: 99, parentId: 1, title: 'Career', slug: 'career' } as CareerEntity],
    ]);
    const findById = jest.fn(async (id: number) => records.get(id) ?? null);
    const update = jest.fn(async (id: number, patch: Partial<CareerEntity>) => {
      const updated = { ...records.get(id)!, ...patch } as CareerEntity;
      records.set(id, updated);
      return updated;
    });
    const findMany = jest.fn(async (query: { filters?: Array<{ field: string; value: unknown }> }) => {
      const filter = query.filters?.[0];
      const data = filter?.field === 'legacyId'
        ? [...records.values()].filter((record) => String(record.legacyId) === String(filter.value))
        : [...records.values()].filter((record) => String(record.parentId) === String(filter?.value));
      return { data, meta: { total: data.length, page: 1, limit: 100, totalPages: 1 } };
    });
    const repo = {
      collection: 'careers',
      findById,
      findOne: jest.fn(async (where: { legacyId?: number; locale?: string }) =>
        [...records.values()].find((record) => record.locale === where.locale && record.legacyId === where.legacyId) ?? null,
      ),
      update,
      findMany,
      knowsField: jest.fn(() => true),
    } as unknown as ICrudRepository<CareerEntity>;
    const service = new CareersService(repo, cache, audit);

    await service.update(1, { status: 'archived' });

    expect(records.get(1)?.status).toBe('archived');
    expect(records.get(2)?.status).toBe('archived');
    expect(records.get(3)?.status).toBe('archived');
  });
});
