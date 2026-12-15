import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AppCacheService } from '../cache/cache.service';
import { BaseCrudService, CrudServiceOptions } from './base-crud.service';
import {
  AutocompleteHit,
  BaseEntity,
  ICrudRepository,
  PaginatedResult,
  QueryOptions,
} from './interfaces/repository.interface';
import { QueryDto } from './dto/query.dto';

interface Item extends BaseEntity {
  title: string;
  status: string;
  passwordHash?: string;
}

class MemoryRepo implements ICrudRepository<Item> {
  readonly collection = 'items';
  items: Item[] = [];
  private seq = 0;

  async findMany(options: QueryOptions): Promise<PaginatedResult<Item>> {
    let rows = this.items.filter((i) => (options.onlyDeleted ? i.deletedAt : !i.deletedAt));
    if (options.search) {
      rows = rows.filter((i) => i.title.toLowerCase().includes(options.search!.toLowerCase()));
    }
    const total = rows.length;
    const page = options.page ?? 1;
    const limit = options.limit ?? 20;
    return {
      data: rows.slice((page - 1) * limit, page * limit),
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }
  async findById(id: number, includeDeleted = false): Promise<Item | null> {
    const hit = this.items.find((i) => i.id === id) ?? null;
    if (hit?.deletedAt && !includeDeleted) return null;
    return hit;
  }
  async findOne(where: Record<string, unknown>): Promise<Item | null> {
    return (
      this.items.find((i) => Object.entries(where).every(([k, v]) => (i as any)[k] === v)) ?? null
    );
  }
  async create(data: Partial<Item>): Promise<Item> {
    const now = new Date().toISOString();
    const item = {
      ...data,
      id: (data as { id?: number }).id ?? ++this.seq,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    } as Item;
    this.items.push(item);
    return item;
  }
  async update(id: number, data: Partial<Item>): Promise<Item> {
    const idx = this.items.findIndex((i) => i.id === id);
    this.items[idx] = { ...this.items[idx], ...data };
    return this.items[idx];
  }
  async softDelete(id: number): Promise<Item> {
    return this.update(id, { deletedAt: new Date().toISOString() });
  }
  async restore(id: number): Promise<Item> {
    return this.update(id, { deletedAt: null });
  }
  async hardDelete(id: number): Promise<void> {
    this.items = this.items.filter((i) => i.id !== id);
  }
  async purgeExpired(olderThan: Date): Promise<number> {
    const before = this.items.length;
    this.items = this.items.filter((i) => !i.deletedAt || new Date(String(i.deletedAt)) > olderThan);
    return before - this.items.length;
  }
  async deleteOlderThan(field: string, cutoff: Date): Promise<number> {
    const before = this.items.length;
    this.items = this.items.filter((i) => {
      const raw = (i as unknown as Record<string, unknown>)[field];
      const at = raw === undefined || raw === null ? null : new Date(String(raw));
      return !(at && !Number.isNaN(at.getTime()) && at < cutoff);
    });
    return before - this.items.length;
  }
  async count(): Promise<number> {
    return this.items.filter((i) => !i.deletedAt).length;
  }
  async autocomplete(field: string, q: string, limit: number): Promise<AutocompleteHit[]> {
    return this.items
      .filter((i) => String((i as any)[field] ?? '').toLowerCase().includes(q.toLowerCase()))
      .slice(0, limit)
      .map((i) => ({ id: String(i.id), value: String((i as any)[field]) }));
  }
}

class TestService extends BaseCrudService<Item> {
  protected readonly repository: ICrudRepository<Item>;
  protected readonly options: CrudServiceOptions = {
    resource: 'items',
    searchFields: ['title'],
    sortableFields: ['createdAt', 'title'],
    uniqueFields: ['title'],
    listFields: ['id', 'title', 'status'],
    cardFields: ['id', 'title', 'status', 'createdAt'],
  };

