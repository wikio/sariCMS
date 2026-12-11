import { cmsAdminFetch } from '@/lib/cms-admin';

export const SOCIAL_PLATFORMS = {
  linkedin: { label: 'LinkedIn', width: 1200, height: 627, maxText: 3000, kind: 'image', note: 'Lien cliquable · visuel horizontal' },
  instagram: { label: 'Instagram', width: 1080, height: 1350, maxText: 2200, kind: 'image', note: 'Lien en bio · portrait 4:5 recommandé' },
  facebook: { label: 'Facebook', width: 1200, height: 630, maxText: 63206, kind: 'image', note: 'Lien et aperçu Open Graph' },
  youtube: { label: 'YouTube', width: 1280, height: 720, maxText: 5000, kind: 'video', note: 'Vidéo requise pour publier · miniature 16:9' },
  pinterest: { label: 'Pinterest', width: 1000, height: 1500, maxText: 500, kind: 'image', note: 'Épingle verticale · titre 100 caractères' },
  whatsapp: { label: 'WhatsApp', width: 1080, height: 1080, maxText: 1024, kind: 'message', note: 'Canal / message · ce n’est pas un fil public' },
  telegram: { label: 'Telegram', width: 1280, height: 720, maxText: 1024, kind: 'image', note: 'Canal ou groupe · légende 1 024 caractères' },
} as const;

export type SocialPlatformId = keyof typeof SOCIAL_PLATFORMS;
export type SocialChannelSettings = Record<SocialPlatformId, { enabled: boolean; account: string; mode: 'manual' | 'api' }>;
export type SocialPublishingSlide = { imageUrl?: string; title?: string; description?: string };
export type SocialTransition = 'slide' | 'cube' | 'grid' | 'pixel' | 'fade' | 'zoom' | 'wipe' | 'flip' | 'rotate' | 'blur' | 'diagonal' | 'bars';
export type SocialTextEffect = 'fade' | 'rise' | 'zoom' | 'blur' | 'typewriter' | 'drop';
export type SocialAnimationOptions = { enabled: boolean; theme: string; seconds: number; transition?: SocialTransition; titleEffect?: SocialTextEffect; descriptionEffect?: SocialTextEffect; exitEffect?: SocialTextEffect; template?: string; gradientStart?: string; gradientMiddle?: string; gradientEnd?: string; audioLoop?: boolean; audioVolume?: number; effectVolume?: number; outputFormat?: 'webm' | 'mp4'; randomTransitions?: boolean; randomAmbiance?: boolean; transitionDelay?: number; transitionDuration?: number; musicAssetUrl?: string; effectAssetUrl?: string };
export type SocialQueueItem = {
  id: string;
  title: string;
  sourceType: string;
  sourceId: string;
  sourceUrl: string;
  captionTemplate: string;
  captionTemplates?: Partial<Record<SocialPlatformId, string>>;
  summary: string;
  hashtags: string;
  sourceImage: string;
  platforms: SocialPlatformId[];
  scheduledAt: string;
  status: 'draft' | 'scheduled' | 'publishing' | 'published' | 'partial' | 'manual' | 'failed' | 'cancelled';
  visualStyle: string;
  themeConfig?: { primary?: string; secondary?: string; accent?: string; background?: string; foreground?: string };
  platformImages?: Partial<Record<SocialPlatformId, string>>;
  slides?: SocialPublishingSlide[];
  platformResults?: Partial<Record<SocialPlatformId, { status: 'published' | 'manual' | 'failed'; message?: string; publishedAt?: string }>>;
  automationRuleId?: string;
  animation: SocialAnimationOptions;
  createdAt: string;
};

