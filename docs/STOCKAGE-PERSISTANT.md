# Stockage persistant — données modifiables, médias et volumes

Tout ce que l'administration écrit (données JSON, traductions, journaux, médias
GED, gabarits canvas) vit sur le système de fichiers. Les valeurs par défaut du
dépôt restent valables en développement local ; en production, ces dossiers
doivent vivre **hors du répertoire de la release** — sinon une reconstruction ou
un redéploiement les perd.

Ce document décrit la résolution des chemins (`lib/storage-paths.mjs` côté
Next.js, `backend/src/common/storage-paths.ts` côté NestJS), les variables
d'environnement, et les montages correspondants en déploiement **Nginx +
systemd** comme en **Coolify / Docker**.

Voir aussi : [Données et sauvegarde](DONNEES-ET-SAUVEGARDE.md) (quoi sauvegarder),
[Installation et déploiement](INSTALLATION-DEPLOIEMENT-PRODUCTION.md) (procédure
complète), [GED et MySQL](GED-MYSQL.md) (la GED).

---

## 1. Les zones mutables

| Contenu mutable | Défaut du dépôt (dev) | Variables |
| --- | --- | --- |
| Médias GED, fiches `.sari.json`, états éditables | `public/uploads/` | `SARICMS_UPLOADS_DIR`, `SARI_GED_ROOT` (repli) |
| Gabarits canvas et index | `public/canvas/` | `SARICMS_CANVAS_DIR`, `SARI_CANVAS_ROOT` (repli) |
| Données JSON du frontend (SEO, accueil, newsletter, inscriptions, paramètres, centre de courrier `data/mail/`, vérification, préférences analytiques…) | `data/` | `SARICMS_DATA_DIR` |
| Messages i18n actifs (`{fr,en,ar}.json`) | `messages/` | `SARICMS_MESSAGES_DIR` |
| Arbre et copies runtime de l'atelier de traduction | `translate/` | `SARICMS_TRANSLATE_DIR` |
| Journaux d'audit écrits par Next | `logs/audit/` | `SARICMS_LOGS_DIR` |
| Polices du rendu social (lecture seule) | `public/fonts/` | `SARICMS_FONTS_DIR` |

Côté backend NestJS :

