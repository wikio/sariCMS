/**
 * Profils de sortie partagés par l’atelier social et l’atelier graphique.
 * Les dimensions sont celles du rendu de l’application; elles ne prétendent pas
 * remplacer les règles de placement ni les zones de sécurité propres aux réseaux.
 */
export const SOCIAL_PLATFORM_FORMATS = Object.freeze([
  { id: 'youtube', label: 'YouTube · miniature', width: 1280, height: 720, renderFormat: 'widescreen', category: 'video' },
  { id: 'youtube-banner', label: 'YouTube · bannière', width: 2560, height: 1440, renderFormat: 'widescreen', category: 'video' },
  { id: 'instagram', label: 'Instagram · publication carrée', width: 1080, height: 1080, renderFormat: 'square', category: 'social' },
  { id: 'instagram-story', label: 'Instagram · story / reel', width: 1080, height: 1920, renderFormat: 'story', category: 'social' },
  { id: 'facebook', label: 'Facebook · partage', width: 1200, height: 630, renderFormat: 'landscape', category: 'social' },
  { id: 'facebook-cover', label: 'Facebook · couverture', width: 1640, height: 624, renderFormat: 'landscape', category: 'social' },
  { id: 'linkedin', label: 'LinkedIn · partage', width: 1200, height: 627, renderFormat: 'landscape', category: 'social' },
  { id: 'x', label: 'X · publication', width: 1200, height: 675, renderFormat: 'widescreen', category: 'social' },
  { id: 'pinterest', label: 'Pinterest · épingle', width: 1000, height: 1500, renderFormat: 'portrait', category: 'social' },
  { id: 'og', label: 'Open Graph · aperçu web', width: 1200, height: 630, renderFormat: 'landscape', category: 'web' },
].map((format) => Object.freeze(format)));

export const SOCIAL_FORMAT_BY_ID = Object.freeze(
  Object.fromEntries(SOCIAL_PLATFORM_FORMATS.map((format) => [format.id, format])),
);
