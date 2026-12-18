# Intégration API — applications tierces

Comment faire consommer l’API NestJS par **une autre application ou un autre site**, local ou distant, avec un accès **sécurisé par token** et **limité à des appels précis**. Deux voies complémentaires : l’une sans écrire une ligne de code, l’autre avec des clés dédiées, révocables une par une.

```text
Application tierce                      sariCMS
├─ serveur local   ── 127.0.0.1:3001 ──┐
├─ serveur distant ── https://… ────────┤──→  /api/v1/*  (NestJS)
└─ navigateur      ── https://… ────────┘      CORS_ORIGINS + CSP du site appelant
```

Dans les deux cas, l’API reste derrière `/api/v1`. La communication « comme en local » entre Next et Nest (réécriture vers `127.0.0.1:3001`) est indépendante de ce qui suit : une application externe peut appeler Nest **directement** (même hôte, port 3001) ou **via le domaine public** (rewrite Next ou sous-domaine API).

---

## 1. Voie A — compte de service + JWT (zéro nouveau code)

Le RBAC existant (`PermissionsGuard`) limite déjà chaque route à une permission `ressource:action`. Il suffit de lui donner un compte dédié.

1. **Administration → Utilisateurs** : créez un compte administrateur dédié (ex. `integration@votre-domaine`), mot de passe fort, 2FA recommandé si le flux le permet.
2. **Administration → Rôles & permissions** : créez un rôle sur mesure (ex. « Intégration catalogue ») qui ne coche **que** les droits nécessaires — par exemple `products:read` + `news:create`. Un rôle sans droit ne peut rien : toute autre route répond `403 Insufficient permissions`.
3. **Côté application** :

```bash
# 1. Connexion (une fois, puis refresh)
curl -s https://api.votre-domaine/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"integration@votre-domaine","password":"…"}'
# → { "accessToken": "…", "refreshToken": "…", "expiresIn": "15m" }

# 2. Appels protégés par le périmètre du rôle
curl -s https://api.votre-domaine/api/v1/news \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# 3. Renouvellement (rotation du refresh, TTL 7 jours)
curl -s https://api.votre-domaine/api/v1/auth/refresh \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH_TOKEN\"}"
```

| | |
|---|---|
| **Avantage** | Aucune ligne de code : audit, throttle et rôles existants. |
| **Limite** | Un mot de passe à gérer côté appelant ; le périmètre est `ressource:action`, pas URL exacte. |

---

## 2. Voie B — clés d’API par application (recommandée)

Chaque application reçoit **sa propre clé** (`sk_live_…`), révocable et régénérable indépendamment. Le serveur ne stocke que le **SHA-256** de la clé : une fuite de la table `api_keys` ne livre aucune clé utilisable.

### Créer une clé

**Administration → Clés API → Nouvelle clé** :

- **Nom** de l’application destinataire ;
- **Droits** : la grille ressource × action — c’est la limitation « à des appels précis ». Une clé ne peut *que* ce qui est coché ; tout le reste renvoie `403`. « Tout autoriser (`*`) » est à réserver aux cas extrêmes ;
- **Durée de vie** (jours) — optionnelle.

La valeur en clair s’affiche **une seule fois** à la création : copiez-la immédiatement, elle n’est plus jamais réaffichée.

### Utiliser une clé

L’en-tête `x-api-key` **remplace** `Authorization` (les deux ne se mélangent pas sur une même requête) :

```bash
# Depuis le serveur lui-même (« comme en local »)
curl -s http://127.0.0.1:3001/api/v1/public/products?locale=fr \
  -H 'x-api-key: sk_live_…'

# Depuis un serveur distant (pas de CORS : le CORS ne concerne que les navigateurs)
curl -s https://api.sarisysteme.com/api/v1/news \
  -H 'x-api-key: sk_live_…'

# Créer un article avec la portée news:create
curl -s -X POST https://api.sarisysteme.com/api/v1/news \
  -H 'x-api-key: sk_live_…' \
  -H 'Content-Type: application/json' \
  -d '{"title":"…","slug":"…","status":"draft","locale":"fr"}'
```

### Droits (`scopes`)

Même vocabulaire que les rôles : `ressource:action` avec les actions `create`, `read`, `update`, `delete`, `admin` (30 ressources — voir `backend/src/common/constants/permissions.ts`). Exemples :

| Scope | Effet |
|---|---|
| `products:read` | lue seule des produits (`GET /products` et `GET /products/:id`) |
| `news:create` | création d’articles uniquement |
| `coupons:admin` | toutes les actions sur les coupons |
| `*` | accès complet (équivalent super-admin) |