| Contenu mutable | Défaut du dépôt | Variable historique | Sous `SARICMS_STORAGE_ROOT` |
| --- | --- | --- | --- |
| Médias GED (lecture/écriture par l'API, `GedService`, `GraphicsService`) | `../public/uploads` | `GED_UPLOAD_DIR` | `public/uploads` |
| Gabarits canvas | `../public/canvas` | `GED_CANVAS_DIR` | `public/canvas` |
| Magasin JSON des collections (si `DB_DRIVER=json`), et à côté `mail/smtp.json`, `mail/outbox.json`, `private/contact-ai.json`, `social-publishing/credentials.enc.json` | `./storage/json` | `JSON_STORE_PATH` | `backend/storage/json` |
| Cache fichier L2 (reconstructible) | `./storage/cache/keyv.json` | `CACHE_L2_PATH` | `backend/storage/cache/keyv.json` |
| Répertoire `data/{fr,en,ar}` lu par l'import catalogue | `../data` | `CATALOG_JSON_PATH` | `data` |

`SARICMS_STORAGE_ROOT` reproduit l'arborescence du dépôt sous une seule racine
(`<root>/data`, `<root>/messages`, `<root>/translate`, `<root>/logs`,
`<root>/public/uploads`, `<root>/public/canvas`, `<root>/backend/storage/...`).
Un seul volume monté sur cette racine suffit donc côté Next.js, et le backend la
lit avec la même convention.

## 2. Ordre de résolution

Côté Next.js (`lib/storage-paths.mjs`) :

1. `SARICMS_<ZONE>_DIR` (`SARICMS_DATA_DIR`, `SARICMS_UPLOADS_DIR`…) si défini ;
2. `SARI_GED_ROOT` / `SARI_CANVAS_ROOT` pour les deux zones médias (compatibilité) ;
3. `SARICMS_STORAGE_ROOT/<chemin du dépôt>` si défini ;
4. `<cwd>/<chemin du dépôt>` — le défaut historique, inchangé en développement et
   dans les tests.

Côté backend (`backend/src/common/storage-paths.ts`) :

1. la variable historique (`GED_UPLOAD_DIR`, `GED_CANVAS_DIR`, `JSON_STORE_PATH`,
   `CACHE_L2_PATH`, `CATALOG_JSON_PATH`) garde la priorité ;
2. sinon la variable par zone du frontend, quand elle existe
   (`SARICMS_UPLOADS_DIR`, `SARICMS_CANVAS_DIR`, et `SARICMS_DATA_DIR` pour le
   catalogue) — une même variable posée dans les deux services suffit alors ;
3. sinon `SARICMS_STORAGE_ROOT/<chemin>` (tableau ci-dessus) ;
4. sinon le défaut du dépôt (`../public/uploads`, `./storage/json`…).

Rien à configurer pour rester en local : variables absentes = comportement
historique.

> **Deux moitiés, un seul dossier physique.** Si le frontend et l'API tournent
> dans deux services/conteneurs distincts, `SARI_GED_ROOT` / `SARICMS_UPLOADS_DIR`
> (côté Next) et `GED_UPLOAD_DIR` (côté Nest) doivent désigner **le même dossier
> physique**, de même `SARI_CANVAS_ROOT`/`SARICMS_CANVAS_DIR` et `GED_CANVAS_DIR`.
> Le plus simple : `SARICMS_STORAGE_ROOT` identique des deux côtés, sur le même
> volume. Deux volumes Docker locaux distincts montés au même chemin **ne
> partagent rien**.

`JSON_STORE_PATH` (collections métier de l'API, `mail/`, `private/`,
`social-publishing/`) est un magasin **distinct** du `data/` du frontend : ne pas
les pointer l'un sur l'autre. Ne pas modifier de schéma ni relancer de seed pour
rendre les volumes persistants.

## 3. Servir les médias (`/uploads/*`, `/canvas/*`)

Next.js ne sert statiquement que les fichiers présents dans `public/` **au
démarrage** du serveur ; et un dossier de stockage externe n'est pas sous
`public/`. Pour que les fichiers déposés depuis l'administration soient lisibles
immédiatement, sans redémarrage :

- `next.config.mjs` réécrit `/uploads/:path*` et `/canvas/:path*` vers la route
  `app/api/storage/[area]/[...segments]/route.ts` (`beforeFiles`), qui lit la
  zone résolue (`SARICMS_UPLOADS_DIR` / `SARICMS_CANVAS_DIR` /
  `SARICMS_STORAGE_ROOT`). Seule la lecture est possible par cette route ; toutes
  les écritures passent par les routes d'administration authentifiées.
- La route pose la même CSP restrictive que le bloc `/uploads/:path*` de
  `next.config.mjs` (`default-src 'none'`), pour qu'un SVG ouvert dans un onglet
  ne puisse rien exécuter.
- En Nginx, le vhost peut continuer de servir le même dossier directement
  (`location ~ ^/(uploads|canvas)/ { root /srv/saricms/shared/public; … }`,
  voir `deploy/nginx/saricms.conf`) : les deux chemins lisent la même
  arborescence. Sinon, laissez le proxy vers Next traiter ces préfixes.

## 4. Variables par déploiement

Exemples à adapter ; toujours des chemins **absolus** en production, dans les
environnements des services concernés. Modèles : `.env.example` et
`backend/.env.example`.

### 4.1 Nginx + systemd (recette du dépôt)

`/srv/saricms/shared` existe déjà (voir
[Installation §6](INSTALLATION-DEPLOIEMENT-PRODUCTION.md#6-rendre-les-fichiers-persistants-et-démarrer)).

```dotenv
# /etc/saricms/web.env (Next.js)
SARICMS_STORAGE_ROOT=/srv/saricms/shared

# /etc/saricms/api.env (NestJS)
SARICMS_STORAGE_ROOT=/srv/saricms/shared
# Les variables historiques restent valables et prioritaires ; elles sont
# déjà égales aux emplacements ci-dessus dans la recette systemd :
JSON_STORE_PATH=/srv/saricms/shared/backend/storage/json
CACHE_L2_PATH=/srv/saricms/shared/backend/storage/cache/keyv.json
CATALOG_JSON_PATH=/srv/saricms/shared/data
GED_UPLOAD_DIR=/srv/saricms/shared/public/uploads
GED_CANVAS_DIR=/srv/saricms/shared/public/canvas
```

Avec `SARICMS_STORAGE_ROOT`, les six zones du frontend tombent exactement sur
les dossiers liés dans la release (`data`, `messages`, `translate`, `logs`,
`public/uploads`, `public/canvas`) et sur ceux autorisés par `ReadWritePaths`
des unités `deploy/systemd/saricms-{web,api}.service`.

### 4.2 Coolify / Docker

Attachez des **Persistent Storage / bind mounts** aux deux services. Pour une
GED partagée, les deux services montent la **même source** de stockage.

Exemple de destinations dans les conteneurs :

- frontend : volume `saricms-shared` monté sur `/app/shared` ;
- backend : le même volume `saricms-shared` monté sur `/app/shared`.

Variables :

```dotenv
# Frontend
SARICMS_STORAGE_ROOT=/app/shared

# Backend
SARICMS_STORAGE_ROOT=/app/shared
```

L'arborescence attendue dans le volume : `data/`, `messages/`,
`translate/`, `logs/`, `public/uploads/`, `public/canvas/`,
`backend/storage/json/`. Les chemins doivent correspondre aux emplacements
réels **après montage**, pas au chemin hôte. Pas de volume séparé par service
pour un même dossier.

> Compatibilité ascendante : si vous préférez les variables historiques,
> `SARI_GED_ROOT`/`SARI_CANVAS_ROOT` (frontend), `GED_UPLOAD_DIR`/`GED_CANVAS_DIR`,
> `JSON_STORE_PATH` et `CACHE_L2_PATH` (backend) restent prioritaires et
> suffisent. Ne mélangez pas deux sources pour une même zone.

### 4.3 Permissions

```sh
sudo install -d -o saricms -g saricms -m 0750 \
  /srv/saricms/shared/{data,messages,translate,logs} \
  /srv/saricms/shared/public/{uploads,canvas} \
  /srv/saricms/shared/backend/storage/{json,cache}
```

Adaptez l'utilisateur au compte réel des services. **Jamais `chmod 777`.**
`public/uploads` et `public/canvas` sont servis publiquement : n'y placez jamais
de secrets, `.env`, sauvegardes privées ou fichiers sensibles. Les secrets du
backend (`mail/smtp.json`, `private/contact-ai.json` en `0600`,
`social-publishing/credentials.enc.json`) vivent sous `backend/storage/` et ne
doivent pas être servis statiquement.

## 5. Stockage objet S3 / S3-compatible (option distante)

sariCMS écrit aujourd'hui ses fichiers sur un **système de fichiers POSIX** ; il
n'embarque pas de client S3 intégré (dette d'architecture nommée dans
[l'audit préproduction](AUDIT-PREPROD-2026-09-08.md), item 22 : le point ouvert
est un adaptateur applicatif, pas un simple réglage). En revanche, un stockage
objet **compatible S3** (AWS S3, MinIO, Scaleway Object Storage, OVH Object
Storage, Wasabi…) est pleinement utilisable à deux niveaux, sans écrire dans
Google Drive ni exposer de clé au navigateur :

1. **Volume persistant adossé / répliqué vers S3-compatible** — recommandé :
   le volume local reste la source de vérité pour le runtime ; il est synchronisé
   chiffré vers un bucket S3-compatible pour la sauvegarde hors site et la
   reprise (voir §7). Les identifiants restent dans l'environnement du service de
   sauvegarde ou du pilote de volume, jamais dans le navigateur.
2. **Volume de plateforme soutenu par un pilote S3-compatible** (Coolify/Docker
   volume driver, CSI) : l'application continue de voir un dossier POSIX. Vérifiez
   alors que **renommage atomique** (`rename(2)`), `fsync` de dossier et
   permissions `0600` sont réellement honorés par le pilote.

> Un montage FUSE `s3fs`/`rclone mount` n'est **pas** recommandé pour `data/`,
> `messages/`, `translate/`, `logs/` ni `backend/storage/json` : les écritures
> atomiques du projet reposent sur `rename` dans le même dossier (et sur un
> accès concurrent raisonnable). Réservez-le, si nécessaire, à `public/uploads`
> et `public/canvas` en lecture majoritaire.

Un adaptateur S3 natif pour les médias (URL publique préfixée, stockage uniquement
côté backend, lignes de base inchangées car les URL restent relatives) pourra
s'ajouter plus tard derrière `lib/storage-paths.mjs` ; ce n'est pas ce que livre
cette version.

## 6. Migration depuis le dépôt

1. Arrêtez les processus qui peuvent écrire (`saricms-web`, `saricms-api`).
2. Copiez l'existant en conservant propriétaires, permissions et arborescence :

   ```sh
   rsync -a data/ /srv/saricms/shared/data/
   rsync -a messages/ /srv/saricms/shared/messages/
   rsync -a translate/ /srv/saricms/shared/translate/
   rsync -a logs/ /srv/saricms/shared/logs/
   rsync -a public/uploads/ /srv/saricms/shared/public/uploads/
   rsync -a public/canvas/ /srv/saricms/shared/public/canvas/
   rsync -a backend/storage/json/ /srv/saricms/shared/backend/storage/json/   # seulement si DB_DRIVER=json
   ```

   (Si la recette systemd est déjà en place, ces dossiers sont déjà les liens
   vers `shared/` : rien à copier.)
3. Définissez les variables (§4), vérifiez propriétaire et permissions, redémarrez
   `saricms-api` puis `saricms-web`.
4. Contrôlez : une image GED déjà référencée s'affiche ; l'admin ajoute, renomme
   puis supprime un média et un gabarit ; un réglage enregistré survit à un
   redémarrage ; un fichier déposé après démarrage est servi sans redémarrage.
5. Redéployez une fois et répétez les contrôles.
6. Gardez l'ancien emplacement jusqu'à confirmation. Retour arrière : arrêtez,
   restaurez les variables/chemins, resynchronisez les écritures faites depuis.

## 7. Sauvegardes

- À sauvegarder : `data`, `messages`, `translate` (et `logs` si retenus),
  `public/uploads`, `public/canvas`, `backend/storage/json` (si pilote JSON) et
  les secrets `backend/storage/mail/`, `backend/storage/private/`,
  `backend/storage/social-publishing/` (+ `SOCIAL_PUBLISHING_ENCRYPTION_KEY`, hors
  sauvegarde non chiffrée). Le cache L2 est reconstructible.
- Sauvegardes cohérentes (services arrêtés ou snapshot atomique), copie hors
  serveur, chiffrée si elle contient des données personnelles, restauration
  testée régulièrement. Un volume persistant n'est pas une sauvegarde.
- Export S3-compatible recommandé :
  `rclone sync "$SHARED" remote:bucket/prefix --backup-dir=remote:bucket/old/...`
  ou `restic -r s3:... backup` : chiffrement côté client, clés hors du serveur.
- Si les données métier sont en MySQL/Mongo, sauvegardez-les avec l'outil natif
  de la base ([`DONNEES-ET-SAUVEGARDE.md`](DONNEES-ET-SAUVEGARDE.md)).

## 8. Limites connues

- Les magasins JSON (`data/`, `messages/`, `translate/`, `backend/storage/json`)
  supposent **un seul processus écrivain** sur les mêmes fichiers. N'activez pas
  plusieurs réplicas applicatifs sans stockage partagé et stratégie de
  verrouillage.
- Les variables de stockage sont lues par le **serveur** (Next / Nest). Elles ne
  doivent jamais être préfixées `NEXT_PUBLIC_` ni envoyées au navigateur.
- `SARICMS_STORAGE_ROOT` ne s'applique au runtime Next.js qu'aux chemins
  résolus par `lib/storage-paths.mjs` : les JSON de repli importés statiquement
  dans le bundle (`lib/data.ts`) restent compilés dans `.next` — pour du contenu
  publié, utiliser le CMS.
