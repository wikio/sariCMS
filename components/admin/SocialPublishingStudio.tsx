'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { CalendarClock, Check, Copy, ExternalLink, Image as ImageIcon, LoaderCircle, Plus, Save, Settings2, Trash2, Video } from 'lucide-react';
import SocialAnimatedCanvas from '@/components/admin/SocialAnimatedCanvas';
import {
  SOCIAL_PLATFORMS, SOCIAL_PUBLISHING_DEFAULTS, loadSocialPublishingSettings, mergeSocialPublishingSettings,
  saveSocialPublishingSettings, type SocialPlatformId, type SocialPublishingSettings, type SocialQueueItem, type SocialAutomationRule,
} from '@/lib/social-publishing';
import { entityUrl } from '@/lib/entity-url';
import { cmsAdminFetch } from '@/lib/cms-admin';

type ContentRow = { id?: string | number; parentId?: string | number; legacyId?: string | number; slug?: string; title?: string; name?: string; shortDesc?: string; chapo?: string; category?: string; image?: unknown; coverImage?: unknown; thumbnail?: unknown; locale?: string; status?: string };
type SourceKind = 'articles' | 'events' | 'products';
type CredentialInfo = { platform: SocialPlatformId; source: string; configured: boolean; automatic: boolean; fields: Record<string, boolean> };
type CredentialStatus = { encryptionReady: boolean; platforms: CredentialInfo[] };
const CREDENTIAL_FIELDS: Record<SocialPlatformId, string[]> = {
  linkedin: ['accessToken', 'authorUrn'], facebook: ['accessToken', 'pageId'], instagram: ['accessToken', 'accountId'],
  pinterest: ['accessToken', 'boardId'], telegram: ['botToken', 'chatId'], youtube: ['clientId', 'clientSecret', 'refreshToken', 'channelId'],
  whatsapp: ['accessToken', 'phoneNumberId', 'recipientId'],
};
const SOURCES: Array<{ id: SourceKind; label: string; endpoint: string; route: string }> = [
  { id: 'articles', label: 'Articles / actualités', endpoint: 'news', route: 'news' },
  { id: 'events', label: 'Événements', endpoint: 'events', route: 'events' },
  { id: 'products', label: 'Produits', endpoint: 'products', route: 'products' },
];
const PLATFORM_IDS = Object.keys(SOCIAL_PLATFORMS) as SocialPlatformId[];
const VISUALS = [
  ['glass-article-simple', 'Glass · article'], ['glass-article-complex', 'Glass · article détaillé'],
  ['glass-event', 'Glass · événement'], ['glass-product-simple', 'Glass · produit'],
  ['glass-product-complex', 'Glass · produit détaillé'], ['glass-collage', 'Glass · collage'],
  ['carte-editoriale', 'Carte éditoriale'], ['couverture-immersive', 'Couverture immersive'],
] as const;
const ANIMATION_THEMES = [['aurora', 'Aurore SARI'], ['mint', 'Menthe claire'], ['midnight', 'Bleu nuit'], ['warm', 'Corail & citron']] as const;

