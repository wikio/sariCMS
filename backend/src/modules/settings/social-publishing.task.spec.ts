import { ConfigService } from '@nestjs/config';
import { SettingsDocsService } from './settings-docs.service';
import { SocialPublishingCredentialsService } from './social-publishing-credentials.service';
import { SocialPublishingTask } from './social-publishing.task';
import { RepositoryFactory } from '../../common/crud/interfaces/repository.interface';

describe('SocialPublishingTask automation rules', () => {
  const settings = {
    queue: [] as Array<Record<string, unknown>>,
    rules: [{
      id: 'daily-news', name: 'Nouvelles santé', enabled: true, sourceType: 'articles', cron: '0 9 * * *', timezone: 'America/Montreal',
      cadenceMinutes: 1440, platforms: ['telegram'], filters: { keyword: 'santé', category: 'Innovation', tag: 'recherche' },
      visualStyle: 'glass-article-simple', captionTemplates: {}, hashtags: '#SARI',
    }],
    channels: { telegram: { enabled: true, mode: 'manual' } },
    templates: { telegram: '{{title}} {{url}}' },
    animation: { enabled: true, theme: 'aurora', seconds: 6 },
  };
  const rows = [
    { id: 11, title: 'Recherche en santé', category: 'Innovation', tags: ['recherche'], status: 'published', locale: 'fr', slug: 'recherche-sante', shortDesc: 'Une avancée' },
    { id: 12, title: 'Recherche en santé', category: 'Innovation', tags: ['recherche'], status: 'draft', locale: 'fr', slug: 'brouillon' },
    { id: 13, title: 'Autre sujet', category: 'Innovation', tags: ['recherche'], status: 'published', locale: 'fr', slug: 'autre' },
  ];
  let task: SocialPublishingTask;

  beforeEach(() => {
    settings.queue = [];
    Object.assign(settings.rules[0], { lastRunAt: undefined, lastResult: undefined });
    const docs = {
      status: jest.fn(async () => ({ payload: settings })),
      save: jest.fn(async (_kind: string, payload: typeof settings) => Object.assign(settings, payload)),
    } as unknown as SettingsDocsService;
    const repository = { findMany: jest.fn(async () => ({ data: rows, meta: { total: rows.length, page: 1, limit: 500, totalPages: 1 } })) };
    const factory = jest.fn(() => repository) as unknown as RepositoryFactory;
    const registry = { getCronJobs: () => new Map(), addCronJob: jest.fn(), deleteCronJob: jest.fn() };
    const credentials = {} as SocialPublishingCredentialsService;
    const config = { get: (name: string) => name === 'SOCIAL_PUBLIC_SITE_URL' ? 'https://example.test/' : undefined } as unknown as ConfigService;
    task = new SocialPublishingTask(factory, docs, credentials, registry as never, config);
  });

  it('ne programme que les correspondances publiées et évite de les dupliquer', async () => {
    await task.runRule('daily-news');
    expect(settings.queue).toHaveLength(1);
    expect(settings.queue[0]).toMatchObject({
      title: 'Recherche en santé', sourceId: '11', sourceType: 'articles', status: 'scheduled',
      automationRuleId: 'daily-news', platforms: ['telegram'], sourceUrl: 'https://example.test/fr/news/recherche-sante',
    });
    expect(new Date(String(settings.queue[0].scheduledAt)).getTime()).toBeGreaterThan(Date.now());

    await task.runRule('daily-news');
    expect(settings.queue).toHaveLength(1);
    expect(String((settings.rules[0] as Record<string, unknown>).lastResult)).toContain('0 élément(s) ajouté(s)');
  });
});
