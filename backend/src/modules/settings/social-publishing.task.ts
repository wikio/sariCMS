import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { CronJob } from 'cron';
import { randomUUID } from 'node:crypto';
import { COLLECTIONS, REPOSITORY_FACTORY } from '../../common/constants/tokens';
import { BaseEntity, RepositoryFactory } from '../../common/crud/interfaces/repository.interface';
import { SettingsDocsService } from './settings-docs.service';
import { SocialPublishingCredentialsService } from './social-publishing-credentials.service';

const QUEUE_JOB = 'social-publishing-queue';
const RULE_PREFIX = 'social-publishing-rule-';
const SOURCES = { articles: COLLECTIONS.news, events: COLLECTIONS.events, products: COLLECTIONS.products } as const;
type Platform = 'linkedin' | 'facebook' | 'instagram' | 'pinterest' | 'telegram' | 'youtube' | 'whatsapp';
type Rule = { id: string; name: string; enabled: boolean; sourceType: keyof typeof SOURCES; cron: string; timezone?: string; cadenceMinutes?: number; platforms: Platform[]; filters?: Record<string, string>; visualStyle?: string; captionTemplates?: Partial<Record<Platform, string>>; hashtags?: string; lastRunAt?: string };
type Post = { id: string; title: string; sourceType: string; sourceId: string; sourceUrl: string; captionTemplate: string; captionTemplates?: Partial<Record<Platform, string>>; summary: string; hashtags: string; sourceImage: string; slides?: Array<{ imageUrl?: string; title?: string; description?: string }>; platforms: Platform[]; scheduledAt: string; status: string; visualStyle: string; themeConfig?: Record<string, string>; platformImages?: Partial<Record<Platform, string>>; platformResults?: Partial<Record<Platform, { status: 'published' | 'manual' | 'failed'; message?: string; publishedAt?: string }>>; automationRuleId?: string; animation: { enabled: boolean; theme: string; seconds: number; transition?: string }; createdAt: string };
type Settings = { queue: Post[]; rules: Rule[]; channels?: Record<string, { enabled?: boolean; mode?: string }> ; templates?: Partial<Record<Platform, string>>; animation?: { enabled?: boolean; theme?: string; seconds?: number; transition?: string } };

function record(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function text(value: unknown): string {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(text).join(' ');
  if (typeof value === 'object') return Object.values(value as Record<string, unknown>).map(text).join(' ');
  return String(value);
}
function matches(row: BaseEntity, filters: Record<string, string> = {}): boolean {
  const contains = (value: unknown, expected?: string) => !expected || text(value).toLocaleLowerCase().includes(expected.toLocaleLowerCase());
  const title = row.title ?? row.name;
  const summary = row.shortDesc ?? row.chapo ?? row.summary;
  const detail = row.fullContent ?? row.fullDesc ?? row.content ?? row.description;
  const date = new Date(String(row.date ?? row.publishedAt ?? row.createdAt ?? '')).getTime();
  const from = filters.dateFrom ? new Date(filters.dateFrom).getTime() : NaN;
  const to = filters.dateTo ? new Date(filters.dateTo).getTime() : NaN;
  if (!contains(row, filters.keyword) || !contains(title, filters.title) || !contains(summary, filters.summary) || !contains(detail, filters.detail)) return false;
  if (!contains(row.tags, filters.tag) || !contains(row.category, filters.category) || !contains(row.type ?? row.classification, filters.type) || !contains(row.location, filters.location)) return false;
  if (Number.isFinite(from) && (!Number.isFinite(date) || date < from)) return false;
  if (Number.isFinite(to) && (!Number.isFinite(date) || date > to + 86_399_999)) return false;
  return true;
}
function interpolate(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (_match, key: string) => values[key.toLowerCase()] ?? '');
}
function mediaItems(value: unknown, depth = 0): string[] {
  if (depth > 5 || value == null) return [];
  if (typeof value === 'string') return value.startsWith('uploads/') ? [`/${value}`] : [value];
  if (Array.isArray(value)) return value.flatMap((item) => mediaItems(item, depth + 1));
  if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>;
    const direct = ['url', 'src', 'path', 'image', 'cover', 'media', 'thumbnail'].flatMap((key) => mediaItems(row[key], depth + 1));
    return direct.length ? direct : Object.values(row).flatMap((item) => mediaItems(item, depth + 1));
  }
  return [];
}

@Injectable()
export class SocialPublishingTask implements OnApplicationBootstrap {
  private readonly logger = new Logger(SocialPublishingTask.name);
  private readonly runningRules = new Set<string>();
  private queueRunning = false;

  constructor(
    @Inject(REPOSITORY_FACTORY) private readonly factory: RepositoryFactory,
    private readonly docs: SettingsDocsService,
    private readonly credentials: SocialPublishingCredentialsService,
    private readonly scheduler: SchedulerRegistry,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try { await this.applySchedule(); } catch (error) { this.logger.warn(`Planification sociale non activée: ${(error as Error).message}`); }
  }

