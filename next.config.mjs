import createNextIntlPlugin from 'next-intl/plugin';

// ✅ Indiquez explicitement le chemin vers votre fichier de configuration i18n
const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const cmsInternal = (process.env.CMS_API_INTERNAL_URL || 'http://127.0.0.1:3001/api/v1').replace(/\/$/, '');

/**
 * Adresses légales courtes, renvoyées vers le document correspondant.
 *
 * Les liens du pied de page ont été écrits à la main, puis repris en base dans la
 * collection `menus` : on y trouve donc `/privacy` ou `/terms` côte à côte avec
 * `/legal/privacy`. Les documents, eux, n'ont qu'une adresse — `/legal/{type}` —
 * parce que c'est le `category` de la fiche qui décide (voir `lib/legal-docs.ts`).
 * Plutôt qu'un 404 pour un lien de menu, on adoube l'ancienne forme ; et
 * `permanent: false`, parce qu'un lien de pied de page se corrige en base et qu'une
 * redirection 301 collerait au navigateur pour dix ans.
 */
// Les langues du site, à tenir alignées sur `lib/i18n.ts` — next.config.mjs est lu
// par Node avant la compilation et ne peut pas importer un module TypeScript.
const LOCALES = ['fr', 'en', 'ar'];
const LEGAL_ALIASES = {
  // Confidentialité.
  privacy: 'privacy',
  confidentialite: 'privacy',
  'data-protection': 'privacy',
  'data-privacy': 'privacy',
  rgpd: 'privacy',
  cookies: 'privacy',
  // Conditions de vente.
  terms: 'conditions',
  cgv: 'conditions',
  'terms-and-conditions': 'conditions',
  'conditions-generales-de-vente': 'conditions',
  // Mentions légales.
  mentions: 'mentions',
  'mentions-legales': 'mentions',
  'legal-notice': 'mentions',
  'legal-mentions': 'mentions',
};
const legalRedirects = Object.entries(LEGAL_ALIASES).map(([from, to]) => ({
  source: `/:locale(${LOCALES.join('|')})/${from}`,
  destination: `/:locale/legal/${to}`,
  permanent: false,
}));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Next 16.5 écrit `AGENTS.md` à la racine au démarrage de `next dev` et de
  // `next build`. Le dépôt n'en veut pas (le fichier apparaîtrait comme un
  // changement non suivi à chaque lancement) et les deux options qui le
  // gouvernent sont explicites ici.
  agentRules: false,
  transpilePackages: ['grapesjs'],
  serverExternalPackages: ['@napi-rs/canvas', 'qrcode'],
  experimental: {
    agentUpgrade: false,
    // Next 16.3 active par défaut le cache disque persistant de Turbopack en
    // développement (`.next/dev/cache`). Un cache laissé par une session
    // précédente, relu après un redémarrage ou un changement de branche, est la
    // cause publiée des boucles de rechargement et des panics
    // `TurbopackInternalError` observés en `next dev` (vercel/next.js #100267,
    // #103018, #100291) : le serveur renvoie un message `restart` au premier
    // abonnement HMR, chaque onglet se recharge, se réabonne, et la boucle
    // repart. On le désactive donc par défaut en développement ; le démarrage à
    // froid est un peu plus lent, la session ne se coince plus. Réactiver :
    // SARICMS_TURBOPACK_FS_CACHE=1. Sans effet sur `next build`.
    turbopackFileSystemCacheForDev: process.env.SARICMS_TURBOPACK_FS_CACHE === '1',
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'sarisysteme.com' },
      { protocol: 'https', hostname: 'via.placeholder.com' },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://images.unsplash.com https://www.google.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' data: https://fonts.gstatic.com",
              "img-src 'self' data: https: blob:",
              "connect-src 'self' https://images.unsplash.com https://sarisysteme.com https://api.sarisysteme.com https://www.google.com",
              "frame-src 'self' https://www.google.com",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
              "media-src 'self'",
              "worker-src 'self' blob:",
              "manifest-src 'self'",
            ].join('; '),
          },
        ],
      },
      {
        // Un fichier déposé dans la GED est servi sur l'origine du site. Un SVG y
        // est un document, et un document peut contenir du script : cette règle le
        // rend inerte. Elle ne remplace pas le nettoyage à l'écriture
        // (`sanitizeSvgBuffer`, lib/upload-validation.ts) — elle est ce qui tient
        // encore quand le fichier est arrivé par un autre chemin qu'un dépôt : une
        // restauration, un scp, un collègui qui a glissé un `.svg` à la main.
        //
        // `default-src 'none'` autorise le tracé du SVG lui-même (formes, styles
        // internes) et refuse toute sortie : ni script, ni image distante, ni
        // exfiltration par requete d'une image d'un octet vers un hôte tiers.
        source: '/uploads/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'none'",
              "style-src 'unsafe-inline'",
              "img-src 'self' data:",
              "base-uri 'none'",
              "form-action 'none'",
              "frame-ancestors 'none'",
            ].join('; '),
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        // Même politique pour les gabarits du canvas : un fichier déposé dans
        // `public/canvas` (ou la zone de stockage résolue) est servi sur l'origine
        // du site ; s'il s'y trouve un SVG, il ne doit rien exécuter.
        source: '/canvas/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'none'",
              "style-src 'unsafe-inline'",
              "img-src 'self' data:",
              "base-uri 'none'",
              "form-action 'none'",
              "frame-ancestors 'none'",
            ].join('; '),
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        // Les images SVG générées à la volée par `/api/placeholder` sont des documents
        // vectoriels purs : cette CSP stricte empêche toute exécution de script ou
        // chargement externe si l'URL est ouverte directement dans un onglet.
        source: '/api/placeholder/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'none'",
              "style-src 'unsafe-inline'",
              "base-uri 'none'",
              "form-action 'none'",
              "frame-ancestors 'none'",
              'sandbox',
            ].join('; '),
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/api/placeholder',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'none'",
              "style-src 'unsafe-inline'",
              "base-uri 'none'",
              "form-action 'none'",
              "frame-ancestors 'none'",
              'sandbox',
            ].join('; '),
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/api/social-card',
        headers: [{ key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }],
      },
    ];
  },
  async redirects() {
    return legalRedirects;
  },
  async rewrites() {
    return {
      // Avant le contrôle du système de fichiers : les médias GED et les gabarits
      // du canvas sont écrits à l'exécution et peuvent vivre hors de `public/`
      // (`SARICMS_STORAGE_ROOT`, `SARICMS_UPLOADS_DIR`, `SARI_GED_ROOT`…, voir
      // `lib/storage-paths.mjs`). Next ne sert statiquement que le contenu de
      // `public/` connu au démarrage : ces deux préfixes publics passent donc par
      // une route qui lit la zone de stockage résolue à chaud. En Nginx, le vhost
      // peut servir le même dossier directement ; les deux lisent la même arborescence.
      beforeFiles: [
        { source: '/uploads/:path*', destination: '/api/storage/uploads/:path*' },
        { source: '/canvas/:path*', destination: '/api/storage/canvas/:path*' },
      ],
      afterFiles: [
        {
          source: '/api/v1/:path*',
          destination: `${cmsInternal}/:path*`,
        },
      ],
    };
  },
};

export default withNextIntl(nextConfig);
