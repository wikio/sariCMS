export const SOCIAL_FORMATS = Object.freeze({
  square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1350 },
  landscape: { width: 1200, height: 630 },
  widescreen: { width: 1600, height: 900 },
  story: { width: 1080, height: 1920 },
});

export const SOCIAL_STYLE_PRESETS = Object.freeze({
  'modular-grid': { grid: true, pixelAccents: true, fullBleed: false, gridOpacity: 0.065, gridColor: 'foreground' },
  'editorial-grid': { grid: true, pixelAccents: false, fullBleed: false, gridOpacity: 0.045, gridColor: 'secondary' },
  'blueprint-grid': { grid: true, pixelAccents: false, fullBleed: false, gridOpacity: 0.12, gridColor: 'secondary' },
  'presse-immersive': { grid: false, pixelAccents: false, fullBleed: true, gradientOverlay: true },
  'carte-editoriale': { grid: false, pixelAccents: false, editorialCard: true, image: true, background: '#FFFFFF', primary: 'rgb(22, 158, 201)', accent: '#C6DA34', foreground: '#1B2A4A' },
  'couverture-immersive': { grid: false, pixelAccents: false, immersiveCover: true, image: true, background: '#1B2A4A', primary: 'rgb(22, 158, 201)', accent: '#C6DA34', foreground: '#FFFFFF' },
  'carte-evenement': { grid: false, pixelAccents: false, eventCard: true, image: true, background: '#FFFFFF', primary: 'rgb(22, 158, 201)', accent: '#C6DA34', foreground: '#1B2A4A' },
  'carte-service': { grid: false, pixelAccents: false, serviceCard: true, image: false, background: '#FFFFFF', primary: 'rgb(22, 158, 201)', accent: '#C6DA34', foreground: '#1B2A4A' },
  'carte-produit': { grid: false, pixelAccents: false, productCard: true, image: true, background: '#FFFFFF', primary: 'rgb(22, 158, 201)', accent: '#C6DA34', foreground: '#1B2A4A' },
  'banniere-split': { grid: false, pixelAccents: false, splitBanner: true, image: true, background: '#FFFFFF', primary: 'rgb(22, 158, 201)', accent: '#C6DA34', foreground: '#1B2A4A' },
  'grille-plein-cadre': { grid: true, pixelAccents: false, fullBleed: true, gradientOverlay: true, gridOverlay: true, gridOpacity: 0.035, gridColor: 'foreground' },
  'sans-photo-blocs': { grid: false, pixelAccents: false, image: false, blockComposition: true },
  'sans-photo-minimal': { grid: false, pixelAccents: false, image: false, minimalComposition: true },
  'glass-collage': { grid: false, pixelAccents: false, image: true, glassComposition: 'collage', background: '#0B6470', primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', foreground: '#FFFFFF' },
  'glass-article-simple': { grid: false, pixelAccents: false, image: true, glassComposition: 'article-simple', background: '#0B6470', primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', foreground: '#FFFFFF' },
  'glass-article-complex': { grid: false, pixelAccents: false, image: true, glassComposition: 'article-complex', background: '#0B6470', primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', foreground: '#FFFFFF' },
  'glass-event': { grid: false, pixelAccents: false, image: true, glassComposition: 'event', background: '#0B6470', primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', foreground: '#FFFFFF' },
  'glass-product-simple': { grid: false, pixelAccents: false, image: true, glassComposition: 'product-simple', background: '#0B6470', primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', foreground: '#FFFFFF' },
  'glass-product-complex': { grid: false, pixelAccents: false, image: true, glassComposition: 'product-complex', background: '#0B6470', primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', foreground: '#FFFFFF' },
});

export const DEFAULT_THEME = Object.freeze({
  primary: 'rgb(15, 159, 110)',
  secondary: 'rgb(22, 158, 201)',
  accent: 'rgb(234, 182, 22)',
  background: '#0B0D10',
  foreground: '#FFFFFF',
  mode: 'dark',
  style: 'modular-grid',
  direction: 'ltr',
  fontFamily: 'sans-serif',
  transparent: false,
});

// Templates contain layout/visibility choices only; rendering remains content-agnostic.
export const TEMPLATES_CONFIG = Object.freeze({
  article: {
    label: 'Article', image: true, topic: true, title: true, summary: true,
    date: true, location: true, qr: true, networks: true, accent: 'primary',
  },
  event: {
    label: 'Événement', image: true, topic: true, title: true, summary: true,
    date: true, location: true, qr: true, networks: true, accent: 'secondary',
    emphasize: ['date', 'location'],
  },
  product: {
    label: 'Produit', image: true, topic: true, title: true, summary: true,
    date: false, location: false, qr: true, networks: true, accent: 'accent',
  },
  service: {
    label: 'Service', image: true, topic: true, title: true, summary: true,
    date: false, location: false, qr: true, networks: true, accent: 'primary',
  },
  announcement: {
    label: 'Annonce', image: true, topic: true, title: true, summary: true,
    date: true, location: false, qr: true, networks: true, accent: 'accent',
  },
  job: {
    label: 'Offre d’emploi', image: true, topic: true, title: true, summary: true,
    date: true, location: true, qr: true, networks: true, accent: 'primary',
    emphasize: ['location', 'date'],
  },
  default: {
    label: 'Contenu', image: true, topic: true, title: true, summary: true,
    date: true, location: true, qr: true, networks: true, accent: 'primary',
  },
});

export const KIND_ALIASES = Object.freeze({
  news: 'article', articles: 'article', event: 'event', events: 'event',
  products: 'product', announcements: 'announcement', careers: 'job', jobs: 'job',
});

export function resolveSocialTemplate(kind) {
  const normalized = String(kind || 'default').trim().toLowerCase();
  const canonical = KIND_ALIASES[normalized] || normalized;
  return { kind: canonical, template: TEMPLATES_CONFIG[canonical] || TEMPLATES_CONFIG.default };
}