function unwrap(value: unknown): unknown {
  if (value && typeof value === 'object' && 'data' in value) return (value as { data: unknown }).data;
  return value;
}
function records(value: unknown): ContentRow[] {
  const result = unwrap(value);
  if (Array.isArray(result)) return result as ContentRow[];
  if (result && typeof result === 'object') {
    const row = result as Record<string, unknown>;
    for (const key of ['items', 'rows', 'results']) if (Array.isArray(row[key])) return row[key] as ContentRow[];
  }
  return [];
}
function rowKey(row: ContentRow): string { return String(row.id ?? row.slug ?? row.legacyId ?? ''); }
function rowTitle(row: ContentRow): string { return String(row.title || row.name || row.slug || 'Contenu sans titre'); }
function mediaUrl(value: unknown, depth = 0): string {
  if (depth > 4 || value == null) return '';
  if (typeof value === 'string') return value.startsWith('uploads/') ? `/${value}` : value;
  if (Array.isArray(value)) return value.map((part) => mediaUrl(part, depth + 1)).find(Boolean) || '';
  if (typeof value !== 'object') return '';
  const object = value as Record<string, unknown>;
  for (const key of ['url', 'src', 'path', 'image', 'media', 'thumbnail', 'cover']) {
    const found = mediaUrl(object[key], depth + 1);
    if (found) return found;
  }
  return '';
}
function localDateTime(value = Date.now() + 60 * 60 * 1000) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}
function interpolate(template: string, values: Record<string, string>) {
  return template.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (_match, key: string) => values[key.toLowerCase()] ?? '');
}
function platformShareUrl(platform: SocialPlatformId, post: SocialQueueItem, caption: string, imageUrl: string) {
  const url = post.sourceUrl;
  const text = caption.slice(0, SOCIAL_PLATFORMS[platform].maxText);
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(text);
  switch (platform) {
    case 'linkedin': return `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
    case 'facebook': return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
    case 'pinterest': return `https://www.pinterest.com/pin/create/button/?url=${encodedUrl}&media=${encodeURIComponent(imageUrl)}&description=${encodedText}`;
    case 'telegram': return `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`;
    case 'whatsapp': return `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
    case 'instagram': return 'https://www.instagram.com/';
    case 'youtube': return 'https://studio.youtube.com/';
  }
}

export default function SocialPublishingStudio() {
  const locale = useLocale();
  const [settings, setSettings] = useState<SocialPublishingSettings>(SOCIAL_PUBLISHING_DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [source, setSource] = useState<SourceKind>('articles');
  const [contentRows, setContentRows] = useState<ContentRow[]>([]);
  const [contentKey, setContentKey] = useState('');
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [sourceImage, setSourceImage] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [captionPlatform, setCaptionPlatform] = useState<SocialPlatformId>('linkedin');
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatformId[]>(['linkedin', 'facebook', 'instagram']);
  const [hashtags, setHashtags] = useState('#SARI #Santé #Innovation');
  const [scheduledAt, setScheduledAt] = useState(localDateTime());
  const [visualStyle, setVisualStyle] = useState('glass-article-simple');
  const [animationEnabled, setAnimationEnabled] = useState(true);
  const [animationTheme, setAnimationTheme] = useState('aurora');
  const [animationSeconds, setAnimationSeconds] = useState(6);
  const [showSettings, setShowSettings] = useState(false);
  const [captionCopied, setCaptionCopied] = useState(false);
  const [previewMode, setPreviewMode] = useState<'image' | 'animated'>('image');
  const [now, setNow] = useState(() => Date.now());
  const [themeConfig, setThemeConfig] = useState({ primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', background: '#075E67', foreground: '#FFFFFF' });
  const [credentialStatus, setCredentialStatus] = useState<CredentialStatus | null>(null);
  const [credentialPlatform, setCredentialPlatform] = useState<SocialPlatformId>('telegram');
  const [credentialValues, setCredentialValues] = useState<Record<string, string>>({});
  const [credentialBusy, setCredentialBusy] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleSource, setRuleSource] = useState<SourceKind>('articles');
  const [ruleCron, setRuleCron] = useState('0 9 * * *');
  const [ruleCadence, setRuleCadence] = useState(1440);
  const [rulePlatforms, setRulePlatforms] = useState<SocialPlatformId[]>(['linkedin', 'facebook']);
  const [ruleFilters, setRuleFilters] = useState<NonNullable<SocialAutomationRule['filters']>>({});
  const transferSourceRef = useRef<SourceKind | null>(null);

  const activeSource = SOURCES.find((item) => item.id === source)!;
  const selectedRow = contentRows.find((row) => rowKey(row) === contentKey);
  const selectedPlatform = selectedPlatforms.includes(captionPlatform) ? captionPlatform : selectedPlatforms[0] || 'linkedin';
  const format = SOCIAL_PLATFORMS[selectedPlatform];
  const link = useMemo(() => sourceUrl || (selectedRow ? entityUrl(locale, activeSource.route, selectedRow) : ''), [sourceUrl, selectedRow, locale, activeSource.route]);
  const generatedCaption = useMemo(() => {
    const template = settings.templates[captionPlatform] || SOCIAL_PUBLISHING_DEFAULTS.templates[captionPlatform];
    return interpolate(template, { title, summary, url: link, hashtags, platform: SOCIAL_PLATFORMS[captionPlatform].label.toLowerCase() }).trim();
  }, [settings.templates, captionPlatform, title, summary, link, hashtags]);
  const previewUrl = useMemo(() => {
    const params = new URLSearchParams({
      kind: source === 'events' ? 'event' : source === 'products' ? 'product' : 'article',
      format: 'custom', width: String(format.width), height: String(format.height), style: visualStyle,
      title: title || 'Publication sociale', summary: summary || '', brand: 'SARI', showLogo: 'true', includeQr: 'false',
      themeConfig: JSON.stringify({ style: visualStyle, ...themeConfig, glassLogoPanel: false }),
    });
    if (sourceImage) params.set('imageUrl', sourceImage);
    return `/api/social-card?${params.toString()}`;
  }, [source, format.width, format.height, title, summary, visualStyle, sourceImage, themeConfig]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    void loadSocialPublishingSettings().then((saved) => {
      if (!active) return;
      setSettings(saved);
      if (!transferSourceRef.current) setVisualStyle(saved.defaults.visualStyle);
      setAnimationEnabled(saved.animation.enabled);
      setAnimationTheme(saved.animation.theme);
      setAnimationSeconds(saved.animation.seconds);
      setLoading(false);
    }).catch((cause) => {
      if (active) { setError(cause instanceof Error ? cause.message : 'Chargement des réglages impossible.'); setLoading(false); }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void cmsAdminFetch<CredentialStatus>('/settings/social-publishing/credentials', { timeoutMs: 10000 })
      .then((status) => { if (active) setCredentialStatus(status); })
      .catch(() => { if (active) setCredentialStatus(null); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let applyTransfer = 0;
    try {
      const raw = localStorage.getItem('sari_social_publishing_transfer');
      if (!raw) return;
      const draft = JSON.parse(raw) as { sourceType?: SourceKind; sourceId?: string; title?: string; summary?: string; sourceImage?: string; sourceUrl?: string; visualStyle?: string; themeConfig?: SocialPublishingSettings['queue'][number]['themeConfig']; platform?: SocialPlatformId };
      localStorage.removeItem('sari_social_publishing_transfer');
      if (draft.sourceType && SOURCES.some((item) => item.id === draft.sourceType)) transferSourceRef.current = draft.sourceType;
      applyTransfer = window.setTimeout(() => {
        if (draft.sourceType && SOURCES.some((item) => item.id === draft.sourceType)) setSource(draft.sourceType!);
        setContentKey(String(draft.sourceId || ''));
        setTitle(String(draft.title || ''));
        setSummary(String(draft.summary || ''));
        setSourceImage(String(draft.sourceImage || ''));
        setSourceUrl(String(draft.sourceUrl || ''));
        if (draft.visualStyle) setVisualStyle(draft.visualStyle);
        if (draft.themeConfig) setThemeConfig((current) => ({ ...current, ...draft.themeConfig }));
        if (draft.platform && PLATFORM_IDS.includes(draft.platform)) {
          setCaptionPlatform(draft.platform);
          setSelectedPlatforms([draft.platform]);
        }
        setMessage('Contenu et paramètres reçus de l’atelier graphique.');
      }, 0);
    } catch {
      localStorage.removeItem('sari_social_publishing_transfer');
    }
    return () => { if (applyTransfer) window.clearTimeout(applyTransfer); };
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ view: 'block', limit: '100', locale });
    fetch(`/api/v1/public/${activeSource.endpoint}?${params.toString()}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Chargement impossible (${response.status}).`);
        return records(await response.json());
      })
      .then((rows) => {
        if (!active) return;
        setContentRows(rows);
        if (transferSourceRef.current) {
          if (transferSourceRef.current === source) transferSourceRef.current = null;
          return;
        }
        const first = rows[0];
        setContentKey(first ? rowKey(first) : '');
        setTitle(first ? rowTitle(first) : '');
        setSummary(first ? String(first.shortDesc || first.chapo || '') : '');
        setSourceImage(first ? mediaUrl(first.image || first.coverImage || first.thumbnail) : '');
        setSourceUrl(first ? new URL(entityUrl(locale, activeSource.route, first), window.location.origin).toString() : '');
        if (source === 'events') setVisualStyle('glass-event');
        else if (source === 'products') setVisualStyle('glass-product-simple');
        else setVisualStyle('glass-article-simple');
      })
      .catch((cause) => { if (active) { setContentRows([]); setContentError(cause instanceof Error ? cause.message : 'Chargement du contenu impossible.'); } })
      .finally(() => { if (active) setContentLoading(false); });
    return () => { active = false; };
  }, [source, locale, activeSource.endpoint, activeSource.route]);

  const saveSettings = useCallback(async (next: SocialPublishingSettings, success = 'Réglages enregistrés.') => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const saved = await saveSocialPublishingSettings(next);
      setSettings(saved);
      setMessage(success);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }, []);

  const updateChannel = (platform: SocialPlatformId, changes: Partial<SocialPublishingSettings['channels'][SocialPlatformId]>) => {
    setSettings((previous) => ({ ...previous, channels: { ...previous.channels, [platform]: { ...previous.channels[platform], ...changes } } }));
  };

  const chooseContent = (key: string) => {
    setContentKey(key);
    const row = contentRows.find((item) => rowKey(item) === key);
    if (!row) return;
    setTitle(rowTitle(row));
    setSummary(String(row.shortDesc || row.chapo || ''));
    setSourceImage(mediaUrl(row.image || row.coverImage || row.thumbnail));
    setSourceUrl(new URL(entityUrl(locale, activeSource.route, row), window.location.origin).toString());
  };

  const changeSource = (value: SourceKind) => {
    setSource(value);
    setContentLoading(true);
    setContentError('');
    setContentRows([]);
    setContentKey('');
    setTitle('');
    setSummary('');
    setSourceImage('');
    setSourceUrl('');
  };

  const togglePlatform = (platform: SocialPlatformId) => setSelectedPlatforms((current) => current.includes(platform)
    ? current.filter((item) => item !== platform)
    : [...current, platform]);

  const saveTemplate = async () => saveSettings({ ...settings, defaults: { ...settings.defaults, visualStyle, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }, animation: { enabled: animationEnabled, theme: animationTheme, seconds: animationSeconds } });

  const refreshCredentialStatus = async () => setCredentialStatus(await cmsAdminFetch<CredentialStatus>('/settings/social-publishing/credentials', { timeoutMs: 10000 }));
  const saveCredentials = async () => {
    setCredentialBusy(true);
    try {
      await cmsAdminFetch('/settings/social-publishing/credentials', { method: 'PUT', json: { platform: credentialPlatform, credentials: credentialValues }, timeoutMs: 15000 });
      setCredentialValues({});
      await refreshCredentialStatus();
      setMessage(`Identifiants ${SOCIAL_PLATFORMS[credentialPlatform].label} enregistrés dans le coffre chiffré.`);
      setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Enregistrement des identifiants impossible.'); }
    finally { setCredentialBusy(false); }
  };
  const clearCredentials = async () => {
    setCredentialBusy(true);
    try {
      await cmsAdminFetch(`/settings/social-publishing/credentials/${credentialPlatform}`, { method: 'DELETE', timeoutMs: 15000 });
      await refreshCredentialStatus();
      setMessage(`Identifiants du coffre supprimés pour ${SOCIAL_PLATFORMS[credentialPlatform].label}. Les variables d’environnement restent prioritaires.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Suppression impossible.'); }
    finally { setCredentialBusy(false); }
  };
  const saveRule = async () => {
    if (!ruleName.trim() || !rulePlatforms.length) { setError('Donnez un nom à la règle et sélectionnez au moins une plateforme.'); return; }
    const rule: SocialAutomationRule = {
      id: crypto.randomUUID(), name: ruleName.trim(), enabled: true, sourceType: ruleSource, cron: ruleCron,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', cadenceMinutes: Math.max(1, Number(ruleCadence) || 1440),
      platforms: rulePlatforms, filters: Object.fromEntries(Object.entries(ruleFilters).filter(([, value]) => String(value || '').trim())) as SocialAutomationRule['filters'],
      visualStyle: ruleSource === 'events' ? 'glass-event' : ruleSource === 'products' ? 'glass-product-simple' : 'glass-article-simple',
      captionTemplates: { ...settings.templates }, hashtags: '#SARI',
    };
    setRuleName('');
    await saveSettings({ ...settings, rules: [rule, ...settings.rules].slice(0, 50) }, 'Règle créée. Le cron serveur a été actualisé.');
  };
  const updateRule = (id: string, changes: Partial<SocialAutomationRule>) => {
    void saveSettings({ ...settings, rules: settings.rules.map((rule) => rule.id === id ? { ...rule, ...changes } : rule) }, 'Règle mise à jour; cron actualisé.');
  };

  const savePost = async (status: 'draft' | 'scheduled') => {
    if (!title.trim()) { setError('Ajoutez un titre au post.'); return; }
    if (!selectedPlatforms.length) { setError('Sélectionnez au moins une plateforme.'); return; }
    if (status === 'scheduled' && (!scheduledAt || new Date(scheduledAt).getTime() <= Date.now())) { setError('Choisissez une date future pour la programmation.'); return; }
    const overLimit = selectedPlatforms.find((platform) => {
      const text = interpolate(settings.templates[platform], { title, summary, url: link, hashtags, platform: SOCIAL_PLATFORMS[platform].label.toLowerCase() });
      return text.length > SOCIAL_PLATFORMS[platform].maxText;
    });
    if (overLimit) { setError(`Le texte dépasse la limite indiquée pour ${SOCIAL_PLATFORMS[overLimit].label}.`); return; }
    const postDraft: SocialQueueItem = {
      id: crypto.randomUUID(), title: title.trim(), summary: summary.trim(), sourceType: source, sourceId: contentKey,
      sourceUrl: link, captionTemplate: settings.templates[captionPlatform], captionTemplates: { ...settings.templates }, hashtags: hashtags.trim(), sourceImage,
      platforms: selectedPlatforms, scheduledAt: new Date(scheduledAt).toISOString(), status, visualStyle, themeConfig,
      animation: { enabled: animationEnabled, theme: animationTheme, seconds: animationSeconds }, createdAt: new Date().toISOString(),
    };
    // Les visuels sont rendus à la demande selon les dimensions propres à chaque réseau;
    // on ne stocke pas une longue URL de rendu par plateforme dans le document de file.
    const nextPost: SocialQueueItem = postDraft;
    const next = { ...settings, queue: [nextPost, ...settings.queue].slice(0, 100), defaults: { ...settings.defaults, visualStyle }, animation: { enabled: animationEnabled, theme: animationTheme, seconds: animationSeconds } };
    await saveSettings(next, status === 'scheduled' ? 'Publication ajoutée à la file planifiée.' : 'Brouillon enregistré.');
  };

  const deletePost = async (id: string) => saveSettings({ ...settings, queue: settings.queue.filter((post) => post.id !== id) }, 'Publication retirée de la file.');
  const copyText = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCaptionCopied(true);
    window.setTimeout(() => setCaptionCopied(false), 1600);
  };
  const renderPostCaption = (post: SocialQueueItem, platform: SocialPlatformId) => interpolate(post.captionTemplates?.[platform] || post.captionTemplate || settings.templates[platform], {
    title: post.title, summary: String(post.summary || ''), url: post.sourceUrl, hashtags: post.hashtags || '', platform: SOCIAL_PLATFORMS[platform].label.toLowerCase(),
  }).trim();
  const renderPostImageUrl = (post: SocialQueueItem, platform: SocialPlatformId) => {
    if (post.platformImages?.[platform]) return post.platformImages[platform]!;
    const spec = SOCIAL_PLATFORMS[platform];
    const params = new URLSearchParams({ kind: post.sourceType === 'events' ? 'event' : post.sourceType === 'products' ? 'product' : 'article', format: 'custom', width: String(spec.width), height: String(spec.height), style: post.visualStyle, title: post.title, summary: String(post.summary || ''), brand: 'SARI', showLogo: 'true', includeQr: 'false', themeConfig: JSON.stringify({ style: post.visualStyle, ...post.themeConfig, glassLogoPanel: false }) });
    if (post.sourceImage) params.set('imageUrl', String(post.sourceImage));
    return `${window.location.origin}/api/social-card?${params.toString()}`;
  };
  const share = (post: SocialQueueItem, platform: SocialPlatformId) => {
    const caption = renderPostCaption(post, platform);
    const target = platformShareUrl(platform, post, caption, renderPostImageUrl(post, platform));
    window.open(target, '_blank', 'noopener,noreferrer');
    void copyText(caption);
  };

  const dueCount = settings.queue.filter((post) => post.status === 'scheduled' && new Date(post.scheduledAt).getTime() <= now).length;

  if (loading) return <div className="ad-card p-6 text-sm">Chargement de la programmation sociale…</div>;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-black uppercase tracking-[0.2em]" style={{ color: 'var(--ad-accent)' }}>ATELIER · DIFFUSION</div>
          <h1 className="mt-1 flex items-center gap-2 text-3xl font-black"><CalendarClock className="h-7 w-7" /> Programmation des réseaux sociaux</h1>
          <p className="mt-1 max-w-4xl text-sm" style={{ color: 'var(--ad-muted)' }}>Préparez vos publications, adaptez les formats et les textes par plateforme, puis planifiez-les dans une file partagée. Les liens d’envoi ouvrent le partage natif des plateformes.</p>
        </div>
        <div className="flex gap-2">
          <Link href={`/${locale}/admin/media/social`} className="ad-btn ad-btn-ghost"><ImageIcon className="h-4 w-4" /> Atelier graphique</Link>
          <Link href={`/${locale}/admin/canvas`} className="ad-btn ad-btn-ghost"><Video className="h-4 w-4" /> Atelier canvas</Link>
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><strong>À propos de l’envoi :</strong> les règles et la file sont partagées côté CMS. L’envoi automatique via API est actuellement intégré pour les messages Telegram; LinkedIn, Meta, Pinterest, YouTube et WhatsApp restent en partage manuel jusqu’à l’ajout et la validation de leurs connecteurs officiels. Les jetons sont gérés séparément dans le coffre serveur, jamais dans les réglages CMS.</div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.78fr)]">
        <section className="ad-card space-y-4 p-4">
          <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-black">Composer une publication</h2><button type="button" className="ad-btn ad-btn-ghost" onClick={() => setShowSettings((value) => !value)}><Settings2 className="h-4 w-4" /> Profils & modèles</button></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm"><span className="font-semibold">Type de contenu</span><select className="ad-select w-full" value={source} onChange={(event) => changeSource(event.target.value as SourceKind)}>{SOURCES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label className="space-y-1 text-sm"><span className="font-semibold">Fiche publiée</span><select className="ad-select w-full" value={contentKey} onChange={(event) => chooseContent(event.target.value)} disabled={contentLoading}><option value="">{contentLoading ? 'Chargement…' : 'Saisie libre'}</option>{contentRows.map((row) => <option key={rowKey(row)} value={rowKey(row)}>{rowTitle(row)}</option>)}</select>{contentError && <span className="text-xs text-amber-700">{contentError} Vous pouvez saisir le post manuellement.</span>}</label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm"><span className="font-semibold">Titre / accroche</span><input className="ad-input w-full" maxLength={240} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Titre du post" /></label>
            <label className="space-y-1 text-sm"><span className="font-semibold">Lien de la publication</span><input className="ad-input w-full" type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="URL publique de l’article" /></label>
          </div>
          <label className="block space-y-1 text-sm"><span className="font-semibold">Résumé / description</span><textarea className="ad-input min-h-24 w-full" maxLength={2000} value={summary} onChange={(event) => setSummary(event.target.value)} placeholder="Résumé dynamique issu de la fiche, modifiable pour cette campagne" /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm"><span className="font-semibold">Image source</span><input className="ad-input w-full" type="url" value={sourceImage} onChange={(event) => setSourceImage(event.target.value)} placeholder="URL média publique / visuel GED" /></label>
            <label className="space-y-1 text-sm"><span className="font-semibold">Hashtags / mots-dièse</span><input className="ad-input w-full" maxLength={300} value={hashtags} onChange={(event) => setHashtags(event.target.value)} placeholder="#SARI #Santé" /></label>
          </div>
          <fieldset className="space-y-2"><legend className="text-sm font-bold">Canaux de diffusion</legend><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{PLATFORM_IDS.map((id) => <label key={id} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${selectedPlatforms.includes(id) ? 'border-[var(--ad-accent)] bg-[var(--ad-accent)]/5' : 'border-[var(--ad-line)]'}`}><input type="checkbox" checked={selectedPlatforms.includes(id)} onChange={() => togglePlatform(id)} /><span><strong>{SOCIAL_PLATFORMS[id].label}</strong><span className="block text-xs opacity-70">{SOCIAL_PLATFORMS[id].width} × {SOCIAL_PLATFORMS[id].height} · max {SOCIAL_PLATFORMS[id].maxText.toLocaleString(locale)} caractères</span><span className="block text-xs opacity-70">{SOCIAL_PLATFORMS[id].note}</span></span></label>)}</div></fieldset>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-sm"><span className="font-semibold">Aperçu / gabarit réseau</span><select className="ad-select w-full" value={captionPlatform} onChange={(event) => setCaptionPlatform(event.target.value as SocialPlatformId)}>{PLATFORM_IDS.map((id) => <option key={id} value={id}>{SOCIAL_PLATFORMS[id].label} · {SOCIAL_PLATFORMS[id].width} × {SOCIAL_PLATFORMS[id].height}</option>)}</select></label>
            <label className="space-y-1 text-sm"><span className="font-semibold">Modèle visuel</span><select className="ad-select w-full" value={visualStyle} onChange={(event) => setVisualStyle(event.target.value)}>{VISUALS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="space-y-1 text-sm"><span className="font-semibold">Date et heure (heure locale)</span><input className="ad-input w-full" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></label>
          </div>
          <div className="rounded-lg border border-[var(--ad-line)] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">Texte dynamique · {SOCIAL_PLATFORMS[captionPlatform].label}</strong><span className={`text-xs ${generatedCaption.length > format.maxText ? 'text-red-600' : 'opacity-60'}`}>{generatedCaption.length} / {format.maxText}</span></div>
            <textarea className="ad-input min-h-32 w-full font-mono text-xs" value={settings.templates[captionPlatform]} onChange={(event) => setSettings((old) => ({ ...old, templates: { ...old.templates, [captionPlatform]: event.target.value } }))} />
            <p className="mt-1 text-xs opacity-70">Variables prises en charge : <code>{'{{title}}'}</code>, <code>{'{{summary}}'}</code>, <code>{'{{url}}'}</code>, <code>{'{{hashtags}}'}</code>, <code>{'{{platform}}'}</code>.</p>
            <div className="mt-2 rounded bg-black/5 p-2 text-sm whitespace-pre-wrap">{generatedCaption || 'Aperçu du texte…'}</div>
          </div>
          <div className="flex flex-wrap gap-2"><button type="button" className="ad-btn ad-btn-ghost" onClick={() => void saveTemplate()} disabled={saving}><Save className="h-4 w-4" /> Enregistrer les réglages</button><button type="button" className="ad-btn ad-btn-ghost" onClick={() => void savePost('draft')} disabled={saving}><Plus className="h-4 w-4" /> Brouillon</button><button type="button" className="ad-btn ad-btn-primary" onClick={() => void savePost('scheduled')} disabled={saving}>{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />} Programmer</button></div>
        </section>

        <section className="ad-card space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">Aperçu par format</h2><div className="flex gap-2"><button type="button" className={`ad-btn ${previewMode === 'image' ? 'ad-btn-primary' : 'ad-btn-ghost'}`} onClick={() => setPreviewMode('image')}><ImageIcon className="h-4 w-4" /> Image</button><button type="button" className={`ad-btn ${previewMode === 'animated' ? 'ad-btn-primary' : 'ad-btn-ghost'}`} onClick={() => setPreviewMode('animated')}><Video className="h-4 w-4" /> Canvas animé</button></div></div>
          <div className="rounded-lg border border-[var(--ad-line)] bg-black/5 p-3 text-xs"><strong>{SOCIAL_PLATFORMS[captionPlatform].label}</strong> · {format.width} × {format.height} · ratio {(format.width / format.height).toFixed(2)}:1<br />{format.note}</div>
          {previewMode === 'image' ? <div className="overflow-hidden rounded-xl border border-[var(--ad-line)] bg-black/5">
            {/* eslint-disable-next-line @next/next/no-img-element -- The dynamic social-card endpoint returns a generated PNG preview. */}
            <img src={previewUrl} alt={`Aperçu ${SOCIAL_PLATFORMS[captionPlatform].label}`} className="mx-auto max-h-[600px] w-full object-contain" />
          </div> : <SocialAnimatedCanvas width={format.width} height={format.height} title={title} description={summary} theme={animationTheme} seconds={animationSeconds} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={animationEnabled} onChange={(event) => setAnimationEnabled(event.target.checked)} /> Activer le canvas animé pour les campagnes</label>
            <label className="space-y-1 text-sm"><span className="font-semibold">Ambiance animée</span><select className="ad-select w-full" value={animationTheme} onChange={(event) => setAnimationTheme(event.target.value)}>{ANIMATION_THEMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="space-y-1 text-sm sm:col-span-2"><span className="flex justify-between font-semibold"><span>Durée d’export</span><span>{animationSeconds} s</span></span><input type="range" min="3" max="12" step="1" value={animationSeconds} onChange={(event) => setAnimationSeconds(Number(event.target.value))} className="w-full" /></label>
          </div>
          <div className="flex flex-wrap gap-2"><a className="ad-btn ad-btn-ghost" href={previewUrl} download={`social-${captionPlatform}.png`}><ImageIcon className="h-4 w-4" /> Télécharger le PNG</a><Link href={`/${locale}/admin/media/social`} className="ad-btn ad-btn-ghost"><ExternalLink className="h-4 w-4" /> Ouvrir dans l’atelier graphique</Link></div>
        </section>
      </div>

      {showSettings && <section className="ad-card space-y-4 p-4"><div className="flex items-center justify-between gap-2"><div><h2 className="text-lg font-black">Profils et paramètres par plateforme</h2><p className="text-xs opacity-70">Les jetons d’accès restent côté serveur dans les variables sécurisées de l’API.</p></div><button className="ad-btn ad-btn-primary" onClick={() => void saveTemplate()} disabled={saving}><Save className="h-4 w-4" /> Enregistrer</button></div><div className="grid gap-3 md:grid-cols-2">{PLATFORM_IDS.map((id) => <div className="rounded-xl border border-[var(--ad-line)] p-3" key={id}><div className="flex items-center justify-between"><strong>{SOCIAL_PLATFORMS[id].label}</strong><label className="inline-flex items-center gap-2 text-xs"><input type="checkbox" checked={settings.channels[id].enabled} onChange={(event) => updateChannel(id, { enabled: event.target.checked })} /> Actif dans le planificateur</label></div><div className="mt-2 grid gap-2 sm:grid-cols-[1fr_180px]"><label className="space-y-1 text-xs"><span>Compte / page / canal</span><input className="ad-input w-full" maxLength={120} value={settings.channels[id].account} onChange={(event) => updateChannel(id, { account: event.target.value })} placeholder="Nom public du compte" /></label><label className="space-y-1 text-xs"><span>Mode</span><select className="ad-select w-full" value={settings.channels[id].mode} onChange={(event) => updateChannel(id, { mode: event.target.value as 'manual' | 'api' })}><option value="manual">Partage manuel</option><option value="api" disabled={id !== 'telegram'}>API {id === 'telegram' ? '· Telegram' : '· connecteur non disponible'}</option></select></label></div><p className="mt-2 text-xs opacity-70">{SOCIAL_PLATFORMS[id].note}</p></div>)}</div><button className="ad-btn ad-btn-primary" onClick={() => void saveTemplate()} disabled={saving}><Save className="h-4 w-4" /> Enregistrer profils et modèles</button></section>}

      {showSettings && <section className="ad-card space-y-4 p-4"><div><h2 className="text-lg font-black">Identifiants API · coffre serveur</h2><p className="text-xs opacity-70">Les champs secrets ne sont jamais relus ni enregistrés dans les réglages CMS. L’environnement serveur reste prioritaire. Aucun jeton ne quitte le navigateur après sauvegarde.</p></div><div className="rounded-lg border border-[var(--ad-line)] p-3 text-sm">Coffre chiffré : <strong>{credentialStatus?.encryptionReady ? 'clé configurée' : 'clé manquante'}</strong>{!credentialStatus?.encryptionReady && <span className="block text-xs text-amber-800">Définir SOCIAL_PUBLISHING_ENCRYPTION_KEY dans l’environnement du backend avant d’enregistrer des identifiants.</span>}</div><div className="grid gap-3 md:grid-cols-[220px_1fr] md:items-start"><label className="space-y-1 text-sm"><span className="font-semibold">Plateforme</span><select className="ad-select w-full" value={credentialPlatform} onChange={(event) => { setCredentialPlatform(event.target.value as SocialPlatformId); setCredentialValues({}); }} >{PLATFORM_IDS.map((id) => <option key={id} value={id}>{SOCIAL_PLATFORMS[id].label}</option>)}</select><p className="text-xs opacity-70">État : {credentialStatus?.platforms.find((item) => item.platform === credentialPlatform)?.source || 'inconnu'} · {credentialStatus?.platforms.find((item) => item.platform === credentialPlatform)?.configured ? 'complet' : 'incomplet'}</p></label><div className="grid gap-2 sm:grid-cols-2">{CREDENTIAL_FIELDS[credentialPlatform].map((field) => <label className="space-y-1 text-xs" key={field}><span>{field}</span><input className="ad-input w-full" type={field.toLowerCase().includes('secret') || field.toLowerCase().includes('token') ? 'password' : 'text'} autoComplete="new-password" value={credentialValues[field] || ''} onChange={(event) => setCredentialValues((old) => ({ ...old, [field]: event.target.value }))} placeholder={credentialStatus?.platforms.find((item) => item.platform === credentialPlatform)?.fields[field] ? 'Déjà configuré · laisser vide pour conserver' : 'À saisir'} /></label>)}</div></div><div className="flex flex-wrap gap-2"><button className="ad-btn ad-btn-primary" type="button" onClick={() => void saveCredentials()} disabled={credentialBusy || !credentialStatus?.encryptionReady}>{credentialBusy ? 'Enregistrement…' : 'Chiffrer et enregistrer'}</button><button className="ad-btn ad-btn-ghost" type="button" onClick={() => void clearCredentials()} disabled={credentialBusy}>Effacer du coffre</button><span className="self-center text-xs opacity-70">Publication API réellement disponible : Telegram seulement pour l’instant. Les autres plateformes passent en partage manuel, même si leurs jetons sont configurés.</span></div></section>}

      <section className="ad-card space-y-4 p-4"><div><h2 className="text-lg font-black">Règles automatiques de sélection</h2><p className="text-xs opacity-70">Chaque règle possède son cron et programme les nouveaux contenus correspondants à intervalles définis. Les contenus déjà ajoutés par cette règle ne sont pas dupliqués.</p></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="space-y-1 text-sm"><span>Nom de la règle</span><input className="ad-input w-full" value={ruleName} onChange={(event) => setRuleName(event.target.value)} placeholder="Actualités santé du matin" /></label><label className="space-y-1 text-sm"><span>Type de contenu</span><select className="ad-select w-full" value={ruleSource} onChange={(event) => setRuleSource(event.target.value as SourceKind)}>{SOURCES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><label className="space-y-1 text-sm"><span>Cron (heure serveur / fuseau ci-dessous)</span><input className="ad-input w-full font-mono" value={ruleCron} onChange={(event) => setRuleCron(event.target.value)} placeholder="0 9 * * *" /></label><label className="space-y-1 text-sm"><span>Écart entre publications (minutes)</span><input className="ad-input w-full" type="number" min="1" max="10080" value={ruleCadence} onChange={(event) => setRuleCadence(Number(event.target.value))} /></label></div><p className="text-xs opacity-70">Fuseau : {Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'} · Exemples cron : <code>0 9 * * *</code> chaque jour à 9 h; <code>0 9 * * 1</code> chaque lundi.</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{([['keyword','Mot-clé'],['title','Texte du titre'],['summary','Résumé'],['detail','Détail'],['tag','Tag'],['category','Catégorie'],['type','Type'],['location','Lieu'],['dateFrom','Date de début'],['dateTo','Date de fin']] as const).map(([key,label]) => <label className="space-y-1 text-sm" key={key}><span>{label}</span><input className="ad-input w-full" type={key === 'dateFrom' || key === 'dateTo' ? 'date' : 'text'} value={ruleFilters[key] || ''} onChange={(event) => setRuleFilters((old) => ({ ...old, [key]: event.target.value }))} /></label>)}</div><div className="flex flex-wrap gap-3">{PLATFORM_IDS.map((id) => <label key={id} className="inline-flex items-center gap-1 text-sm"><input type="checkbox" checked={rulePlatforms.includes(id)} onChange={() => setRulePlatforms((old) => old.includes(id) ? old.filter((item) => item !== id) : [...old, id])} />{SOCIAL_PLATFORMS[id].label}</label>)}</div><button type="button" className="ad-btn ad-btn-primary" onClick={() => void saveRule()}><Plus className="h-4 w-4" /> Créer la règle et activer son cron</button>{settings.rules.length > 0 && <div className="space-y-2">{settings.rules.map((rule) => <div key={rule.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ad-line)] p-3"><div><strong>{rule.name}</strong><p className="text-xs opacity-70">{rule.sourceType} · <code>{rule.cron}</code> · {rule.platforms.map((id) => SOCIAL_PLATFORMS[id].label).join(', ')} · {rule.lastResult || 'En attente du prochain cron'} {rule.lastRunAt ? `· dernier passage ${new Date(rule.lastRunAt).toLocaleString(locale)}` : ''}</p></div><div className="flex gap-2"><button type="button" className="ad-btn ad-btn-ghost" onClick={() => updateRule(rule.id, { enabled: !rule.enabled })}>{rule.enabled ? 'Suspendre' : 'Activer'}</button><button type="button" className="ad-btn ad-btn-ghost" onClick={() => void saveSettings({ ...settings, rules: settings.rules.filter((item) => item.id !== rule.id) }, 'Règle supprimée; cron actualisé.')}><Trash2 className="h-4 w-4" /> Supprimer</button></div></div>)}</div>}</section>

      <section className="ad-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-black">File de programmation</h2><p className="text-xs opacity-70">{settings.queue.length} publication(s) · {dueCount} à publier maintenant</p></div><button type="button" className="ad-btn ad-btn-ghost" onClick={() => setSettings((value) => mergeSocialPublishingSettings(value))}>Réinitialiser l’éditeur</button></div>
        {!settings.queue.length ? <p className="rounded-lg border border-dashed border-[var(--ad-line)] p-5 text-center text-sm opacity-70">La file est vide. Choisissez un contenu, ses plateformes et une date, puis programmez-le.</p> : <div className="space-y-3">{settings.queue.map((post) => {
          const due = post.status === 'scheduled' && new Date(post.scheduledAt).getTime() <= now;
          const postDate = new Date(post.scheduledAt);
          return <article key={post.id} className="rounded-xl border border-[var(--ad-line)] p-3"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><strong className="truncate">{post.title}</strong><span className={`rounded-full px-2 py-0.5 text-xs ${due ? 'bg-amber-100 text-amber-900' : post.status === 'draft' ? 'bg-slate-100 text-slate-700' : 'bg-emerald-100 text-emerald-900'}`}>{due ? 'En traitement' : post.status === 'draft' ? 'Brouillon' : post.status === 'cancelled' ? 'Annulée' : post.status === 'published' ? 'Publiée via API' : post.status === 'manual' ? 'Partage manuel requis' : post.status === 'partial' ? 'Partiellement publiée' : post.status === 'failed' ? 'Échec' : 'Planifiée'}</span></div><p className="mt-1 text-xs opacity-70">{postDate.toLocaleString(locale)} · {post.sourceType} · {post.visualStyle}</p><div className="mt-2 flex flex-wrap gap-1">{post.platforms.map((id) => <span className="rounded bg-black/5 px-2 py-1 text-xs" key={id}>{SOCIAL_PLATFORMS[id].label}{post.platformResults?.[id] ? ` · ${post.platformResults[id]?.status}` : ''}</span>)}</div>{post.platformResults && <p className="mt-2 text-xs opacity-70">{Object.entries(post.platformResults).map(([id, result]) => `${SOCIAL_PLATFORMS[id as SocialPlatformId].label}: ${result?.message || result?.publishedAt || result?.status}`).join(' · ')}</p>}</div><button type="button" className="ad-btn ad-btn-ghost !px-2" aria-label="Supprimer la publication" onClick={() => void deletePost(post.id)} disabled={saving}><Trash2 className="h-4 w-4" /></button></div><div className="mt-3 flex flex-wrap gap-2">{post.platforms.map((id) => <button type="button" className="ad-btn ad-btn-ghost" key={id} onClick={() => void share(post, id)}><ExternalLink className="h-4 w-4" /> Ouvrir {SOCIAL_PLATFORMS[id].label}</button>)}<button type="button" className="ad-btn ad-btn-ghost" onClick={() => void copyText(renderPostCaption(post, post.platforms[0] || 'linkedin'))}>{captionCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copier le texte</button></div></article>;
        })}</div>}
      </section>
      <footer className="text-xs opacity-60">Les limites, dimensions et modes de partage sont des valeurs par défaut éditables. YouTube exige une vidéo pour la publication ; WhatsApp diffuse un message ou un canal, et non un post public.</footer>
    </div>
  );
}