  private async getSettings(): Promise<Settings> {
    const status = await this.docs.status('social-publishing');
    const payload = record(status.payload);
    return { ...payload, queue: Array.isArray(payload.queue) ? payload.queue as Post[] : [], rules: Array.isArray(payload.rules) ? payload.rules as Rule[] : [] } as Settings;
  }

  private async saveSettings(settings: Settings): Promise<void> {
    await this.docs.save('social-publishing', settings);
  }

  private telegramGraphicUrl(post: Post): string {
    const base = String(this.config.get('SOCIAL_PUBLIC_SITE_URL') || this.config.get('NEXT_PUBLIC_SITE_URL') || '').replace(/\/$/, '');
    if (!base) return '';
    const params = new URLSearchParams({
      kind: post.sourceType === 'events' ? 'event' : post.sourceType === 'products' ? 'product' : 'article',
      format: 'custom', width: '1280', height: '720', style: post.visualStyle || 'glass-article-simple',
      title: post.title, summary: post.summary || '', brand: 'SARI', showLogo: 'true', includeQr: 'false',
      themeConfig: JSON.stringify({ style: post.visualStyle || 'glass-article-simple', ...(post.themeConfig || {}), glassLogoPanel: false }),
    });
    if (post.sourceImage) params.set('imageUrl', post.sourceImage.startsWith('/') ? `${base}${post.sourceImage}` : post.sourceImage);
    return `${base}/api/social-card?${params.toString()}`;
  }

  async applySchedule(): Promise<{ rules: number; queue: string }> {
    const jobs = this.scheduler.getCronJobs();
    for (const name of [...jobs.keys()]) if (name.startsWith(RULE_PREFIX)) this.scheduler.deleteCronJob(name);
    if (jobs.has(QUEUE_JOB)) this.scheduler.deleteCronJob(QUEUE_JOB);
    const settings = await this.getSettings();
    let registered = 0;
    for (const rule of settings.rules) {
      if (!rule.enabled || !rule.id || !rule.cron || !(rule.sourceType in SOURCES)) continue;
      try {
        const jobName = `${RULE_PREFIX}${rule.id}`;
        const job = new CronJob(rule.cron, () => void this.runRule(rule.id), null, false, rule.timezone || 'UTC');
        this.scheduler.addCronJob(jobName, job);
        job.start();
        registered += 1;
      } catch (error) { this.logger.warn(`Règle « ${rule.name} » ignorée: ${(error as Error).message}`); }
    }
    const queueJob = new CronJob('*/1 * * * *', () => void this.processDueQueue(), null, false, 'UTC');
    this.scheduler.addCronJob(QUEUE_JOB, queueJob);
    queueJob.start();
    this.logger.log(`${registered} règle(s) sociales actives; vérification de la file chaque minute.`);
    return { rules: registered, queue: '*/1 * * * *' };
  }

