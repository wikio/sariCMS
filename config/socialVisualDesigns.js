import { SOCIAL_PLATFORM_FORMATS } from './socialFormats.js';

/** Built-in styles available to both social-graphics tools. */
export const SOCIAL_BASE_DESIGNS = Object.freeze([
  ['glass-article-simple', 'Glass · article simple'],
  ['glass-article-complex', 'Glass · article détaillé'],
  ['glass-event', 'Glass · événement'],
  ['glass-product-simple', 'Glass · produit simple'],
  ['glass-product-complex', 'Glass · produit détaillé'],
  ['glass-collage', 'Glass · collage'],
  ['carte-editoriale', 'Carte éditoriale'],
  ['couverture-immersive', 'Couverture immersive'],
  ['carte-evenement', 'Carte événement'],
  ['carte-service', 'Carte service'],
  ['carte-produit', 'Carte produit'],
  ['banniere-split', 'Bannière séparée'],
  ['modular-grid', 'Grille modulaire'],
  ['editorial-grid', 'Grille éditoriale'],
  ['blueprint-grid', 'Grille technique'],
  ['presse-immersive', 'Presse immersive'],
  ['grille-plein-cadre', 'Grille plein cadre'],
  ['sans-photo-blocs', 'Sans photo · blocs'],
  ['sans-photo-minimal', 'Sans photo · minimal'],
].map(([id, label]) => Object.freeze({ id, label })));

/** Stable target IDs used by the social-card workshop's platform selector. */
export const SOCIAL_STUDIO_VARIANTS = Object.freeze(SOCIAL_PLATFORM_FORMATS.map((format) => Object.freeze({
  key: `studio:${format.id}`,
  label: `Atelier social · ${format.label}`,
  width: format.width,
  height: format.height,
})));

export const SOCIAL_DEFAULT_DESIGN_COLORS = Object.freeze({
  background: '#0B6470',
  primary: '#169EC9',
  secondary: '#0F9F6E',
  accent: '#0F9F6E',
  foreground: '#FFFFFF',
});

export const SOCIAL_DEFAULT_DESIGN_LAYOUT = Object.freeze({
  blocks: { image: true, logo: true, title: true, summary: true, topic: true, metadata: true },
  panelPosition: 'bottom-left',
  summaryPosition: 'auto',
  logoPosition: 'top-right',
  textAlign: 'start',
  panelShape: 'rounded',
  panelOpacity: 0.58,
  titleScale: 1,
  summaryScale: 1,
});

export function defaultSocialDesignVariants(publishingProfiles = []) {
  return [
    ...SOCIAL_STUDIO_VARIANTS,
    ...publishingProfiles.map((profile) => ({
      key: `publisher:${profile.id}`,
      label: `Programmation · ${profile.label}`,
      width: profile.width,
      height: profile.height,
    })),
  ];
}
