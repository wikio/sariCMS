import { AuditService } from '../../common/audit/audit.service';
import { AppCacheService } from '../../common/cache/cache.service';
import { ICrudRepository } from '../../common/crud/interfaces/repository.interface';
import { HeroEntity } from './entities/hero.entity';
import { HeroService } from './hero.service';

describe('HeroService translation identity', () => {
  it('does not inject a string legacyId into the historical integer field', async () => {
    const create = jest.fn(async (data: Partial<HeroEntity>) => ({ id: 1, ...data }) as HeroEntity);
    const repository = {
      create,
      findOne: jest.fn().mockResolvedValue(null),
      knowsField: jest.fn((field: string) => field === 'legacyId' || field === 'locale'),
    } as unknown as ICrudRepository<HeroEntity>;
    const cache = { delByPrefix: jest.fn() } as unknown as AppCacheService;
    const audit = { record: jest.fn() } as unknown as AuditService;
    const service = new HeroService(repository, cache, audit);

    await service.create({ title: 'Slide principal', locale: 'fr', status: 'draft' });

    expect(create).toHaveBeenCalledWith(expect.not.objectContaining({ legacyId: expect.any(String) }));
  });
});