export type SocialAutomationRule = {
  id: string;
  name: string;
  enabled: boolean;
  sourceType: 'articles' | 'events' | 'products';
  cron: string;
  timezone: string;
  cadenceMinutes: number;
  platforms: SocialPlatformId[];
  filters: { keyword?: string; title?: string; summary?: string; detail?: string; tag?: string; category?: string; type?: string; location?: string; dateFrom?: string; dateTo?: string };
  visualStyle: string;
  captionTemplates: Partial<Record<SocialPlatformId, string>>;
  hashtags: string;
  nextRunAt?: string;
  lastRunAt?: string;
  lastResult?: string;
};
export type SocialPublishingSettings = {
  channels: SocialChannelSettings;
  templates: Record<SocialPlatformId, string>;
  queue: SocialQueueItem[];
  rules: SocialAutomationRule[];
  defaults: { visualStyle: string; timezone: string; cadenceDays: number };
  animation: SocialAnimationOptions;
};

type DocStatus<T> = { payload?: T | null; source?: 'db' | 'default' };

export const SOCIAL_PUBLISHING_DEFAULTS: SocialPublishingSettings = {
  channels: {
    linkedin: { enabled: true, account: '', mode: 'manual' },
    instagram: { enabled: true, account: '', mode: 'manual' },
    facebook: { enabled: true, account: '', mode: 'manual' },
    youtube: { enabled: true, account: '', mode: 'manual' },
    pinterest: { enabled: true, account: '', mode: 'manual' },
    whatsapp: { enabled: false, account: '', mode: 'manual' },
    telegram: { enabled: false, account: '', mode: 'manual' },
  },
  templates: {
    linkedin: '{{title}}\n\n{{summary}}\n\n{{url}}\n{{hashtags}}',
    instagram: '{{title}}\n\n{{summary}}\n\n{{hashtags}}',
    facebook: '{{title}}\n\n{{summary}}\n\n{{url}}\n{{hashtags}}',
    youtube: '{{title}}\n\n{{summary}}\n\n{{url}}\n{{hashtags}}',
    pinterest: '{{title}} · {{summary}}',
    whatsapp: '{{title}}\n{{summary}}\n{{url}}',
    telegram: '{{title}}\n\n{{summary}}\n{{url}}\n{{hashtags}}',
  },
  queue: [],
  rules: [],
  defaults: { visualStyle: 'glass-article-simple', timezone: 'America/Montreal', cadenceDays: 1 },
  animation: { enabled: true, theme: 'aurora', seconds: 6, transition: 'slide' },
};

export function mergeSocialPublishingSettings(value: unknown): SocialPublishingSettings {
  const raw = value && typeof value === 'object' ? value as Partial<SocialPublishingSettings> : {};
  const channels = { ...SOCIAL_PUBLISHING_DEFAULTS.channels, ...(raw.channels || {}) } as SocialChannelSettings;
  const templates = { ...SOCIAL_PUBLISHING_DEFAULTS.templates, ...(raw.templates || {}) } as Record<SocialPlatformId, string>;
  return {
    channels,
    templates,
    queue: Array.isArray(raw.queue) ? raw.queue.slice(0, 100) : [],
    rules: Array.isArray(raw.rules) ? raw.rules.slice(0, 50) : [],
    defaults: { ...SOCIAL_PUBLISHING_DEFAULTS.defaults, ...(raw.defaults || {}) },
    animation: { ...SOCIAL_PUBLISHING_DEFAULTS.animation, ...(raw.animation || {}) },
  };
}

export async function loadSocialPublishingSettings(): Promise<SocialPublishingSettings> {
  const status = await cmsAdminFetch<DocStatus<SocialPublishingSettings>>('/settings/doc/social-publishing', { timeoutMs: 10000 });
  return mergeSocialPublishingSettings(status?.payload);
}

export async function saveSocialPublishingSettings(settings: SocialPublishingSettings): Promise<SocialPublishingSettings> {
  const status = await cmsAdminFetch<DocStatus<SocialPublishingSettings>>('/settings/doc/social-publishing', {
    method: 'PUT', json: settings, timeoutMs: 15000,
  });
  return mergeSocialPublishingSettings(status?.payload ?? settings);
}
