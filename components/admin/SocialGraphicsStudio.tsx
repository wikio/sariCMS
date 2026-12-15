'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import Link from 'next/link';
import { defaultLocale } from '@/lib/i18n';
import { useRouter } from 'next/navigation';
import { Barcode, CalendarDays, Check, Copy, Download, ExternalLink, FolderOpen, Image as ImageIcon, MapPin, QrCode, RefreshCw, Search, Share2, Upload, Wand2 } from 'lucide-react';
import GedPicker from '@/components/admin/GedPicker';
import { uploadGedAsset } from '@/lib/ged/client';
import { useDateFormat } from '@/lib/use-date-format';
import { DATE_FORMAT_PRESETS, formatDateRangeWith, previewFormat, type SupportedLocale } from '@/lib/date-format';
import { SOCIAL_STYLE_PRESETS } from '@/config/socialTemplates.js';
import { SOCIAL_PLATFORM_FORMATS } from '@/config/socialFormats.js';
import SocialVisualTemplateManager from '@/components/admin/SocialVisualTemplateManager';
import { loadSocialPublishingSettings, saveSocialPublishingSettings, type SocialVisualDesign } from '@/lib/social-publishing';
import { entityUrl } from '@/lib/entity-url';
import { formatSocialProductPrice } from '@/lib/social-price.js';
import { buildQrPayload, QR_PAYLOAD_TYPES } from '@/lib/qr-payload.js';

type SourceKind = 'articles' | 'events' | 'products' | 'services' | 'solutions' | 'pages' | 'announcements' | 'tips';
type ContentItem = { id?: string | number; parentId?: string | number; slug?: string; locale?: string; legacyId?: string | number; title?: string; name?: string; authorName?: string; shortDesc?: string; chapo?: string; sujet?: string; category?: string; classification?: string; image?: unknown; coverImage?: unknown; thumbnail?: unknown; media?: unknown; icon?: unknown; iconName?: unknown; color?: string; price?: string | number; sku?: string; stockQty?: number; inStock?: boolean; startDate?: string; endDate?: string; date?: string; publicationDate?: string; publishedAt?: string; createdAt?: string; location?: string; venue?: string };
type Brand = { title?: string; logo?: string };
type ResolvedContent = { source: string; selected: string; requestedLocale: string; contentLocale: string; item: ContentItem };