Toute route non couverte répond `403 Insufficient permissions` — la grammaire est celle du `PermissionsGuard` existant : **la clé ne peut littéralement rien faire d’autre**.

### Gérer

| Action | Effet |
|---|---|
| **Modifier** | renommer, changer les droits — la valeur de la clé reste valable |
| **Régénérer** | nouvelle valeur immédiatement, l’ancienne meurt sur-le-champ (mot de passe oublié, fuite) |
| **Révoquer** (état « Révoquée ») | la clé cesse de fonctionner sans être supprimée ; réactivation en un clic |
| **Supprimer** | envoi en corbeille |

**Dernière utilisation** s’affiche sur chaque ligne (rafraîchie au plus une fois par minute). Chaque création / modification / régénération est journalisée dans **Administration → Journal**.

### Garde-fous actifs

- **Throttle global** (120 req/min par IP par défaut, `THROTTLE_LIMIT` / `THROTTLE_TTL_SECONDS`) ;
- **Comparaison par empreinte SHA-256** — rien à comparer en clair, donc rien à deviner par timing ;
- **HTTPS obligatoire** en production : `x-api-key` traverse le réseau en clair sinon ;
- Les routes fermées par Nginx (`/api/v1/mail/internal`, `auth/forgot-password`, `orders`, `quotes`) restent inaccessibles de l’extérieur, clé ou pas, tant que le vhost de `deploy/nginx/saricms.conf` s’applique.

---

## 3. Applications navigateur (sites distants)

Une application qui appelle l’API **depuis un navigateur** (autre site) cumule trois conditions, en plus des clés/JWT :

1. **CORS** : son origine exacte doit figurer dans `CORS_ORIGINS` côté Nest (sans `/` final, virgules) ;
2. **CSP de son propre site** : sa règle `connect-src` doit autoriser l’origine de l’API (voir le correctif `connect-src … https://api.sarisysteme.com` dans `next.config.mjs` de ce dépôt — c’est la même logique à appliquer chez l’appelant) ;
3. **En-tête** : `x-api-key` ou `Authorization` selon la voie choisie.

Un appel **serveur à serveur** (Node, PHP, Python, cron…) n’est ni soumis à CORS ni à CSP : seules les requêtes de navigateur le sont.

---

## 4. Mettre en place sur une installation existante

Le support des clés touche au schéma et au catalogue de permissions :

```bash
# Backend — dépendances, compilation, client Prisma (driver mysql/postgres)
cd backend
npm ci && npm run build
npm run prisma:generate          # obligatoire si DB_DRIVER=mysql|postgres

# 1. Table api_keys (additif uniquement, ne touche à rien d'existant)
npm run db:schema-check          # inventaire des écarts
npm run db:schema-fix            # crée ce qui manque, dont api_keys

# 2. Permissions apiKeys:* + liens des rôles (base déjà en place)
mysql sari_cms < sql/fix-permissions.mysql.sql

# Frontend — écran d'administration
cd ..
npm ci && npm run build
```

- **Driver JSON** (démo) : rien à migrer, le fichier `storage/json/api_keys.json` est créé à la première utilisation ;
- **Installation neuve** : `schema.mysql.sql` et `seed.mysql.sql` livrés dans le dépôt contiennent déjà la table et les permissions ;
- **Rôles** : `super-admin` et `admin` reçoivent `apiKeys:*` (barème `ROLE_MATRIX`) ; `editor` et `viewer` non. Pour un rôle personnalisé, cochez la ressource *Clés API* dans **Rôles & permissions**.

Vérification rapide :

```bash
curl -s -H 'x-api-key: sk_live_VOTRE_CLE' https://VOTRE_DOMAINE/api/v1/health
# clé valide → 200 ; clé absente sur une route protégée → 401 ; clé invalide → 401 "Invalid API key"
```

---

## 5. Récapitulatif des voies

| | **A — Compte service** | **B — Clé d’API** |
|---|---|---|
| Sécurité | mot de passe + refresh rotatif (+2FA) | clé aléatoire, empreinte SHA-256, expiration |
| Granularité | rôle → `ressource:action` | scopes → `ressource:action` (identique) |
| Révocation | changer le mot de passe / désactiver le compte | révoquer ou régénérer **cette** clé, instantanément |
| Plusieurs applications | un compte par app (ou un partagé) | une clé par app, indépendantes |
| Travail à fournir | aucun | déjà implémenté (écran *Clés API*) |
| Recommandé pour | un unique consommateur interne | tout intégrateur, surtout plusieurs apps |