  async runRule(ruleId: string): Promise<void> {
    if (this.runningRules.has(ruleId)) return;
    this.runningRules.add(ruleId);
    try {
      const settings = await this.getSettings();
      const rule = settings.rules.find((item) => item.id === ruleId && item.enabled);
      if (!rule || !(rule.sourceType in SOURCES)) return;
      const repo = this.factory<BaseEntity>(SOURCES[rule.sourceType]);
      const firstPage = await repo.findMany({ page: 1, limit: 500, sortBy: 'updatedAt', sortOrder: 'desc' });
      const rows = [...firstPage.data];
      const pages = Math.min(10, firstPage.meta.totalPages || 1);
      for (let page = 2; page <= pages; page += 1) {
        const nextPage = await repo.findMany({ page, limit: 500, sortBy: 'updatedAt', sortOrder: 'desc' });
        rows.push(...nextPage.data);
      }
      const queue = [...settings.queue];
      const candidates = rows.filter((row) => String(row.status || '') === 'published' && matches(row, rule.filters)).filter((row) => {
        const id = String(row.id ?? row.slug ?? '');
        return id && !queue.some((post) => post.automationRuleId === rule.id && post.sourceType === rule.sourceType && post.sourceId === id);
      });
      while (queue.length >= 100) {
        const completedIndex = queue.findIndex((post) => ['published', 'manual', 'partial', 'failed', 'cancelled'].includes(post.status));
        if (completedIndex < 0) break;
        queue.splice(completedIndex, 1);
      }
      const now = Date.now();
      const beforeCount = queue.length;
      const minutes = Math.max(1, Math.min(10080, Number(rule.cadenceMinutes) || 1440));
      const platforms = (rule.platforms || []).filter((item) => settings.channels?.[item]?.enabled !== false);
      if (platforms.length) for (const [index, row] of candidates.entries()) {
        if (queue.length >= 100) break;
        const id = String(row.id ?? row.slug ?? '');
        const title = text(row.title ?? row.name ?? row.slug) || 'Contenu sans titre';
        const summary = text(row.shortDesc ?? row.chapo ?? row.summary);
        const slug = text(row.slug ?? row.id);
        const locale = text(row.locale) || 'fr';
        const route = rule.sourceType === 'articles' ? 'news' : rule.sourceType;
        const baseUrl = String(this.config.get('SOCIAL_PUBLIC_SITE_URL') || this.config.get('NEXT_PUBLIC_SITE_URL') || '').replace(/\/$/, '');
        const sourceUrl = text(row.publicUrl) || (baseUrl && slug ? `${baseUrl}/${locale}/${route}/${encodeURIComponent(slug)}` : text(row.url ?? slug));
        const imageUrls = [...new Set([row.image, row.coverImage, row.thumbnail, row.gallery, row.media].flatMap((value) => mediaItems(value)))].slice(0, 12);
        const template = rule.captionTemplates?.[platforms[0]] || settings.templates?.[platforms[0]] || '{{title}}\n\n{{summary}}\n{{url}}\n{{hashtags}}';
        queue.unshift({
          id: randomUUID(), title, summary, sourceType: rule.sourceType, sourceId: id, sourceUrl,
          captionTemplate: template, captionTemplates: { ...settings.templates, ...rule.captionTemplates }, hashtags: rule.hashtags || '',
          sourceImage: imageUrls[0] || '', slides: imageUrls.map((imageUrl, slideIndex) => ({ imageUrl, title: slideIndex === 0 ? title : `${title} · ${slideIndex + 1}`, description: summary })), platforms,
          scheduledAt: new Date(now + (index + 1) * minutes * 60_000).toISOString(), status: 'scheduled',
          visualStyle: rule.visualStyle || 'glass-article-simple', automationRuleId: rule.id,
          animation: { enabled: Boolean(settings.animation?.enabled), theme: settings.animation?.theme || 'aurora', seconds: settings.animation?.seconds || 6, transition: settings.animation?.transition || 'slide' },
          createdAt: new Date(now).toISOString(),
        });
      }
      settings.queue = queue.slice(0, 100);
      const addedCount = queue.length - beforeCount;
      settings.rules = settings.rules.map((item) => item.id === rule.id ? { ...item, lastRunAt: new Date().toISOString(), lastResult: `${addedCount} élément(s) ajouté(s) sur ${candidates.length} correspondance(s)` } : item);
      await this.saveSettings(settings);
      this.logger.log(`Règle sociale « ${rule.name} » exécutée, ${candidates.length} correspondance(s).`);
    } catch (error) { this.logger.error(`Échec de la règle ${ruleId}: ${(error as Error).message}`); }
    finally { this.runningRules.delete(ruleId); }
  }

  async processDueQueue(): Promise<void> {
    if (this.queueRunning) return;
    this.queueRunning = true;
    try {
      const settings = await this.getSettings();
      const now = Date.now();
      let changed = false;
      for (const post of settings.queue) {
        if (post.status !== 'scheduled' || new Date(post.scheduledAt).getTime() > now) continue;
        const results = { ...(post.platformResults || {}) };
        for (const platform of post.platforms || []) {
          if (results[platform]) continue;
          const mode = settings.channels?.[platform]?.mode;
          if (platform === 'telegram' && mode === 'api') {
            try {
              const auth = await this.credentials.credentials('telegram');
              if (!auth.botToken || !auth.chatId) throw new Error('Jeton Bot et identifiant de canal requis.');
              const caption = interpolate(post.captionTemplates?.telegram || post.captionTemplate, { title: post.title, summary: post.summary, url: post.sourceUrl, hashtags: post.hashtags, platform: 'telegram' }).trim();
              const graphicUrl = post.platformImages?.telegram || this.telegramGraphicUrl(post);
              const method = graphicUrl ? 'sendPhoto' : 'sendMessage';
              const payload = graphicUrl
                ? { chat_id: auth.chatId, photo: graphicUrl, caption: caption.slice(0, 1024) }
                : { chat_id: auth.chatId, text: caption.slice(0, 4096), disable_web_page_preview: false };
              const response = await fetch(`https://api.telegram.org/bot${auth.botToken}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15_000) });
              const body = await response.json() as { ok?: boolean; description?: string }; 
              if (!response.ok || !body.ok) throw new Error(body.description || `Telegram a répondu ${response.status}.`);
              results[platform] = { status: 'published', publishedAt: new Date().toISOString() };
            } catch (error) { results[platform] = { status: 'failed', message: (error as Error).message.slice(0, 300) }; }
          } else {
            results[platform] = { status: 'manual', message: mode === 'api' ? 'Connecteur API non implémenté pour cette plateforme; partage manuel requis.' : 'Partage manuel requis.' };
          }
        }
        post.platformResults = results;
        const statuses = Object.values(results).map((result) => result?.status);
        const published = statuses.filter((status) => status === 'published').length;
        const failed = statuses.filter((status) => status === 'failed').length;
        post.status = failed ? (published || statuses.includes('manual') ? 'partial' : 'failed') : published === statuses.length ? 'published' : 'manual';
        changed = true;
      }
      if (changed) await this.saveSettings(settings);
    } catch (error) { this.logger.error(`Traitement de la file sociale impossible: ${(error as Error).message}`); }
    finally { this.queueRunning = false; }
  }
}