function contentIcon(item: ContentItem | null | undefined): string {
  for (const value of [item?.icon, item?.iconName]) {
    if (typeof value === 'string' || typeof value === 'number') {
      if (String(value).trim()) return String(value).trim();
    }
    if (value && typeof value === 'object') {
      const icon = value as Record<string, unknown>;
      for (const key of ['name', 'icon', 'value', 'key']) {
        if (typeof icon[key] === 'string' && icon[key].trim()) return icon[key].trim();
      }
    }
  }
  return '';
}
function unwrapPayload(payload: unknown): unknown {
  if (payload && typeof payload === 'object' && 'success' in payload && 'data' in payload) {
    return (payload as { data: unknown }).data;
  }
  if (payload && typeof payload === 'object' && 'data' in payload && !Array.isArray((payload as { data: unknown }).data)) {
    return (payload as { data: unknown }).data;
  }
  return payload;
}
async function fetchPublicItem(resource: string, key: string, locale: string): Promise<ContentItem | null> {
  if (!key) return null;
  try {
    const response = await fetch(`/api/v1/public/${encodeURIComponent(resource)}/${encodeURIComponent(key)}?locale=${encodeURIComponent(locale)}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const row = unwrapPayload(await response.json());
    return row && typeof row === 'object' && !Array.isArray(row) ? row as ContentItem : null;
  } catch {
    return null;
  }
}
async function fetchPublicMatch(resource: string, locale: string, references: ContentItem[]): Promise<ContentItem | null> {
  const keys = new Set(references.flatMap((row) => [row.id, row.slug, row.legacyId].filter((value) => value != null && String(value)).map(String)));
  if (!keys.size) return null;
  for (let page = 1; page <= 5; page += 1) {
    try {
      const params = new URLSearchParams({ view: 'block', limit: '100', page: String(page), locale });
      const response = await fetch(`/api/v1/public/${encodeURIComponent(resource)}?${params}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!response.ok) return null;
      const rows = rowsFrom(unwrapPayload(await response.json()));
      const match = rows.find((row) => [row.id, row.slug, row.legacyId].some((value) => value != null && keys.has(String(value))));
      if (match) return match;
      if (rows.length < 100) break;
    } catch {
      return null;
    }
  }
  return null;
}
async function resolveLocalizedContent(resource: string, original: ContentItem, requestedLocale: string, defaultLocale: string): Promise<{ item: ContentItem; contentLocale: string }> {
  const originalKey = itemKey(original);
  const localesToTry = [...new Set([requestedLocale, defaultLocale])];
  let translations: ContentItem[] = [];
  try {
    const response = await fetch(`/api/v1/public/${encodeURIComponent(resource)}/${encodeURIComponent(originalKey)}/translations`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (response.ok) translations = rowsFrom(unwrapPayload(await response.json()));
  } catch { /* Les requêtes directes ci-dessous servent de repli. */ }

  for (const targetLocale of localesToTry) {
    const reference = translations.find((row) => String(row.locale || '') === targetLocale);
    if (reference) {
      const translated = await fetchPublicItem(resource, itemKey(reference), targetLocale);
      if (translated && (!translated.locale || translated.locale === targetLocale)) return { item: translated, contentLocale: targetLocale };
      const listedTranslation = await fetchPublicMatch(resource, targetLocale, [reference, original]);
      if (listedTranslation && (!listedTranslation.locale || listedTranslation.locale === targetLocale)) return { item: listedTranslation, contentLocale: targetLocale };
      if (reference.title || reference.name) return { item: reference, contentLocale: targetLocale };
    }
    const direct = await fetchPublicItem(resource, originalKey, targetLocale);
    if (direct && (!direct.locale || direct.locale === targetLocale)) return { item: direct, contentLocale: targetLocale };
    const listed = await fetchPublicMatch(resource, targetLocale, [original]);
    if (listed && (!listed.locale || listed.locale === targetLocale)) return { item: listed, contentLocale: targetLocale };
  }
  return { item: original, contentLocale: String(original.locale || defaultLocale) };
}
function mediaPath(value: unknown, depth = 0): string {
  if (depth > 4 || value == null) return '';
  if (typeof value === 'string') return value.startsWith('uploads/') ? `/${value}` : value;
  if (Array.isArray(value)) return value.map((row) => mediaPath(row, depth + 1)).find(Boolean) || '';
  if (typeof value !== 'object') return '';
  const row = value as Record<string, unknown>;
  for (const key of ['url', 'src', 'path', 'image', 'media', 'thumbnail', 'cover']) {
    const found = mediaPath(row[key], depth + 1);
    if (found) return found;
  }
  return '';
}
const SOURCES: Array<{ id: SourceKind; label: string; endpoint: string }> = [
  { id: 'articles', label: 'Articles / actualités', endpoint: 'news' },
  { id: 'announcements', label: 'Annonces', endpoint: 'news' },
  { id: 'tips', label: 'Astuces', endpoint: 'news' },
  { id: 'events', label: 'Événements', endpoint: 'events' },
  { id: 'products', label: 'Produits', endpoint: 'products' },
  { id: 'services', label: 'Services', endpoint: 'services' },
  { id: 'solutions', label: 'Solutions', endpoint: 'solutions' },
  { id: 'pages', label: 'Pages', endpoint: 'pages' },
];
const FORMATS = SOCIAL_PLATFORM_FORMATS.map(({ id, label, width, height }) => [id, `${label} (${width} × ${height})`] as const);
const SOCIAL_DIMENSIONS = Object.fromEntries(SOCIAL_PLATFORM_FORMATS.map(({ id, width, height, renderFormat }) => [id, [width, height, renderFormat]])) as Record<string, [number, number, string]>;
const BARCODE_TYPES = ['code128', 'ean13', 'ean8', 'upca', 'upce', 'itf14', 'isbn', 'code39', 'datamatrix'];
const LAYOUTS = [
  ['full', 'Image pleine page'], ['diagonal', 'Découpe diagonale'], ['split-left', 'Image à gauche · texte à droite'], ['split-right', 'Texte à gauche · image à droite'],
] as const;
const EFFECTS = [['none', 'Aucun'], ['tint', 'Teinte'], ['screen', 'Écran'], ['multiply', 'Produit / Multiply'], ['soft-light', 'Lumière douce'], ['overlay', 'Superposition'], ['negative', 'Négatif'], ['glassmorphism', 'Glassmorphism · verre dépoli']] as const;
const defaultLayout = (kind: SourceKind) => ['products', 'services', 'solutions'].includes(kind) ? 'split-left' : kind === 'events' ? 'diagonal' : 'full';
const DEFAULT_COLORS = { bg: '#0B6470', bg2: '#169EC9', accent: '#0F9F6E', textColor: '#FFFFFF' };
const SOCIAL_THEMES: Record<string, typeof DEFAULT_COLORS> = {
  sari: DEFAULT_COLORS,
  clinical: { bg: '#F1F5F9', bg2: '#DBEAFE', accent: '#169EC9', textColor: '#14233B' },
  midnight: { bg: '#0B1020', bg2: '#25365C', accent: '#C6DA34', textColor: '#FFFFFF' },
  editorial: { bg: '#111827', bg2: '#374151', accent: '#EAB616', textColor: '#FFFFFF' },
  aurora: { bg: '#312E81', bg2: '#0E7490', accent: '#67E8F9', textColor: '#FFFFFF' },
  lime: { bg: '#365314', bg2: '#84CC16', accent: '#ECFCCB', textColor: '#FFFFFF' },
  'modular-grid': { bg: '#0B0D10', bg2: '#0F9F6E', accent: '#EAB616', textColor: '#FFFFFF' },
  'editorial-grid': { bg: '#FFFFFF', bg2: '#0F9F6E', accent: '#169EC9', textColor: '#0B0D10' },
  'blueprint-grid': { bg: '#0B0D10', bg2: '#169EC9', accent: '#EAB616', textColor: '#FFFFFF' },
  'presse-immersive': { bg: '#0B0D10', bg2: '#0F9F6E', accent: '#EAB616', textColor: '#FFFFFF' },
  'carte-editoriale': { bg: '#FFFFFF', bg2: '#169EC9', accent: '#C6DA34', textColor: '#1B2A4A' },
  'couverture-immersive': { bg: '#1B2A4A', bg2: '#169EC9', accent: '#C6DA34', textColor: '#FFFFFF' },
  'carte-evenement': { bg: '#FFFFFF', bg2: '#169EC9', accent: '#C6DA34', textColor: '#1B2A4A' },
  'carte-service': { bg: '#FFFFFF', bg2: '#DDF3F8', accent: '#169EC9', textColor: '#1B2A4A' },
  'carte-produit': { bg: '#FFFFFF', bg2: '#169EC9', accent: '#C6DA34', textColor: '#1B2A4A' },
  'banniere-split': { bg: '#FFFFFF', bg2: '#169EC9', accent: '#C6DA34', textColor: '#1B2A4A' },
  'grille-plein-cadre': { bg: '#0B0D10', bg2: '#0F9F6E', accent: '#169EC9', textColor: '#FFFFFF' },
  'sans-photo-blocs': { bg: '#0B0D10', bg2: '#0F9F6E', accent: '#EAB616', textColor: '#FFFFFF' },
  'sans-photo-minimal': { bg: '#0B0D10', bg2: '#0F9F6E', accent: '#EAB616', textColor: '#FFFFFF' },
  'glass-collage': DEFAULT_COLORS,
  'glass-article-simple': DEFAULT_COLORS,
  'glass-article-complex': DEFAULT_COLORS,
  'glass-event': DEFAULT_COLORS,
  'glass-product-simple': DEFAULT_COLORS,
  'glass-product-complex': DEFAULT_COLORS,
};
const GLASS_PALETTES = {
  'blue-green': { label: 'SARI · bleu et vert (par défaut)', colors: { bg: '#075E67', bg2: '#169EC9', accent: '#0F9F6E', textColor: '#FFFFFF' } },
  'ice-blue': { label: 'Verre givré · bleu clair', colors: { bg: '#DDEFF4', bg2: '#169EC9', accent: '#0F9F6E', textColor: '#102A43' } },
  'deep-emerald': { label: 'Émeraude profonde', colors: { bg: '#073B3A', bg2: '#0F766E', accent: '#34D399', textColor: '#FFFFFF' } },
  'night-glass': { label: 'Verre de nuit · bleu', colors: { bg: '#101B36', bg2: '#2563A6', accent: '#13A77A', textColor: '#FFFFFF' } },
};
const SOCIAL_ICON_CHOICES = ['stethoscope', 'heart-pulse', 'activity', 'package', 'monitor', 'wrench', 'syringe', 'scan', 'truck', 'plus', 'users', 'shopping-cart', 'briefcase', 'hospital', 'microscope'];
const COMPOSITION_THEMES = [
  ['glass-collage', 'Glass · mosaïque photo et panneaux superposés'],
  ['glass-article-simple', 'Glass · article simple'],
  ['glass-article-complex', 'Glass · article détaillé (date, auteur, catégorie)'],
  ['glass-event', 'Glass · événement (date et lieu)'],
  ['glass-product-simple', 'Glass · produit simple (prix)'],
  ['glass-product-complex', 'Glass · produit détaillé (prix, référence, disponibilité)'],
  ['carte-editoriale', 'Article · image pleine largeur et signature de marque'],
  ['couverture-immersive', 'Couverture immersive · bandeau de marque et photo'],
  ['carte-evenement', 'Événement · date, lieu et détails'],
  ['carte-service', 'Service · icône et descriptif'],
  ['carte-produit', 'Produit · photo, catégorie et prix'],
  ['banniere-split', 'Bannière · photo et texte côte à côte'],
  ['modular-grid', 'Grille modulaire'],
  ['editorial-grid', 'Grille éditoriale'],
  ['blueprint-grid', 'Grille technique'],
  ['presse-immersive', 'Presse immersive · photo plein cadre'],
  ['grille-plein-cadre', 'Grille plein cadre · photo et grille'],
  ['sans-photo-blocs', 'Sans photo · blocs graphiques'],
  ['sans-photo-minimal', 'Sans photo · minimal'],
] as const;
function itemKey(item: ContentItem) { return String(item.slug || item.id || ''); }
function itemLabel(item: ContentItem) {
  const title = String(item.title || item.name || item.slug || 'Contenu sans titre');
  return item.id != null ? `${title} · #${item.id}` : title;
}
function rowsFrom(payload: unknown): ContentItem[] {
  if (Array.isArray(payload)) return payload as ContentItem[];
  if (!payload || typeof payload !== 'object') return [];
  const o = payload as Record<string, unknown>;
  for (const key of ['data', 'items', 'results', 'records']) {
    const nested = o[key];
    if (Array.isArray(nested)) return nested as ContentItem[];
    if (nested && typeof nested === 'object') {
      const result = rowsFrom(nested);
      if (result.length) return result;
    }
  }
  return [];
}

export default function SocialGraphicsStudio() {
  const locale = useLocale();
  const router = useRouter();
  const { settings: dateSettings } = useDateFormat();
  const [tab, setTab] = useState<'social' | 'qr' | 'barcode'>('social');
  const [source, setSource] = useState<SourceKind>('articles');
  const [items, setItems] = useState<ContentItem[]>([]);
  const [selected, setSelected] = useState('');
  const [searchText, setSearchText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [brand, setBrand] = useState<Brand>({});
  const [loading, setLoading] = useState(true);
  const [platform, setPlatform] = useState<string>('instagram');
  const [layout, setLayout] = useState<string>('full');
  const [theme, setTheme] = useState('sari');
  const [visualDesigns, setVisualDesigns] = useState<SocialVisualDesign[]>([]);
  const [showVisualManager, setShowVisualManager] = useState(false);
  const [visualDesignNotice, setVisualDesignNotice] = useState('');
  const [renderLocale, setRenderLocale] = useState(locale);
  const [resolvedContent, setResolvedContent] = useState<ResolvedContent | null>(null);
  const [dateFormat, setDateFormat] = useState('short');
  const [direction, setDirection] = useState(locale === 'ar' ? 'rtl' : 'ltr');
  const [font, setFont] = useState('Inter');
  const [customFont, setCustomFont] = useState('');
  const [titleScale, setTitleScale] = useState('1');
  const [logoScale, setLogoScale] = useState('1');
  const [brandScale, setBrandScale] = useState('1');
  const [gridBackground, setGridBackground] = useState(true);
  const [colors, setColors] = useState(DEFAULT_COLORS);
  const [align, setAlign] = useState('left');
  const [titleX, setTitleX] = useState('7');
  const [titleY, setTitleY] = useState('65');
  const [overlay, setOverlay] = useState('0.52');
  const [effect, setEffect] = useState('none');
  const [effectColor, setEffectColor] = useState('#C6DA34');
  const [effectOpacity, setEffectOpacity] = useState('0.26');
  const [imageOpacity, setImageOpacity] = useState('1');
  const [borderWidth, setBorderWidth] = useState('0');
  const [borderColor, setBorderColor] = useState('#C6DA34');
  const [borderRadius, setBorderRadius] = useState('0');
  const [blockRadius, setBlockRadius] = useState('0');
  const [includeQr, setIncludeQr] = useState(false);
  const [qrPosition, setQrPosition] = useState('bottom-right');
  const [linkUrl, setLinkUrl] = useState('');
  const [showLogo, setShowLogo] = useState(true);
  const [logoPosition, setLogoPosition] = useState('top-left');
  const [glassLogoPosition, setGlassLogoPosition] = useState('top-right');
  const [glassTitlePosition, setGlassTitlePosition] = useState('bottom-left');
  const [glassSummaryPosition, setGlassSummaryPosition] = useState('auto');
  const [glassBlur, setGlassBlur] = useState(18);
  const [glassLogoPanel, setGlassLogoPanel] = useState(false);
  const [glassPalette, setGlassPalette] = useState<keyof typeof GLASS_PALETTES>('blue-green');
  const [customLogo, setCustomLogo] = useState('');
  const [customBrandTitle, setCustomBrandTitle] = useState('');
  const [logoPickerOpen, setLogoPickerOpen] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customSubject, setCustomSubject] = useState('');
  const [customIcon, setCustomIcon] = useState('');
  const [customNumber, setCustomNumber] = useState('');
  const [customPriceLabel, setCustomPriceLabel] = useState('');
  const [customSummary, setCustomSummary] = useState('');
  const [customImage, setCustomImage] = useState('');
  const [previewVersion, setPreviewVersion] = useState(0);
  const [copyDone, setCopyDone] = useState(false);
  const [sendingToCanvas, setSendingToCanvas] = useState(false);
  const [studioError, setStudioError] = useState('');
  const [qrType, setQrType] = useState('url');
  const [qrData, setQrData] = useState('');
  const [qrName, setQrName] = useState('');
  const [qrOrganization, setQrOrganization] = useState('');
  const [qrTitle, setQrTitle] = useState('');
  const [qrPhone, setQrPhone] = useState('');
  const [qrEmail, setQrEmail] = useState('');
  const [qrWebsite, setQrWebsite] = useState('');
  const [qrAddress, setQrAddress] = useState('');
  const [qrNote, setQrNote] = useState('');
  const [qrSubject, setQrSubject] = useState('');
  const [qrMessage, setQrMessage] = useState('');
  const [qrSsid, setQrSsid] = useState('');
  const [qrPassword, setQrPassword] = useState('');
  const [qrSecurity, setQrSecurity] = useState('WPA');
  const [qrHidden, setQrHidden] = useState(false);
  const [codeData, setCodeData] = useState('SARI-2026');
  const [codeType, setCodeType] = useState('code128');
  const [codeColor, setCodeColor] = useState('#172554');
  const [codeBg, setCodeBg] = useState('#FFFFFF');
  const [qrSize, setQrSize] = useState('512');

  const sourceConfig = SOURCES.find((item) => item.id === source)!;
  useEffect(() => {
    let active = true;
    fetch(`/api/v1/public/${sourceConfig.endpoint}?view=block&limit=100&locale=${encodeURIComponent(locale)}`, { cache: 'no-store' })
      .then(async (res) => { if (!res.ok) throw new Error(`Chargement impossible (${res.status}). Vérifiez que l’API est démarrée et que le contenu est publié.`); return rowsFrom(await res.json()); })
      .then((rows) => {
        if (!active) return;
        setItems(rows);
        const first = rows[0];
        if (first) { setSelected(itemKey(first)); setSearchText(itemLabel(first)); }
        else { setSelected(''); setSearchText(''); }
      })
      .catch((error) => { if (active) { setItems([]); setLoadError(error instanceof Error ? error.message : 'Impossible de charger les contenus publiés.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [source, locale, sourceConfig.endpoint]);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/public/brand', { cache: 'no-store' })
      .then((res) => res.ok ? res.json() : null)
      .then((payload) => { if (active) setBrand((payload?.data || payload || {}) as Brand); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const itemOptions = useMemo(() => items.map((item) => ({ value: itemKey(item), label: itemLabel(item), item })).filter((option) => option.value), [items]);
  const filteredItems = useMemo(() => {
    const needle = searchText.trim().toLocaleLowerCase();
    return itemOptions.filter(({ label, value, item }) => !needle || `${label} ${value} ${item.id ?? ''}`.toLocaleLowerCase().includes(needle)).slice(0, 10);
  }, [itemOptions, searchText]);
  const selectedItem = items.find((item) => itemKey(item) === selected);
  useEffect(() => {
    let active = true;
    if (!selectedItem) return () => { active = false; };
    const resolution = renderLocale === locale
      ? Promise.resolve({ item: selectedItem, contentLocale: locale })
      : resolveLocalizedContent(sourceConfig.endpoint, selectedItem, renderLocale, defaultLocale);
    void resolution.then((result) => {
      if (active) setResolvedContent({ source, selected, requestedLocale: renderLocale, ...result });
    });
    return () => { active = false; };
  }, [source, selected, selectedItem, renderLocale, locale, sourceConfig.endpoint]);
  const resolvedIsCurrent = resolvedContent?.source === source && resolvedContent.selected === selected && resolvedContent.requestedLocale === renderLocale;
  const previewItem = resolvedIsCurrent ? resolvedContent.item : selectedItem;
  const previewContentLocale = resolvedIsCurrent ? resolvedContent.contentLocale : String(selectedItem?.locale || locale);
  useEffect(() => {
    let active = true;
    void loadSocialPublishingSettings().then((settings) => { if (active) setVisualDesigns(settings.visualDesigns); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const saveVisualDesignLibrary = async (designs: SocialVisualDesign[]) => {
    const settings = await loadSocialPublishingSettings();
    const saved = await saveSocialPublishingSettings({ ...settings, visualDesigns: designs });
    setVisualDesigns(saved.visualDesigns);
    setVisualDesignNotice('Bibliothèque de modèles enregistrée.');
  };

  const selectedUserDesign = theme.startsWith('design:')
    ? visualDesigns.find((design) => `design:${design.id}` === theme) || null
    : null;
  const effectiveTheme = selectedUserDesign?.style || theme;
  const designVariant = selectedUserDesign?.variants.find((variant) => variant.key === `studio:${platform}`);
  const isResolvingContent = Boolean(selectedItem && !resolvedIsCurrent);
  const sourceImage = mediaPath(previewItem?.image) || mediaPath(previewItem?.coverImage) || mediaPath(previewItem?.thumbnail) || mediaPath(previewItem?.media);
  const effectiveBrandTitle = customBrandTitle.trim() || String(brand.title || '');
  const effectiveDateFormat = dateFormat === 'site' ? dateSettings.format : dateFormat;
  const dateOptions = { format: effectiveDateFormat, dateOnly: !dateSettings.showTime };
  const isArticleSource = ['articles', 'announcements', 'tips'].includes(source);
  const rawDate = isArticleSource
    ? previewItem?.publicationDate || previewItem?.publishedAt || previewItem?.date || previewItem?.createdAt
    : previewItem?.startDate || previewItem?.date || previewItem?.createdAt;
  const formattedDate = rawDate
    ? formatDateRangeWith(rawDate, source === 'events' ? previewItem?.endDate : undefined, renderLocale as SupportedLocale, dateOptions)
    : '';
  const socialUrl = useMemo(() => {
    if (!selected || !previewItem) return '';
    const composition = Object.hasOwn(SOCIAL_STYLE_PRESETS, effectiveTheme)
      ? (SOCIAL_STYLE_PRESETS as Record<string, { image?: boolean }>)[effectiveTheme]
      : undefined;
    if (composition) {
      const [baseWidth, baseHeight, format] = SOCIAL_DIMENSIONS[platform] || SOCIAL_DIMENSIONS.instagram;
      const width = designVariant?.width || baseWidth;
      const height = designVariant?.height || baseHeight;
      const params = new URLSearchParams({
        kind: source === 'events' ? 'event' : source === 'products' ? 'product' : ['services', 'solutions'].includes(source) ? 'service' : source === 'announcements' ? 'announcement' : 'article',
        format, width: String(width), height: String(height), style: effectiveTheme,
        locale: previewContentLocale, direction, fontFamily: customFont.trim() || font, textScale: titleScale,
        title: customTitle.trim() || String(previewItem.title || previewItem.name || ''),
        summary: customSummary.trim() || String(previewItem.shortDesc || previewItem.chapo || ''),
        topic: customSubject.trim() || String(previewItem.sujet || previewItem.category || previewItem.classification || ''),
        brand: effectiveBrandTitle, logoScale, brandScale, showLogo: showLogo ? 'true' : 'false', includeQr: includeQr ? 'true' : 'false',
        qrPosition,
        themeConfig: JSON.stringify({
          primary: selectedUserDesign?.colors.primary || colors.bg2, secondary: selectedUserDesign?.colors.secondary || colors.accent, accent: selectedUserDesign?.colors.accent || colors.accent,
          background: selectedUserDesign?.colors.background || colors.bg, foreground: selectedUserDesign?.colors.foreground || colors.textColor,
          fontFamily: customFont.trim() || font, direction, locale: previewContentLocale,
          glassLogoPosition, glassTitlePosition, glassSummaryPosition, glassBlur, glassLogoPanel,
          visualLayout: selectedUserDesign?.layout,
          transparent: false,
        }),
      });
      if (designVariant?.canvasTemplateId) params.set('canvasTemplateId', designVariant.canvasTemplateId);
      params.set('effect', effect);
      params.set('effectColor', effectColor);
      params.set('effectOpacity', effectOpacity);
      const location = previewItem.location || previewItem.venue;
      if (formattedDate) params.set('date', formattedDate);
      if (previewItem.authorName) params.set('author', String(previewItem.authorName));
      if (location) params.set('location', String(location));
      const routeBySource: Record<SourceKind, string> = {
        articles: 'news', announcements: 'news', tips: 'news', events: 'events',
        products: 'products', services: 'services', solutions: 'solutions', pages: 'p',
      };
      const targetUrl = linkUrl.trim() || (typeof window !== 'undefined'
        ? new URL(entityUrl(renderLocale, routeBySource[source], previewItem), window.location.origin).toString()
        : '');
      if (includeQr && targetUrl) params.set('url', targetUrl);
      if (customIcon === '__none__') params.set('icon', 'none');
      else {
        const selectedIcon = customIcon.trim() || contentIcon(previewItem);
        if (selectedIcon) params.set('icon', selectedIcon);
      }
      if (effectiveTheme === 'carte-service' && customNumber.trim()) params.set('number', customNumber.trim());
      if (source === 'products') {
        const productPrice = formatSocialProductPrice(previewItem.price);
        if (productPrice) params.set('price', productPrice);
        if (customPriceLabel.trim()) params.set('priceLabel', customPriceLabel.trim());
        if (previewItem.sku) params.set('sku', String(previewItem.sku));
        if (previewItem.category) params.set('category', String(previewItem.category));
        if (previewItem.inStock !== undefined) params.set('stock', previewItem.inStock ? 'Disponible' : 'Indisponible');
        else if (previewItem.stockQty !== undefined) params.set('stock', Number(previewItem.stockQty) > 0 ? `En stock · ${previewItem.stockQty}` : 'Indisponible');
      }
      const image = customImage.trim() || sourceImage;
      if (image && composition.image !== false) params.set('imageUrl', image);
      if (showLogo && (customLogo.trim() || brand.logo)) params.set('logoUrl', customLogo.trim() || String(brand.logo));
      return `/api/social-card?${params.toString()}`;
    }
    const designColors = selectedUserDesign?.colors;
    const params = new URLSearchParams({ platform, locale: previewContentLocale, direction, font: customFont.trim() || font, titleScale, logoScale, brandScale, brand: effectiveBrandTitle, grid: gridBackground ? '1' : '0', theme: effectiveTheme, bg: designColors?.background || colors.bg, bg2: designColors?.primary || colors.bg2, accent: designColors?.accent || colors.accent, textColor: designColors?.foreground || colors.textColor, align, overlay, layout, effect, effectColor, effectOpacity, imageOpacity, borderWidth, borderColor, borderRadius, blockRadius });
    if (includeQr) params.set('qr', '1');
    if (linkUrl.trim()) params.set('url', linkUrl.trim());
    if (customTitle.trim()) params.set('title', customTitle.trim());
    if (customSubject.trim()) params.set('subject', customSubject.trim());
    if (customSummary.trim()) params.set('summary', customSummary.trim());
    if (formattedDate) params.set('date', formattedDate);
    if (customImage.trim()) params.set('image', customImage.trim());
    else if (sourceImage) params.set('image', sourceImage);
    if (customIcon === '__none__') params.set('icon', 'none');
    else {
      const selectedIcon = customIcon.trim() || contentIcon(previewItem);
      if (selectedIcon) params.set('icon', selectedIcon);
    }
    params.set('logoPosition', logoPosition);
    params.set('titleX', titleX);
    params.set('titleY', titleY);
    params.set('qrPosition', qrPosition);
    if (!showLogo) params.set('logo', 'none');
    else if (customLogo.trim()) params.set('logo', customLogo.trim());
    return `/api/v1/public/graphics/social/${encodeURIComponent(source)}/${encodeURIComponent(itemKey(previewItem))}?${params.toString()}`;
  }, [source, selected, previewItem, previewContentLocale, renderLocale, platform, formattedDate, direction, font, customFont, titleScale, logoScale, brandScale, effectiveBrandTitle, gridBackground, effectiveTheme, selectedUserDesign, designVariant, colors, align, titleX, titleY, overlay, effect, effectColor, effectOpacity, imageOpacity, borderWidth, borderColor, borderRadius, blockRadius, layout, includeQr, qrPosition, linkUrl, showLogo, logoPosition, glassLogoPosition, glassTitlePosition, glassSummaryPosition, glassBlur, glassLogoPanel, customLogo, customTitle, customSubject, customIcon, customNumber, customPriceLabel, customSummary, customImage, sourceImage, brand]);

  const qrPayload = useMemo(() => buildQrPayload(qrType, {
    url: qrData, text: qrData, name: qrName, organization: qrOrganization, title: qrTitle,
    phone: qrPhone, email: qrEmail, website: qrWebsite, address: qrAddress, note: qrNote,
    subject: qrSubject, message: qrMessage, ssid: qrSsid, password: qrPassword,
    security: qrSecurity, hidden: qrHidden,
  }), [qrType, qrData, qrName, qrOrganization, qrTitle, qrPhone, qrEmail, qrWebsite, qrAddress, qrNote, qrSubject, qrMessage, qrSsid, qrPassword, qrSecurity, qrHidden]);

  const imageEndpoint = useMemo(() => {
    if (tab === 'qr') return qrPayload ? `/api/v1/public/graphics/qr?${new URLSearchParams({ data: qrPayload, size: qrSize, color: codeColor, background: codeBg, margin: '2' })}` : '';
    if (tab === 'barcode') return `/api/v1/public/graphics/barcode?${new URLSearchParams({ data: codeData, type: codeType, color: codeColor, background: codeBg })}`;
    return socialUrl;
  }, [tab, qrPayload, qrSize, codeColor, codeBg, codeData, codeType, socialUrl]);
  const absolute = imageEndpoint && typeof window !== 'undefined' ? new URL(imageEndpoint, window.location.origin).toString() : imageEndpoint;
  const imageUrl = imageEndpoint ? `${imageEndpoint}${imageEndpoint.includes('?') ? '&' : '?'}_preview=${previewVersion}` : '';

  const uploadLogo = async (file?: File) => {
    if (!file) return;
    setUploadingLogo(true);
    setStudioError('');
    try {
      const asset = await uploadGedAsset({ file, kind: 'image', module: 'social', title: `Logo social · ${file.name}`, alt: customBrandTitle.trim() || String(brand.title || file.name), tags: ['social', 'logo'] });
      setCustomLogo(asset.url);
    } catch (error) {
      setStudioError(error instanceof Error ? error.message : 'Impossible d’importer le logo dans la GED.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const copyUrl = async () => {
    if (!absolute) return;
    await navigator.clipboard.writeText(absolute);
    setCopyDone(true);
    window.setTimeout(() => setCopyDone(false), 1600);
  };
  const scheduleFromStudio = () => {
    if (!previewItem || !selected) return;
    const routeBySource: Record<SourceKind, string> = { articles: 'news', announcements: 'news', tips: 'news', events: 'events', products: 'products', services: 'services', solutions: 'solutions', pages: 'p' };
    const targetUrl = linkUrl.trim() || new URL(entityUrl(renderLocale, routeBySource[source], previewItem), window.location.origin).toString();
    const primaryChannel = ['linkedin', 'instagram', 'facebook', 'youtube', 'pinterest'].includes(platform) ? platform : 'instagram';
    localStorage.setItem('sari_social_publishing_transfer', JSON.stringify({
      sourceType: source, sourceId: itemKey(previewItem), title: customTitle.trim() || String(previewItem.title || previewItem.name || ''),
      summary: customSummary.trim() || String(previewItem.shortDesc || previewItem.chapo || ''),
      sourceImage: customImage.trim() || sourceImage, sourceUrl: targetUrl, visualStyle: theme,
      themeConfig: { primary: colors.bg2, secondary: colors.accent, accent: colors.accent, background: colors.bg, foreground: colors.textColor, visualLayout: selectedUserDesign?.layout },
      platform: primaryChannel,
    }));
    router.push(`/${locale}/admin/media/social/publishing?from=graphics`);
  };

  const openInCanvas = async () => {
    if (!imageEndpoint || tab !== 'social') return;
    setSendingToCanvas(true);
    setStudioError('');
    try {
      const response = await fetch(imageEndpoint);
      if (!response.ok) throw new Error('Le rendu ne peut pas être téléchargé. Vérifiez le contenu publié et ses médias.');
      const blob = await response.blob();
      const file = new File([blob], `social-${source}-${selected}.png`, { type: 'image/png' });
      const asset = await uploadGedAsset({ file, kind: 'image', module: 'social', title: `Visuel ${platform} · ${selected}`, alt: 'Visuel social généré depuis le contenu du site', tags: ['social', platform, source] });
      router.push(`/${locale}/admin/canvas?file=${encodeURIComponent(asset.file)}`);
    } catch (error) {
      setStudioError(error instanceof Error ? error.message : 'Impossible d’ouvrir le visuel dans l’atelier.');
    } finally {
      setSendingToCanvas(false);
    }
  };
  const updateColor = (key: keyof typeof colors, value: string) => setColors((old) => ({ ...old, [key]: value }));
  const applyDirection = (value: string) => {
    const nextDirection = value === 'rtl' ? 'rtl' : 'ltr';
    const nextAlign = nextDirection === 'rtl' ? 'right' : 'left';
    setDirection(nextDirection);
    setAlign(nextAlign);
    setTitleX(nextAlign === 'right' ? (layout === 'split-left' ? '93' : layout === 'split-right' ? '47' : '93') : (layout === 'split-left' ? '53' : '7'));
  };
  const colorField = (label: string, key: keyof typeof colors) => (
    <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--ad-line)] px-3 py-2 text-sm">
      <span>{label}</span><input aria-label={label} type="color" value={colors[key]} onChange={(e) => updateColor(key, e.target.value)} className="h-8 w-12 cursor-pointer rounded border-0 bg-transparent" />
    </label>
  );
  const simpleColorField = (label: string, value: string, setValue: (s: string) => void) => (
    <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--ad-line)] px-3 py-2 text-sm">
      <span>{label}</span><input aria-label={label} type="color" value={value} onChange={(e) => setValue(e.target.value)} className="h-8 w-12 cursor-pointer rounded border-0 bg-transparent" />
    </label>
  );

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-black uppercase tracking-[0.2em]" style={{ color: 'var(--ad-accent)' }}>ATELIER · API</div>
          <h1 className="mt-1 flex items-center gap-2 text-3xl font-black"><Share2 className="h-7 w-7" /> Visuels sociaux & codes</h1>
          <p className="mt-1 max-w-3xl text-sm" style={{ color: 'var(--ad-muted)' }}>Créez un visuel dynamique à partir d’un contenu publié, puis utilisez directement son URL PNG depuis un autre site ou une balise Open Graph.</p>
        </div>
        <div className="flex flex-wrap gap-2"><button type="button" className="ad-btn ad-btn-ghost" onClick={() => setShowVisualManager((open) => !open)}>{showVisualManager ? 'Fermer la bibliothèque' : 'Bibliothèque de modèles'}</button><Link href={`/${locale}/admin/media/social/publishing`} className="ad-btn ad-btn-primary"><CalendarDays className="h-4 w-4" /> Programmer une publication</Link></div>
      </header>

      {visualDesignNotice && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{visualDesignNotice}</p>}
      {showVisualManager && <SocialVisualTemplateManager designs={visualDesigns} publishingProfiles={SOCIAL_PLATFORM_FORMATS.map((format) => ({ id: format.id, label: format.label, width: format.width, height: format.height }))} onSave={saveVisualDesignLibrary} />}
      <nav className="flex flex-wrap gap-2" aria-label="Type de génération">
        <button className={`ad-btn ${tab === 'social' ? 'ad-btn-primary' : 'ad-btn-ghost'}`} onClick={() => setTab('social')}><ImageIcon className="h-4 w-4" /> Visuel social</button>
        <button className={`ad-btn ${tab === 'qr' ? 'ad-btn-primary' : 'ad-btn-ghost'}`} onClick={() => setTab('qr')}><QrCode className="h-4 w-4" /> Codes QR</button>
        <button className={`ad-btn ${tab === 'barcode' ? 'ad-btn-primary' : 'ad-btn-ghost'}`} onClick={() => setTab('barcode')}><Barcode className="h-4 w-4" /> Code-barres</button>
      </nav>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(340px,0.8fr)]">
        <section className="ad-card space-y-4 p-4">
          {tab === 'social' ? <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm"><span className="font-semibold">Type de contenu</span><select className="ad-select w-full" value={source} onChange={(e) => { const kind = e.target.value as SourceKind; setItems([]); setSelected(''); setSearchText(''); setLoadError(''); setLoading(true); setLayout(defaultLayout(kind)); setTitleX(['products', 'services', 'solutions'].includes(kind) ? '53' : '7'); setTitleY(kind === 'events' ? '58' : '65'); setSource(kind); }}>{SOURCES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
              <div className="relative space-y-1 text-sm">
                <label htmlFor="social-content-search" className="font-semibold">Rechercher par titre ou ID</label>
                <div className="relative">
                  <Search className="ad-search-ico h-4 w-4" />
                  <input id="social-content-search" className="ad-input ad-input-icon w-full" role="combobox" aria-autocomplete="list" aria-controls="social-content-options" aria-expanded={searchOpen && filteredItems.length > 0} value={searchText} placeholder={loading ? 'Chargement des contenus…' : 'Titre, ID ou slug'} onFocus={() => setSearchOpen(true)} onBlur={() => window.setTimeout(() => setSearchOpen(false), 120)} onChange={(e) => { setSearchText(e.target.value); setSelected(''); setSearchOpen(true); }} />
                  {searchOpen && filteredItems.length > 0 && <div id="social-content-options" role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-[var(--ad-line)] bg-[var(--ad-bg)] p-1 shadow-2xl">
                    {filteredItems.map(({ item, value, label }) => {
                      const thumb = mediaPath(item.image) || mediaPath(item.coverImage) || mediaPath(item.thumbnail) || mediaPath(item.media);
                      return <button key={value} type="button" role="option" aria-selected={selected === value} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-black/5 dark:hover:bg-white/5" onMouseDown={(event) => event.preventDefault()} onClick={() => { setSelected(value); setSearchText(label); setSearchOpen(false); }}>
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element -- Article thumbnails may use any configured media host.
                          <img src={thumb} alt="" className="h-10 w-14 rounded object-cover" />
                        ) : <span className="grid h-10 w-14 place-items-center rounded bg-black/5 dark:bg-white/5"><ImageIcon className="h-4 w-4" /></span>}
                        <span className="min-w-0"><span className="block truncate font-semibold">{label}</span><span className="block truncate text-xs opacity-70">ID {String(item.id ?? '—')} · {String(item.slug ?? '')}</span></span>
                      </button>;
                    })}
                  </div>}
                </div>
                {loading && <span className="block text-xs opacity-70">Chargement des contenus publiés…</span>}
                {loadError && <span role="alert" className="block text-xs text-red-600">{loadError}</span>}
                {!loading && !loadError && !items.length && <span className="block text-xs opacity-70">Aucun contenu publié trouvé pour ce type.</span>}
              </div>
            </div>
            {previewItem && <div className="grid gap-3 rounded-xl border border-[var(--ad-line)] p-3 sm:grid-cols-[160px_1fr]">
              <div className="aspect-video overflow-hidden rounded-lg bg-black/5 dark:bg-white/5">{sourceImage ? (
                // eslint-disable-next-line @next/next/no-img-element -- The source image is selected from existing CMS records.
                <img src={sourceImage} alt={`Image source : ${String(previewItem.title || previewItem.name || '')}`} className="h-full w-full object-cover" />
              ) : <div className="grid h-full place-items-center text-xs opacity-60"><ImageIcon className="mb-1 h-5 w-5" />Pas d’image sur la fiche</div>}</div>
              <div className="min-w-0 self-center"><div className="text-xs font-bold uppercase tracking-wide opacity-60">Image et métadonnées du contenu sélectionné</div><div className="mt-1 truncate font-bold">{String(previewItem.title || previewItem.name || 'Sans titre')}</div><div className="mt-1 text-xs opacity-70">ID {String(previewItem.id ?? '—')} · {String(previewItem.slug ?? '')}</div>
                {resolvedIsCurrent && resolvedContent.contentLocale !== renderLocale && <div className="mt-2 text-xs text-amber-700">Aucune traduction « {renderLocale} » n’est associée à cette fiche. Aperçu de la version par défaut.</div>}
                {isResolvingContent && <div className="mt-2 text-xs opacity-70">Chargement de la traduction…</div>}
                {source === 'events' && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">{formattedDate && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{formattedDate}</span>}{(previewItem.location || previewItem.venue) && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{String(previewItem.location || previewItem.venue)}</span>}</div>}
                {['services', 'solutions', 'products'].includes(source) && Boolean(previewItem.icon) && <div className="mt-2 text-xs">Icône configurée : <code>{String(previewItem.icon)}</code></div>}
              </div>
            </div>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm"><span className="font-semibold">Format de réseau social</span><select className="ad-select w-full" value={platform} onChange={(e) => setPlatform(e.target.value)}>{FORMATS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Habillage selon le contenu</span><select className="ad-select w-full" value={layout} onChange={(e) => { setLayout(e.target.value); setTitleX(e.target.value === 'split-left' ? '53' : e.target.value === 'split-right' ? '47' : align === 'center' ? '50' : align === 'right' ? '93' : '7'); }}>{LAYOUTS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm"><span className="font-semibold">Thème d’habillage</span><select className="ad-select w-full" value={theme} onChange={(e) => { const next = e.target.value; const custom = visualDesigns.find((design) => `design:${design.id}` === next); setTheme(next); setColors(custom ? { bg: custom.colors.background, bg2: custom.colors.primary, accent: custom.colors.accent, textColor: custom.colors.foreground } : next.startsWith('glass-') ? GLASS_PALETTES[glassPalette].colors : SOCIAL_THEMES[next] || DEFAULT_COLORS); }}><optgroup label="Palettes de couleurs">{[['sari','SARI · marque'],['clinical','Clinique claire'],['midnight','Minuit'],['editorial','Éditorial'],['aurora','Aurore'],['lime','Citron vert']].map(([id,label]) => <option key={id} value={id}>{label}</option>)}</optgroup><optgroup label="Groupe Glass · verre dépoli bleu & vert">{COMPOSITION_THEMES.filter(([id]) => id.startsWith('glass-')).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</optgroup><optgroup label="Autres compositions graphiques">{COMPOSITION_THEMES.filter(([id]) => !id.startsWith('glass-')).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</optgroup>{visualDesigns.length > 0 && <optgroup label="Mes modèles personnalisés">{visualDesigns.map((design) => <option key={design.id} value={`design:${design.id}`}>{design.name}</option>)}</optgroup>}</select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Format de date</span><select className="ad-select w-full" value={dateFormat} onChange={(e) => setDateFormat(e.target.value)}><option value="short">Court · {previewFormat('short', renderLocale as SupportedLocale)}</option><option value="site">Comme les paramètres du site · {dateSettings.format}</option>{DATE_FORMAT_PRESETS.filter((preset) => preset.value !== 'short').map((preset) => <option key={preset.value} value={preset.value}>{preset.value} · {previewFormat(preset.value, renderLocale as SupportedLocale)}</option>)}</select><a className="text-xs underline" href={`/${locale}/admin/settings?tab=dates`}>Configurer le format général des dates</a></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Langue du rendu</span><select className="ad-select w-full" value={renderLocale} onChange={(e) => { const next = e.target.value; setRenderLocale(next); applyDirection(next === 'ar' ? 'rtl' : 'ltr'); }}><option value="fr">Français</option><option value="en">English</option><option value="ar">العربية</option></select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Direction du texte</span><select className="ad-select w-full" value={direction} onChange={(e) => applyDirection(e.target.value)}><option value="ltr">Gauche à droite · LTR</option><option value="rtl">Droite à gauche · RTL</option></select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Police configurée ou Google Fonts</span><select className="ad-select w-full" value={font} onChange={(e) => { setFont(e.target.value); setCustomFont(''); }}>{['Inter','Cairo','Arial','Roboto','Open Sans','Montserrat','Lato','Poppins'].map((name) => <option key={name}>{name}</option>)}</select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Police personnalisée (nom de famille)</span><input className="ad-input w-full" value={customFont} maxLength={64} placeholder="Ex. Police configurée ou Google Fonts" onChange={(e) => setCustomFont(e.target.value)} /></label>
              <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Taille des textes</span><span>{Math.round(Number(titleScale) * 100)}%</span></span><input className="w-full" type="range" min="0.65" max="1.6" step="0.05" value={titleScale} onChange={(e) => setTitleScale(e.target.value)} /></label>
              <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={gridBackground} onChange={(e) => setGridBackground(e.target.checked)} /> Fond en grille, placement sur la grille</label>
            </div>
            {effectiveTheme.startsWith('glass-') && <div className="grid gap-3 rounded-xl border border-[var(--ad-line)] p-3 sm:grid-cols-3">
              <div className="sm:col-span-3"><div className="font-bold">Placement du modèle Glass</div><p className="text-xs opacity-70">Déplacez les éléments principaux sans modifier le contenu de la fiche.</p></div>
              <label className="space-y-1 text-sm"><span className="font-semibold">Palette Glass</span><select className="ad-select w-full" value={glassPalette} onChange={(event) => { const next = event.target.value as keyof typeof GLASS_PALETTES; setGlassPalette(next); setColors(GLASS_PALETTES[next].colors); }}>{Object.entries(GLASS_PALETTES).map(([value, palette]) => <option key={value} value={value}>{palette.label}</option>)}</select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Logo et marque</span><select className="ad-select w-full" value={glassLogoPosition} onChange={(event) => setGlassLogoPosition(event.target.value)}>{[['top-left','Haut gauche'],['top-right','Haut droite'],['bottom-left','Bas gauche'],['bottom-right','Bas droite'],['center','Centre']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Titre</span><select className="ad-select w-full" value={glassTitlePosition} onChange={(event) => setGlassTitlePosition(event.target.value)}>{[['top-left','Haut gauche'],['top-right','Haut droite'],['bottom-left','Bas gauche'],['bottom-right','Bas droite'],['center','Centre']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Description</span><select className="ad-select w-full" value={glassSummaryPosition} onChange={(event) => setGlassSummaryPosition(event.target.value)}>{[['auto','Avec le titre'],['top-left','Haut gauche'],['top-right','Haut droite'],['bottom-left','Bas gauche'],['bottom-right','Bas droite'],['center','Centre']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label className="inline-flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" checked={glassLogoPanel} onChange={(event) => setGlassLogoPanel(event.target.checked)} /> Fond verre dépoli derrière le logo (désactivé par défaut)</label>
              <label className="space-y-1 text-sm sm:col-span-3"><span className="flex justify-between font-semibold"><span>Intensité du flou de verre</span><span>{glassBlur} px</span></span><input className="w-full sm:max-w-sm" type="range" min="0" max="36" step="2" value={glassBlur} onChange={(event) => setGlassBlur(Number(event.target.value))} /></label>
            </div>}
            {effectiveTheme === 'carte-service' && <label className="block space-y-1 rounded-lg border border-[var(--ad-line)] p-3 text-sm"><span className="font-semibold">Icône du modèle service</span><select className="ad-select w-full" value={customIcon} onChange={(event) => setCustomIcon(event.target.value)}><option value="">Utiliser l’icône de la fiche{contentIcon(previewItem) ? ` · ${contentIcon(previewItem)}` : ' · stethoscope par défaut'}</option><option value="__none__">Aucune icône</option>{SOCIAL_ICON_CHOICES.map((name) => <option key={name} value={name}>{name}</option>)}</select><span className="text-xs opacity-70">Ce sélecteur est visible directement avec le modèle. L’icône sélectionnée est dessinée dans le PNG sans carré de fond.</span></label>}
            <div className="grid gap-2 sm:grid-cols-2">{colorField('Fond principal', 'bg')}{colorField('Dégradé', 'bg2')}{colorField('Accent du site', 'accent')}{colorField('Texte', 'textColor')}</div>
            <details className="rounded-lg border border-[var(--ad-line)] p-3">
              <summary className="cursor-pointer text-sm font-bold">Effets, transparence, cadres et bordures</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm"><span className="font-semibold">Calque de couleur</span><select className="ad-select w-full" value={effect} onChange={(e) => setEffect(e.target.value)}>{EFFECTS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
                {simpleColorField('Couleur du calque', effectColor, setEffectColor)}
                <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Opacité du calque</span><span>{Math.round(Number(effectOpacity) * 100)}%</span></span><input className="w-full" type="range" min="0" max="0.9" step="0.02" value={effectOpacity} onChange={(e) => setEffectOpacity(e.target.value)} /></label>
                <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Transparence de l’image</span><span>{Math.round(Number(imageOpacity) * 100)}%</span></span><input className="w-full" type="range" min="0.1" max="1" step="0.05" value={imageOpacity} onChange={(e) => setImageOpacity(e.target.value)} /></label>
                {simpleColorField('Couleur de bordure', borderColor, setBorderColor)}
                <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Épaisseur de bordure</span><span>{borderWidth}px</span></span><input className="w-full" type="range" min="0" max="36" step="1" value={borderWidth} onChange={(e) => setBorderWidth(e.target.value)} /></label>
                <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Arrondi du cadre</span><span>{borderRadius}px</span></span><input className="w-full" type="range" min="0" max="180" step="4" value={borderRadius} onChange={(e) => setBorderRadius(e.target.value)} /></label>
                <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Arrondi des blocs carrés</span><span>{blockRadius}px</span></span><input className="w-full" type="range" min="0" max="100" step="4" value={blockRadius} onChange={(e) => setBlockRadius(e.target.value)} /></label>
              </div>
            </details>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm"><span className="font-semibold">Alignement du texte</span><select className="ad-select w-full" value={align} onChange={(e) => { const value = e.target.value; setAlign(value); setTitleX(value === 'center' ? (layout === 'split-left' ? '70' : layout === 'split-right' ? '28' : '50') : value === 'right' ? (layout === 'split-left' ? '93' : layout === 'split-right' ? '47' : '93') : (layout === 'split-left' ? '53' : '7')); }}><option value="left">Gauche</option><option value="center">Centré</option><option value="right">Droite</option></select></label>
              <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Voile / contraste</span><span>{Math.round(Number(overlay) * 100)}%</span></span><input className="w-full" type="range" min="0" max="0.88" step="0.04" value={overlay} onChange={(e) => setOverlay(e.target.value)} /></label>
              <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Position horizontale du titre</span><span>{titleX}%</span></span><input className="w-full" type="range" min="5" max="95" step="5" value={titleX} onChange={(e) => setTitleX(e.target.value)} /></label>
              <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Position verticale du titre</span><span>{titleY}%</span></span><input className="w-full" type="range" min="15" max="90" step="5" value={titleY} onChange={(e) => setTitleY(e.target.value)} /></label>
            </div>
            <label className="block space-y-1 text-sm"><span className="font-semibold">URL du QR (facultatif; vide = URL de la fiche)</span><input className="ad-input w-full" type="url" placeholder="https://exemple.com/fr/news/mon-article" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} /> Afficher le logo et le nom de marque</label>
              <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={includeQr} onChange={(e) => setIncludeQr(e.target.checked)} /> QR code vers la page</label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Position du logo</span><select className="ad-select w-full" value={logoPosition} onChange={(e) => setLogoPosition(e.target.value)}><option value="top-left">Haut gauche</option><option value="top-right">Haut droite</option><option value="bottom-left">Bas gauche</option><option value="bottom-right">Bas droite</option></select></label>
              {includeQr && <label className="space-y-1 text-sm"><span className="font-semibold">Position du QR code</span><select className="ad-select w-full" value={qrPosition} onChange={(e) => setQrPosition(e.target.value)}><option value="top-left">Haut gauche</option><option value="top-right">Haut droite</option><option value="bottom-left">Bas gauche</option><option value="bottom-right">Bas droite</option></select></label>}
            </div>
            <div className="space-y-3 rounded-lg border border-[var(--ad-line)] p-3 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">Logo du visuel</span>
                {(customLogo || brand.logo) && <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- Logo can be a GED asset or a configured URL. */}
                  <img src={mediaPath(customLogo) || customLogo || String(brand.logo)} alt={`Logo ${effectiveBrandTitle || 'du site'}`} className="h-12 max-w-40 rounded bg-white p-1 object-contain" />
                  <span className="text-xs opacity-70">{customLogo ? 'Logo personnalisé' : 'Logo du site'}</span>
                </>}
                {!customLogo && !brand.logo && <span className="text-xs opacity-70">Aucun logo défini; sélectionnez-en un ou importez un fichier.</span>}
                <button type="button" className="ad-btn ad-btn-ghost" onClick={() => setLogoPickerOpen(true)}><FolderOpen className="h-4 w-4" /> Choisir dans la GED</button>
                <label className="ad-btn ad-btn-ghost cursor-pointer">
                  <Upload className="h-4 w-4" /> {uploadingLogo ? 'Importation…' : 'Importer un fichier'}
                  <input type="file" accept="image/*" className="hidden" disabled={uploadingLogo} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void uploadLogo(file); }} />
                </label>
                {customLogo && <button type="button" className="text-xs underline" onClick={() => setCustomLogo('')}>Revenir au logo du site</button>}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-sm"><span className="font-semibold">Nom affiché avec le logo</span><input className="ad-input w-full" value={customBrandTitle} maxLength={48} placeholder={String(brand.title || 'Nom de la marque')} onChange={(event) => setCustomBrandTitle(event.target.value)} /></label>
                <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Taille du logo</span><span>{Math.round(Number(logoScale) * 100)}%</span></span><input className="w-full" type="range" min="0.5" max="2.5" step="0.05" value={logoScale} onChange={(event) => setLogoScale(event.target.value)} /></label>
                <label className="space-y-1 text-sm"><span className="flex justify-between font-semibold"><span>Taille du nom</span><span>{Math.round(Number(brandScale) * 100)}%</span></span><input className="w-full" type="range" min="0.5" max="2" step="0.05" value={brandScale} onChange={(event) => setBrandScale(event.target.value)} /></label>
              </div>
            </div>
            <details className="rounded-lg border border-[var(--ad-line)] p-3" open={effectiveTheme === 'carte-service' || effectiveTheme === 'carte-produit'}>
              <summary className="cursor-pointer text-sm font-bold">Textes, numéro, icône, prix ou image personnalisés</summary>
              <div className="mt-3 grid gap-3">
                <label className="space-y-1 text-sm"><span>Titre de remplacement</span><input className="ad-input w-full" maxLength={180} value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} /></label>
                {['articles', 'announcements', 'tips', 'events', 'products', 'services', 'solutions'].includes(source) && <label className="space-y-1 text-sm"><span>Sujet / catégorie (badge)</span><input className="ad-input w-full" maxLength={72} placeholder={String(previewItem?.sujet || previewItem?.category || previewItem?.classification || '')} value={customSubject} onChange={(e) => setCustomSubject(e.target.value)} /></label>}
                <label className="space-y-1 text-sm"><span>Chapô / résumé / texte du bloc</span><textarea className="ad-input w-full" rows={2} maxLength={500} value={customSummary} onChange={(e) => setCustomSummary(e.target.value)} /></label>
                {effectiveTheme === 'carte-service' && <label className="space-y-1 text-sm"><span>Numéro affiché sur la carte</span><input className="ad-input w-full" maxLength={12} placeholder="01" value={customNumber} onChange={(e) => setCustomNumber(e.target.value)} /></label>}
                {source === 'products' && <label className="space-y-1 text-sm"><span>Libellé de prix de remplacement (ex. « Sur devis »; vide = aucun badge)</span><input className="ad-input w-full" maxLength={48} placeholder={previewItem?.price != null ? String(previewItem.price) : 'Sur devis'} value={customPriceLabel} onChange={(e) => setCustomPriceLabel(e.target.value)} /><span className="text-xs opacity-70">Le prix du produit est prioritaire; ce libellé ne s’affiche qu’en l’absence de prix.</span></label>}
                <label className="space-y-1 text-sm"><span>Image GED de remplacement (/uploads/...)</span><input className="ad-input w-full" placeholder="/uploads/news/visuel.jpg" value={customImage} onChange={(e) => setCustomImage(e.target.value)} /></label>
              </div>
            </details>
          </> : <>
            {tab === 'qr' ? <div className="space-y-3 rounded-xl border border-[var(--ad-line)] p-3">
              <label className="block space-y-1 text-sm"><span className="font-semibold">Type de code QR</span><select className="ad-select w-full" value={qrType} onChange={(event) => setQrType(event.target.value)}>{QR_PAYLOAD_TYPES.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}</select></label>
              {qrType === 'url' && <label className="block space-y-1 text-sm"><span className="font-semibold">Adresse du site / URL</span><input className="ad-input w-full" type="url" placeholder="https://exemple.dz" value={qrData} maxLength={1500} onChange={(event) => setQrData(event.target.value)} /></label>}
              {qrType === 'vcard' && <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm"><span>Nom complet</span><input className="ad-input w-full" autoComplete="name" maxLength={120} value={qrName} onChange={(event) => setQrName(event.target.value)} /></label>
                <label className="space-y-1 text-sm"><span>Organisation</span><input className="ad-input w-full" autoComplete="organization" maxLength={120} value={qrOrganization} onChange={(event) => setQrOrganization(event.target.value)} /></label>
                <label className="space-y-1 text-sm"><span>Fonction</span><input className="ad-input w-full" maxLength={100} value={qrTitle} onChange={(event) => setQrTitle(event.target.value)} /></label>
                <label className="space-y-1 text-sm"><span>Téléphone</span><input className="ad-input w-full" type="tel" autoComplete="tel" maxLength={40} value={qrPhone} onChange={(event) => setQrPhone(event.target.value)} /></label>
                <label className="space-y-1 text-sm"><span>E-mail</span><input className="ad-input w-full" type="email" autoComplete="email" maxLength={160} value={qrEmail} onChange={(event) => setQrEmail(event.target.value)} /></label>
                <label className="space-y-1 text-sm"><span>Site web</span><input className="ad-input w-full" type="url" placeholder="https://exemple.dz" maxLength={300} value={qrWebsite} onChange={(event) => setQrWebsite(event.target.value)} /></label>
                <label className="space-y-1 text-sm sm:col-span-2"><span>Adresse</span><input className="ad-input w-full" autoComplete="street-address" maxLength={200} value={qrAddress} onChange={(event) => setQrAddress(event.target.value)} /></label>
                <label className="space-y-1 text-sm sm:col-span-2"><span>Note</span><textarea className="ad-input w-full" rows={2} maxLength={250} value={qrNote} onChange={(event) => setQrNote(event.target.value)} /></label>
              </div>}
              {qrType === 'email' && <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm"><span>Adresse e-mail</span><input className="ad-input w-full" type="email" placeholder="contact@exemple.dz" value={qrEmail} maxLength={160} onChange={(event) => setQrEmail(event.target.value)} /></label><label className="space-y-1 text-sm"><span>Objet</span><input className="ad-input w-full" maxLength={120} value={qrSubject} onChange={(event) => setQrSubject(event.target.value)} /></label><label className="space-y-1 text-sm sm:col-span-2"><span>Message prérempli (facultatif)</span><textarea className="ad-input w-full" rows={2} maxLength={400} value={qrMessage} onChange={(event) => setQrMessage(event.target.value)} /></label></div>}
              {qrType === 'phone' && <label className="block space-y-1 text-sm"><span className="font-semibold">Numéro de téléphone</span><input className="ad-input w-full" type="tel" placeholder="+213..." value={qrPhone} maxLength={40} onChange={(event) => setQrPhone(event.target.value)} /></label>}
              {qrType === 'sms' && <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm"><span>Numéro de téléphone</span><input className="ad-input w-full" type="tel" placeholder="+213..." value={qrPhone} maxLength={40} onChange={(event) => setQrPhone(event.target.value)} /></label><label className="space-y-1 text-sm sm:col-span-2"><span>Message prérempli</span><textarea className="ad-input w-full" rows={3} maxLength={400} value={qrMessage} onChange={(event) => setQrMessage(event.target.value)} /></label></div>}
              {qrType === 'wifi' && <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm"><span>Nom du réseau (SSID)</span><input className="ad-input w-full" autoComplete="off" maxLength={100} value={qrSsid} onChange={(event) => setQrSsid(event.target.value)} /></label><label className="space-y-1 text-sm"><span>Sécurité</span><select className="ad-select w-full" value={qrSecurity} onChange={(event) => setQrSecurity(event.target.value)}><option value="WPA">WPA / WPA2</option><option value="WEP">WEP</option><option value="nopass">Réseau ouvert · sans mot de passe</option></select></label>{qrSecurity !== 'nopass' && <label className="space-y-1 text-sm"><span>Mot de passe Wi-Fi</span><input className="ad-input w-full" type="password" autoComplete="new-password" maxLength={100} value={qrPassword} onChange={(event) => setQrPassword(event.target.value)} /></label>}<label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={qrHidden} onChange={(event) => setQrHidden(event.target.checked)} /> Réseau masqué</label></div>}
              {qrType === 'text' && <label className="block space-y-1 text-sm"><span className="font-semibold">Texte à encoder</span><textarea className="ad-input w-full" rows={4} maxLength={1500} placeholder="Saisissez le texte à partager" value={qrData} onChange={(event) => setQrData(event.target.value)} /></label>}
              <label className="block max-w-xs space-y-1 text-sm"><span className="font-semibold">Taille de l’image (px)</span><select className="ad-select w-full" value={qrSize} onChange={(e) => setQrSize(e.target.value)}>{['256', '512', '768', '1024'].map((x) => <option key={x}>{x}</option>)}</select></label>
              {!qrPayload && <p aria-live="polite" className="text-xs opacity-70">Renseignez les champs du type choisi pour générer le code (limite : 2 048 caractères encodés).</p>}
            </div> : <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm"><span className="font-semibold">Donnée à encoder</span><input className="ad-input w-full" value={codeData} onChange={(e) => setCodeData(e.target.value)} maxLength={2048} /></label>
              <label className="space-y-1 text-sm"><span className="font-semibold">Type</span><select className="ad-select w-full" value={codeType} onChange={(e) => setCodeType(e.target.value)}>{BARCODE_TYPES.map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label>
            </div>}
            <div className="grid gap-2 sm:grid-cols-2">{simpleColorField('Couleur du code', codeColor, setCodeColor)}{simpleColorField('Fond', codeBg, setCodeBg)}</div>
          </>}
          <div className="flex flex-wrap gap-2 border-t border-[var(--ad-line)] pt-3">
            <button className="ad-btn ad-btn-primary" onClick={() => setPreviewVersion((value) => value + 1)} disabled={!imageEndpoint}><RefreshCw className="h-4 w-4" /> Actualiser</button>
            <button className="ad-btn ad-btn-ghost" onClick={() => void copyUrl()} disabled={!absolute}>{copyDone ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copyDone ? 'URL copiée' : 'Copier l’URL API'}</button>
            {absolute && <a className="ad-btn ad-btn-ghost" href={absolute} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Ouvrir l’image</a>}
            {absolute && <a className="ad-btn ad-btn-ghost" href={absolute} download><Download className="h-4 w-4" /> Télécharger</a>}
            {tab === 'social' && <button className="ad-btn ad-btn-ghost" title="Le rendu s’ouvre comme un calque image déplaçable/redimensionnable; ajoutez ensuite texte, HTML/CSS, SVG/icônes, formes, graphiques et filtres." onClick={() => void openInCanvas()} disabled={sendingToCanvas || !selected}><Wand2 className="h-4 w-4" /> {sendingToCanvas ? 'Préparation…' : 'Ouvrir dans l’atelier graphique'}</button>}
            {tab === 'social' && <button className="ad-btn ad-btn-primary" onClick={scheduleFromStudio} disabled={!selected}><CalendarDays className="h-4 w-4" /> Programmer ce contenu</button>}
          </div>
          {studioError && <p role="alert" className="mt-2 text-sm text-red-600">{studioError}</p>}
        </section>

        <section className="ad-card flex min-h-[360px] flex-col p-4">
          <h2 className="mb-3 text-lg font-black">Aperçu du rendu</h2>
          <div className="grid min-h-[290px] flex-1 place-items-center overflow-hidden border border-[var(--ad-line)] p-3" style={{ background: '#FFFFFF' }}>
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- The URL is a dynamic binary API preview.
              <img key={imageUrl} src={imageUrl} alt="Aperçu du visuel généré" className="max-h-[560px] max-w-full object-contain" />
            ) : <p className="text-sm" style={{ color: 'var(--ad-muted)' }}>{isResolvingContent ? 'Chargement de la traduction et de l’aperçu…' : 'Choisissez un contenu et un format pour afficher l’aperçu.'}</p>}
          </div>
          {absolute && <div className="mt-3"><div className="mb-1 text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--ad-muted)' }}>URL publique de l’API</div><code className="block break-all rounded-lg bg-black/5 p-2 text-xs dark:bg-white/5">{absolute}</code></div>}
          {tab === 'social' && <p className="mt-2 text-xs" style={{ color: 'var(--ad-muted)' }}>Paramètres API : source et identifiant dans le chemin, puis plateforme, couleurs, alignement, voile et QR dans la query string. Le contenu doit être publié.</p>}
        </section>
      </div>
      {logoPickerOpen && <GedPicker accept="image/*" onClose={() => setLogoPickerOpen(false)} onPick={(url) => { setCustomLogo(url); setLogoPickerOpen(false); }} />}
    </div>
  );
}