  constructor(repo: ICrudRepository<Item>, cache: AppCacheService, audit: AuditService) {
    super(cache, audit);
    this.repository = repo;
  }
}

function mockCache(): AppCacheService {
  const store = new Map<string, unknown>();
  return {
    get: async (k: string) => store.get(k),
    set: async (k: string, v: unknown) => {
      store.set(k, v);
    },
    del: async (k: string) => {
      store.delete(k);
    },
    delByPrefix: async (prefix: string) => {
      for (const k of [...store.keys()]) if (k.includes(prefix)) store.delete(k);
    },
  } as unknown as AppCacheService;
}

function mockAudit(): AuditService {
  return { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
}

describe('BaseCrudService', () => {
  let repo: MemoryRepo;
  let service: TestService;

  beforeEach(() => {
    repo = new MemoryRepo();
    service = new TestService(repo, mockCache(), mockAudit());
  });

  it('creates, lists (view=list) and hides secrets', async () => {
    const created = (await service.create({
      title: 'Hello',
      status: 'draft',
      passwordHash: 'secret',
    } as Partial<Item>)) as Record<string, unknown>;
    expect(created.id).toBeDefined();
    expect(created.passwordHash).toBeUndefined();

    const page = await service.findAll({ page: 1, limit: 10, view: 'list' } as QueryDto);
    expect(page.meta.total).toBe(1);
    expect(page.data[0]).toEqual(
      expect.objectContaining({ title: 'Hello', status: 'draft' }),
    );
    expect((page.data[0] as any).passwordHash).toBeUndefined();
  });

  it('paginates search results', async () => {
    for (let i = 0; i < 5; i++) {
      await service.create({ title: `Item ${i}`, status: 'ok' } as Partial<Item>);
    }
    const page = await service.findAll({ page: 2, limit: 2, search: 'Item' } as QueryDto);
    expect(page.meta.total).toBe(5);
    expect(page.meta.totalPages).toBe(3);
    expect(page.data).toHaveLength(2);
  });

  it('soft-deletes, lists trash, restores', async () => {
    const created = (await service.create({ title: 'X', status: 'ok' } as Partial<Item>)) as Item;
    await service.softDelete(created.id);
    await expect(service.findOne(created.id)).rejects.toBeInstanceOf(NotFoundException);

    const trash = await service.trash({ page: 1, limit: 10 } as QueryDto);
    expect(trash.meta.total).toBe(1);

    const restored = (await service.restore(created.id)) as Item;
    expect(restored.deletedAt).toBeNull();
  });

  it('requires a confirmation token before purge', async () => {
    const created = (await service.create({ title: 'Y', status: 'ok' } as Partial<Item>)) as Item;
    await expect(service.confirmPurge(created.id, 'nope')).rejects.toBeInstanceOf(BadRequestException);

    const { confirm } = await service.requestPurge(created.id);
    const res = await service.confirmPurge(created.id, confirm);
    expect(res.deleted).toBe(true);
    expect(repo.items.find((i) => i.id === created.id)).toBeUndefined();
  });

  it('rejects unknown sort fields and duplicate unique values', async () => {
    await service.create({ title: 'Unique', status: 'ok' } as Partial<Item>);
    await expect(
      service.create({ title: 'Unique', status: 'ok' } as Partial<Item>),
    ).rejects.toThrow(/already in use/);
    await expect(service.findAll({ sortBy: 'hack' } as QueryDto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('projects card vs block views', async () => {
    const created = (await service.create({ title: 'V', status: 'ok' } as Partial<Item>)) as Item;
    const card = (await service.findOne(created.id, 'card')) as Record<string, unknown>;
    const block = (await service.findOne(created.id, 'block')) as Record<string, unknown>;
    expect(card.title).toBe('V');
    expect(block.id).toBe(created.id);
    // `legacyId` s'ajoute aux champs projetés : c'est une clé de routage
    // conservée dans toutes les vues pour que le sélecteur de langue puisse
    // relier les versions linguistiques d'une même fiche.
    expect(Object.keys(card).sort()).toEqual(
      ['createdAt', 'id', 'legacyId', 'status', 'title'].sort(),
    );
  });

  it('rattache parentId à la fiche française quand une traduction est créée', async () => {
    const original = (await service.create({
      title: 'Original',
      status: 'ok',
      legacyId: 'news-1',
      locale: 'fr',
    } as Partial<Item>)) as Item;
    const translated = (await service.create({
      title: 'Translation',
      status: 'ok',
      legacyId: 'news-1',
      locale: 'en',
    } as Partial<Item>)) as Item & { parentId?: number };

    expect(translated.id).not.toBe(original.id);
    expect(translated.parentId).toBe(original.id);
  });

  it('rattrape un legacyId manquant sur une fiche source et lie ensuite sa traduction', async () => {
    const source = (await service.create({
      title: 'Source historique',
      status: 'ok',
      locale: 'fr',
    } as Partial<Item>)) as Item;
    delete (repo.items[0] as Record<string, unknown>).legacyId;

    const repaired = (await service.update(source.id, { title: 'Source corrigée' } as Partial<Item>)) as Item;
    expect(repaired.legacyId).toBeTruthy();

    const translated = (await service.create({
      title: 'Translated source',
      status: 'ok',
      locale: 'en',
      legacyId: repaired.legacyId,
    } as Partial<Item>)) as Item & { parentId?: number };
    expect(translated.parentId).toBe(source.id);
  });

  it('répare parentId lors de la mise à jour d’une traduction existante', async () => {
    const original = (await service.create({
      title: 'Original',
      status: 'ok',
      legacyId: 'update-link-1',
      locale: 'fr',
    } as Partial<Item>)) as Item;
    const translated = (await service.create({
      title: 'Translated',
      status: 'ok',
      legacyId: 'update-link-1',
      locale: 'en',
    } as Partial<Item>)) as Item & { parentId?: number };
    delete (repo.items.find((item) => item.id === translated.id) as Record<string, unknown>).parentId;

    const repaired = (await service.update(translated.id, { title: 'Translated updated' } as Partial<Item>)) as Item & { parentId?: number };
    expect(repaired.parentId).toBe(original.id);
  });

  it('conserve les clés de routage (legacyId, locale) dans les vues list/card', async () => {
    const created = (await service.create({
      title: 'Traduisible',
      status: 'ok',
      legacyId: 'grp-1',
      locale: 'fr',
    } as Partial<Item>)) as Item;

    const card = (await service.findOne(created.id, 'card')) as Record<string, unknown>;
    // Sans ces clés, la vitrine ne peut pas retrouver la fiche équivalente
    // dans la langue cible et retombe sur l'id courant (mauvaise fiche/404).
    expect(card.legacyId).toBe('grp-1');
    expect(card.locale).toBe('fr');
  });

  it('autocompletes on allowed fields only', async () => {
    await service.create({ title: 'Alpha', status: 'ok' } as Partial<Item>);
    const hits = await service.autocomplete({ q: 'alp', field: 'title', limit: 5 });
    expect(hits).toHaveLength(1);
    await expect(service.autocomplete({ q: 'x', field: 'passwordHash', limit: 5 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

/**
 * Le `legacyId` que le modèle ne veut pas.
 *
 * Le service en dote chaque fiche créée, parce que c'est le lien entre les
 * versions FR / EN / AR d'une même ressource. Mais toutes les tables ne sont pas
 * traduites — une candidature, un message reçu, une ligne de journal — et celles-là
 * n'ont pas la colonne : Prisma refuse l'argument et la création répond 500. Le
 * drapeau `hasLegacyId` le déclare, et le magasin peut le confirmer lui-même ; dans
 * les deux cas, un `legacyId` fourni par le client est retiré plutôt que perdu.
 */
describe('BaseCrudService — legacyId selon le modèle', () => {
  /** Un dépôt à colonnes étroites, comme l'adaptateur Prisma : il sait ce qu'il a. */
  class SchemaRepo extends MemoryRepo {
    constructor(private readonly columns: string[]) {
      super();
    }
    knowsField(name: string): boolean {
      return this.columns.includes(name);
    }
  }

  const NARROW = ['id', 'title', 'status', 'locale', 'createdAt', 'updatedAt', 'deletedAt', 'createdBy', 'updatedBy'];
  const WIDE = ['id', 'title', 'status', 'locale', 'legacyId', 'createdAt', 'updatedAt', 'deletedAt'];

  class ApplicationsService extends BaseCrudService<Item> {
    protected readonly repository: ICrudRepository<Item>;
    protected readonly options: CrudServiceOptions = {
      resource: 'applications',
      searchFields: ['title'],
      listFields: ['id', 'title'],
      cardFields: ['id', 'title'],
    };
    constructor(repo: ICrudRepository<Item>, cache: AppCacheService, audit: AuditService) {
      super(cache, audit);
      this.repository = repo;
    }
  }

  class FlaggedService extends ApplicationsService {
    protected override readonly options: CrudServiceOptions = {
      resource: 'applications',
      searchFields: ['title'],
      listFields: ['id', 'title'],
      hasLegacyId: false,
    };
  }

  it('n’en invente pas quand le modèle n’a pas la colonne', async () => {
    const repo = new SchemaRepo(NARROW);
    await new ApplicationsService(repo, mockCache(), mockAudit()).create({
      title: 'A',
      status: 'ok',
    } as Partial<Item>);
    expect(repo.items[0]).not.toHaveProperty('legacyId');
  });

  it('écarte celui que le client envoie, au lieu de perdre la ligne', async () => {
    const repo = new SchemaRepo(NARROW);
    await new ApplicationsService(repo, mockCache(), mockAudit()).create({
      title: 'A',
      status: 'ok',
      legacyId: 'appl-x',
    } as unknown as Partial<Item>);
    // Le champ n'a nulle part où être stocké : il reste en route, la candidature passe.
    expect(repo.items[0]).not.toHaveProperty('legacyId');
    expect(repo.items[0].title).toBe('A');
  });

  it('respecte le drapeau du service, même sur un magasin muet', async () => {
    const repo = new MemoryRepo();
    await new FlaggedService(repo, mockCache(), mockAudit()).create({
      title: 'A',
      status: 'ok',
    } as Partial<Item>);
    expect(repo.items[0]).not.toHaveProperty('legacyId');
  });

  it('le continue de poser quand le modèle a la colonne', async () => {
    const repo = new SchemaRepo(WIDE);
    const service = new ApplicationsService(repo, mockCache(), mockAudit());
    await service.create({ title: 'A', status: 'ok', legacyId: 'grp-1' } as unknown as Partial<Item>);
    expect(repo.items[0].legacyId).toBe('grp-1');
    await service.create({ title: 'B', status: 'ok' } as Partial<Item>);
    expect(String(repo.items[1].legacyId)).toMatch(/^appl-/);
  });
});

describe('BaseCrudService — payload de la piste d’audit', () => {
  let repo: MemoryRepo;
  let audit: { record: jest.Mock };
  let service: TestService;

  beforeEach(() => {
    repo = new MemoryRepo();
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    service = new TestService(repo, mockCache(), audit as unknown as AuditService);
  });

  /** Dernière entrée journalisée, ou undefined. */
  const lastEntry = () =>
    audit.record.mock.calls.length
      ? (audit.record.mock.calls[audit.record.mock.calls.length - 1][0] as Record<string, unknown>)
      : undefined;

  it('sur une mise à jour, ne journalise que les champs modifiés', async () => {
    const created = (await service.create({ title: 'Avant', status: 'draft' } as Partial<Item>)) as Item;
    audit.record.mockClear();

    await service.update(created.id!, { title: 'Après', status: 'draft' } as Partial<Item>);

    const entry = lastEntry()!;
    expect(entry.action).toBe('update');
    expect(entry.resourceId).toBe(created.id);
    // `status` n’a pas bougé : il ne doit pas réapparaître dans la payload.
    expect(entry.payload).toEqual({ title: 'Après' });
  });

  it('journalise l’action même quand rien n’a changé, mais sans payload', async () => {
    const created = (await service.create({ title: 'Stable', status: 'draft' } as Partial<Item>)) as Item;
    audit.record.mockClear();

    await service.update(created.id!, { title: 'Stable', status: 'draft' } as Partial<Item>);

    const entry = lastEntry()!;
    expect(entry.action).toBe('update');
    expect(entry.payload).toBeUndefined();
  });

  it('borne le contenu volumineux au lieu de le copier', async () => {
    const long = 'x'.repeat(20_000);
    await service.create({ title: 'Article', status: 'draft', body: long } as unknown as Partial<Item>);

    const payload = lastEntry()!.payload as Record<string, string>;
    expect(payload.body.length).toBeLessThan(1_000);
    expect(payload.body.endsWith('car.]')).toBe(true);
  });

  it('ne journalise jamais un secret, même sur création', async () => {
    await service.create({
      title: 'Compte',
      status: 'ok',
      passwordHash: '$2b$10$secret',
    } as Partial<Item>);

    const payload = lastEntry()!.payload as Record<string, unknown>;
    expect(payload.passwordHash).toBeUndefined();
    expect(payload.title).toBe('Compte');
  });

  it('conserve l’acteur, l’IP et l’agent utilisateur', async () => {
    await service.create({ title: 'Pisté', status: 'ok' } as Partial<Item>, {
      id: 7,
      ip: '10.0.0.1',
      userAgent: 'jest',
    });

    const entry = lastEntry()!;
    expect(entry.actorId).toBe(7);
    expect(entry.ip).toBe('10.0.0.1');
    expect(entry.userAgent).toBe('jest');
  });
});
