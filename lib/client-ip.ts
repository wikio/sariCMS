/**
 * Résolution de l'IP cliente derrière un proxy inverse (Traefik/Coolify,
 * nginx, CDN…).
 *
 * Le proxy **append** son adresse en fin de `x-forwarded-for` (comportement
 * par défaut de Traefik, nginx `$proxy_add_x_forwarded_for`, Caddy). Un
 * client malveillant ne peut que **préfixer** des fausses adresses : lire la
 * dernière entrée (la plus proche du serveur) rend le clé de rate-limit
 * infalsifiable. Lire la première — comme un `split(',')[0]` naïf — laissait
 * l'attaquant choisir son seau à chaque requête (contournement confirmé par
 * test : 15 requêtes avec préfixe rotatif → 0×429 au lieu de 429 après la
 * limite).
 *
 * `TRUSTED_PROXY_HOPS` = nombre de sauts de proxy de confiance devant
 * l'application (1 par défaut = Coolify/Traefik ou nginx seul ; 2 si un CDN
 * type Cloudflare est devant). La même variable est lue par Express
 * (`trust proxy`) côté Nest pour que les deux couches choisissent la même
 * entrée de la chaîne.
 */

export function trustedProxyHops(): number {
  const raw = Number(process.env.TRUSTED_PROXY_HOPS ?? '1');
  if (!Number.isFinite(raw) || raw < 0) return 1;
  return Math.min(Math.trunc(raw), 10);
}

/**
 * Entrée de confiance d'une chaîne `x-forwarded-for`, ou `undefined` si la
 * chaîne est absente (ou si aucun saut de confiance n'est configuré).
 */
export function resolveForwardedIp(header: string | null | undefined): string | undefined {
  if (!header) return undefined;
  const parts = header.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return undefined;
  const hops = trustedProxyHops();
  if (hops === 0) return undefined;
  return parts[Math.max(0, parts.length - hops)];
}
