/**
 * /api/storage/{uploads|canvas}/{...chemin} — les fichiers publics écrits à
 * l'exécution (médias GED, gabarits du canvas).
 *
 * Pourquoi une route et pas le dossier `public/` : Next ne sert statiquement
 * que les fichiers présents dans `public/` **au démarrage** du serveur. Un dépôt
 * fait depuis l'administration après le démarrage n'existe pour lui que si le
 * serveur redémarre ; et depuis que la GED peut vivre hors du dépôt
 * (`SARICMS_STORAGE_ROOT`, `SARICMS_UPLOADS_DIR`, `SARI_GED_ROOT`…, voir
 * `lib/storage-paths.mjs`), le dossier `public/` de la release n'est plus du
 * tout l'endroit où les fichiers atterrissent.
 *
 * `next.config.mjs` réécrit donc `/uploads/:path*` et `/canvas/:path*` vers ici
 * en `beforeFiles` (avant le contrôle du système de fichiers), ce qui sert la
 * zone de stockage résolue à chaud, sans redémarrage. En déploiement Nginx, le
 * vhost peut continuer de servir le même dossier directement — les deux
 * chemins lisent la même arborescence.
 *
 * Lecture seule : toutes les écritures passent par les routes d'administration.
 */
import { NextRequest } from 'next/server';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { storageDir } from '@/lib/storage-paths.mjs';
import { mimeOf } from '@/lib/ged/prefix.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Un fichier servi reste borné comme un dépôt GED. */
const MAX_BYTES = 50 * 1024 * 1024;

/**
 * Même politique que le bloc `/uploads/:path*` de `next.config.mjs` : un SVG
 * est un document, et un document peut contenir du script. La réponse le rend
 * inerte, y compris si l'URL est atteinte par `/api/storage/...` plutôt que par
 * la réécriture.
 */
const MEDIA_CSP = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "img-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * `mimeOf` (table de la GED) ne connaît que les médias ; les gabarits du canvas
 * sont des JSON, et rien d'autre n'est servi ici.
 */
function contentTypeOf(file: string): string {
  const extension = path.extname(file).toLowerCase();
  if (extension === '.json') return 'application/json; charset=utf-8';
  if (extension === '.txt') return 'text/plain; charset=utf-8';
  return mimeOf(extension);
}

function safeSegments(segments: string[] | undefined): string[] | null {
  if (!segments || !segments.length) return null;
  const clean: string[] = [];
  for (const raw of segments) {
    const segment = String(raw ?? '');
    if (!segment || segment === '.' || segment === '..') return null;
    if (segment.startsWith('.') || segment.includes('\0') || segment.includes(':')) return null;
    if (segment.includes('\\') || segment.includes('/')) return null;
    clean.push(segment);
  }
  return clean;
}

async function resolveTarget(area: 'uploads' | 'canvas', segments: string[] | undefined): Promise<string | null> {
  const parts = safeSegments(segments);
  if (!parts) return null;
  const root = path.resolve(storageDir(area));
  const target = path.resolve(root, ...parts);
  if (!target.startsWith(root + path.sep)) return null;
  // Un lien symbolique ne doit pas faire sortir de la racine configurée. La
  // racine elle-même peut être un lien (release → volume partagé) : on compare
  // donc deux chemins réels.
  try {
    const realRoot = await fs.realpath(root);
    const realTarget = await fs.realpath(target);
    if (realTarget !== realRoot && !realTarget.startsWith(realRoot + path.sep)) return null;
  } catch {
    return target; // inexistant : la lecture répondra 404
  }
  return target;
}

async function serve(request: NextRequest, area: 'uploads' | 'canvas', segments: string[] | undefined, withBody: boolean) {
  const target = await resolveTarget(area, segments);
  if (!target) return new Response('Chemin refusé', { status: 400 });

  let stats;
  try {
    stats = await fs.stat(target);
  } catch {
    return new Response('Fichier introuvable', { status: 404 });
  }
  if (!stats.isFile()) return new Response('Fichier introuvable', { status: 404 });
  if (stats.size > MAX_BYTES) return new Response('Fichier trop lourd', { status: 413 });

  const etag = `W/"${stats.size.toString(16)}-${Math.trunc(stats.mtimeMs).toString(16)}"`;
  const headers: Record<string, string> = {
    'Content-Type': contentTypeOf(target),
    'Content-Length': String(stats.size),
    'Content-Security-Policy': MEDIA_CSP,
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    // Un asset peut être réécrit sur place (ré-édition GED) : on revalide au lieu
    // d'imposer un cache long par erreur.
    'Cache-Control': 'public, max-age=0, must-revalidate',
    ETag: etag,
  };

  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers });
  }
  if (!withBody) return new Response(null, { status: 200, headers });

  const buffer = await fs.readFile(target);
  return new Response(new Uint8Array(buffer), { status: 200, headers });
}

export async function GET(request: NextRequest, context: { params: Promise<{ area: string; segments?: string[] }> }) {
  const { area, segments } = await context.params;
  if (area !== 'uploads' && area !== 'canvas') return new Response('Zone inconnue', { status: 404 });
  return serve(request, area, segments, true);
}

export async function HEAD(request: NextRequest, context: { params: Promise<{ area: string; segments?: string[] }> }) {
  const { area, segments } = await context.params;
  if (area !== 'uploads' && area !== 'canvas') return new Response('Zone inconnue', { status: 404 });
  return serve(request, area, segments, false);
}
