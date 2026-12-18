import { BadRequestException } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { AppCacheService } from '../../common/cache/cache.service';
import { ICrudRepository } from '../../common/crud/interfaces/repository.interface';
import { ApiKeysService } from './api-keys.service';
import { ApiKeyEntity } from './entities/api-key.entity';

const cache = { delByPrefix: jest.fn(), get: jest.fn(), set: jest.fn(), del: jest.fn() } as unknown as AppCacheService;
const audit = { record: jest.fn() } as unknown as AuditService;

/** Répositoire mémoire : une seule ligne, exactement comme le JSON driver. */
function makeRepo() {
  let row: ApiKeyEntity | null = null;
  return {
    collection: 'api_keys',
    /** Accès direct à la ligne, pour simuler une expiration en base. */
    get row() {
      return row;
    },
    create: jest.fn(async (d: Partial<ApiKeyEntity>) => {
      row = { id: 1, createdAt: new Date(), updatedAt: new Date(), ...d } as ApiKeyEntity;
      return row;
    }),
    update: jest.fn(async (_id: number, d: Partial<ApiKeyEntity>) => {
      row = { ...(row as ApiKeyEntity), ...d } as ApiKeyEntity;
      return row;
    }),
    findById: jest.fn(async () => row),
    findMany: jest.fn(async () => ({
      data: row ? [row] : [],
      meta: { total: row ? 1 : 0, page: 1, limit: 20, totalPages: row ? 1 : 0 },
    })),
    findOne: jest.fn(async (where: Record<string, unknown>) => {
      if (!row) return null;
      const match = Object.entries(where).every(
        ([k, v]) => String((row as unknown as Record<string, unknown>)[k] ?? '') === String(v ?? ''),
      );
      return match ? row : null;
    }),
  };
}

function serviceWith(repo: ReturnType<typeof makeRepo>) {
  return new ApiKeysService(repo as unknown as ICrudRepository<ApiKeyEntity>, cache, audit);
}

describe('ApiKeysService', () => {
  it('returns the clear key once and stores only its hash', async () => {
    const repo = makeRepo();
    const service = serviceWith(repo);

    const created = (await service.create({
      name: 'Site vitrine',
      scopes: ['products:read', 'news:create'],
      expiresInDays: 30,
    } as Partial<ApiKeyEntity>)) as Record<string, unknown>;

    expect(String(created.apiKey)).toMatch(/^sk_live_[0-9a-f]{48}$/);
    expect(created.keyHash).toBeUndefined();
    expect(created.keyPrefix).toBe(String(created.apiKey).slice(0, 16));
    expect(created.expiresAt).toBeTruthy();

    // En base : l'empreinte, jamais la clé.
    const stored = await repo.findOne({ keyHash: ApiKeysService.hashKey(String(created.apiKey)) });
    expect(stored).not.toBeNull();
    expect(stored?.keyHash).not.toBe(created.apiKey);
    // La réponse d'audit ne porte pas non plus l'empreinte.
    const entry = (audit.record as jest.Mock).mock.calls.at(-1)?.[0];
    expect(JSON.stringify(entry?.payload ?? {})).not.toContain('keyHash');
  });

  it('refuses an unknown scope instead of storing it', async () => {
    const service = serviceWith(makeRepo());
    await expect(
      service.create({ name: 'X', scopes: ['products:destroy'] } as Partial<ApiKeyEntity>),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create({ name: 'X', scopes: [] } as Partial<ApiKeyEntity>)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('authenticates a valid key with its scopes as permissions', async () => {
    const repo = makeRepo();
    const service = serviceWith(repo);
    const created = (await service.create({
      name: 'App locale',
      scopes: ['products:read', '*'],
    } as Partial<ApiKeyEntity>)) as Record<string, unknown>;

    const user = await service.authenticate(created.apiKey);
    expect(user).not.toBeNull();
    expect(user?.type).toBe('api_key');
    expect(user?.permissions).toEqual(['products:read', '*']);
    expect(user?.email).toBe(`apikey:${created.keyPrefix}`);
    // Dernière utilisation mesurée.
    expect(repo.update).toHaveBeenCalled();
  });

  it('rejects unknown, revoked and expired keys', async () => {
    const repo = makeRepo();
    const service = serviceWith(repo);

    expect(await service.authenticate('sk_live_deadbeef')).toBeNull();
    expect(await service.authenticate('')).toBeNull();
    expect(await service.authenticate(null)).toBeNull();

    const created = (await service.create({
      name: 'À révoquer',
      scopes: ['news:read'],
    } as Partial<ApiKeyEntity>)) as Record<string, unknown>;

    await service.update(1, { active: false } as Partial<ApiKeyEntity>);
    expect(await service.authenticate(created.apiKey)).toBeNull();

    await service.update(1, { active: true } as Partial<ApiKeyEntity>);
    expect(await service.authenticate(created.apiKey)).not.toBeNull();

    (repo.row as unknown as { expiresAt: Date }).expiresAt = new Date(Date.now() - 1000);
    expect(await service.authenticate(created.apiKey)).toBeNull();
  });

  it('regenerates the key: old value dies, new value returned once', async () => {
    const repo = makeRepo();
    const service = serviceWith(repo);
    const created = (await service.create({
      name: 'À régénérer',
      scopes: ['news:read'],
    } as Partial<ApiKeyEntity>)) as Record<string, unknown>;

    const regenerated = await service.regenerate(1);
    expect(String(regenerated.apiKey)).toMatch(/^sk_live_/);
    expect(regenerated.apiKey).not.toBe(created.apiKey);
    expect(String(regenerated.keyPrefix)).toBe(String(regenerated.apiKey).slice(0, 16));

    expect(await service.authenticate(created.apiKey)).toBeNull();
    expect(await service.authenticate(regenerated.apiKey)).not.toBeNull();
  });

  it('never exposes keyHash or the clear key through the CRUD views', async () => {
    const repo = makeRepo();
    const service = serviceWith(repo);
    const created = (await service.create({
      name: 'Vue',
      scopes: ['news:read'],
    } as Partial<ApiKeyEntity>)) as Record<string, unknown>;

    const block = (await service.findOne(1, 'block')) as Record<string, unknown>;
    const list = (await service.findAll({ view: 'list' } as never)) as { data: Array<Record<string, unknown>> };

    expect(block.keyHash).toBeUndefined();
    expect(block.apiKey).toBeUndefined();
    expect(JSON.stringify(list.data)).not.toContain('keyHash');
    // Le préfixe public s'affiche ; la clé complète, jamais.
    expect(JSON.stringify(list.data)).not.toContain(String(created.apiKey));
  });
});
