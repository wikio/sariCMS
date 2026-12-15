import { cmsAdminFetch } from '@/lib/cms-admin';
import { SOCIAL_BASE_DESIGNS, SOCIAL_DEFAULT_DESIGN_COLORS, SOCIAL_DEFAULT_DESIGN_LAYOUT } from '@/config/socialVisualDesigns.js';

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
export type SocialDesignVariant = { key: string; label: string; width: number; height: number; canvasTemplateId?: string };
export type SocialVisualLayout = {
  blocks: { image: boolean; logo: boolean; title: boolean; summary: boolean; topic: boolean; metadata: boolean };
  panelPosition: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
  summaryPosition: 'auto' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
  logoPosition: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
  textAlign: 'start' | 'center' | 'end';
  panelShape: 'rounded' | 'square' | 'pill';
  panelOpacity: number;
  titleScale: number;
  summaryScale: number;
};
export type SocialVisualDesign = {
  id: string;
  name: string;
  style: string;
  colors: { background: string; primary: string; secondary: string; accent: string; foreground: string };
  layout: SocialVisualLayout;
  variants: SocialDesignVariant[];
  updatedAt: string;
};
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
  themeConfig?: { primary?: string; secondary?: string; accent?: string; background?: string; foreground?: string; visualLayout?: SocialVisualLayout };
  /** Snapshot of the named visual model at the time the post entered the queue. */
  visualDesign?: SocialVisualDesign;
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
  /** User-owned clones/customizations of built-in social visual styles. */
  visualDesigns: SocialVisualDesign[];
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
  visualDesigns: [],
};

const DESIGN_IDS = new Set(SOCIAL_BASE_DESIGNS.map((item) => item.id));
const SAFE_HEX_COLOR = /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i;
const DESIGN_POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'] as const;

function sanitizeVisualLayout(value: unknown): SocialVisualLayout {
  const raw = value && typeof value === 'object' ? value as Partial<SocialVisualLayout> : {};
  const blocks = raw.blocks && typeof raw.blocks === 'object' ? raw.blocks as Partial<SocialVisualLayout['blocks']> : {};
  const base = SOCIAL_DEFAULT_DESIGN_LAYOUT as SocialVisualLayout;
  const position = (candidate: unknown, fallback: string, allowAuto = false) => {
    const valid = allowAuto ? ['auto', ...DESIGN_POSITIONS] : DESIGN_POSITIONS;
    return typeof candidate === 'string' && valid.includes(candidate as never) ? candidate : fallback;
  };
  const bounded = (candidate: unknown, fallback: number, min: number, max: number) => {
    const numeric = Number(candidate);
    return Number.isFinite(numeric) ? Math.min(max, Math.max(min, numeric)) : fallback;
  };
  return {
    blocks: {
      image: typeof blocks.image === 'boolean' ? blocks.image : base.blocks.image,
      logo: typeof blocks.logo === 'boolean' ? blocks.logo : base.blocks.logo,
      title: typeof blocks.title === 'boolean' ? blocks.title : base.blocks.title,
      summary: typeof blocks.summary === 'boolean' ? blocks.summary : base.blocks.summary,
      topic: typeof blocks.topic === 'boolean' ? blocks.topic : base.blocks.topic,
      metadata: typeof blocks.metadata === 'boolean' ? blocks.metadata : base.blocks.metadata,
    },
    panelPosition: position(raw.panelPosition, base.panelPosition) as SocialVisualLayout['panelPosition'],
    summaryPosition: position(raw.summaryPosition, base.summaryPosition, true) as SocialVisualLayout['summaryPosition'],
    logoPosition: position(raw.logoPosition, base.logoPosition) as SocialVisualLayout['logoPosition'],
    textAlign: ['start', 'center', 'end'].includes(String(raw.textAlign)) ? raw.textAlign! : base.textAlign,
    panelShape: ['rounded', 'square', 'pill'].includes(String(raw.panelShape)) ? raw.panelShape! : base.panelShape,
    panelOpacity: bounded(raw.panelOpacity, base.panelOpacity, 0.15, 0.9),
    titleScale: bounded(raw.titleScale, base.titleScale, 0.65, 1.6),
    summaryScale: bounded(raw.summaryScale, base.summaryScale, 0.65, 1.6),
  };
}

function sanitizeVisualDesigns(value: unknown): SocialVisualDesign[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 50).flatMap((entry): SocialVisualDesign[] => {
    if (!entry || typeof entry !== 'object') return [];
    const raw = entry as Partial<SocialVisualDesign>;
    const id = String(raw.id || '').trim();
    const name = String(raw.name || '').trim().slice(0, 80);
    const style = String(raw.style || 'glass-article-simple');
    if (!/^[a-z0-9][a-z0-9-]{1,63}$/i.test(id) || !name || !DESIGN_IDS.has(style)) return [];
    const colors = raw.colors && typeof raw.colors === 'object' ? raw.colors : {};
    const variants = Array.isArray(raw.variants) ? raw.variants.slice(0, 30).flatMap((variant): SocialDesignVariant[] => {
      if (!variant || typeof variant !== 'object') return [];
      const item = variant as Partial<SocialDesignVariant>;
      const key = String(item.key || '').slice(0, 80);
      const label = String(item.label || '').trim().slice(0, 80);
      const width = Math.round(Number(item.width));
      const height = Math.round(Number(item.height));
      if (!/^(?:studio|publisher|custom):[a-z0-9-]{1,64}$/i.test(key) || !label || !Number.isFinite(width) || !Number.isFinite(height) || width < 320 || width > 2560 || height < 320 || height > 2560) return [];
      const canvasTemplateId = typeof item.canvasTemplateId === 'string' && /^[a-z0-9][a-z0-9-]{1,63}$/.test(item.canvasTemplateId) ? item.canvasTemplateId : undefined;
      return [{ key, label, width, height, ...(canvasTemplateId ? { canvasTemplateId } : {}) }];
    }) : [];
    const sourceColors = colors as Partial<SocialVisualDesign['colors']>;
    const safeColor = (candidate: unknown, fallback: string) => typeof candidate === 'string' && SAFE_HEX_COLOR.test(candidate) ? candidate : fallback;
    return [{
      id, name, style,
      colors: {
        background: safeColor(sourceColors.background, SOCIAL_DEFAULT_DESIGN_COLORS.background),
        primary: safeColor(sourceColors.primary, SOCIAL_DEFAULT_DESIGN_COLORS.primary),
        secondary: safeColor(sourceColors.secondary, SOCIAL_DEFAULT_DESIGN_COLORS.secondary),
        accent: safeColor(sourceColors.accent, SOCIAL_DEFAULT_DESIGN_COLORS.accent),
        foreground: safeColor(sourceColors.foreground, SOCIAL_DEFAULT_DESIGN_COLORS.foreground),
      },
      layout: sanitizeVisualLayout(raw.layout),
      variants,
      updatedAt: String(raw.updatedAt || '').slice(0, 40),
    }];
  });
}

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
    visualDesigns: sanitizeVisualDesigns(raw.visualDesigns),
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
