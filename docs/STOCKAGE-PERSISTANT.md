# Stockage persistant en production

Les réglages et contenus écrits par sariCMS ne doivent pas être conservés uniquement dans le conteneur applicatif : une reconstruction ou un redéploiement peut le remplacer. Cette configuration garde les valeurs par défaut du dépôt pour le développement local et permet de monter des volumes dédiés en production.

## Répertoires à persister

| Contenu mutable | Répertoire par défaut | Configuration |
| --- | --- | --- |
| Données JSON gérées par le frontend (SEO, accueil, newsletter, inscriptions, paramètres, etc.) | `data/` | `SARICMS_STORAGE_ROOT/data` ou `SARICMS_DATA_DIR` |
| Messages i18n actifs | `messages/` | `SARICMS_STORAGE_ROOT/messages` ou `SARICMS_MESSAGES_DIR` |
| Arbre et copies runtime de l'atelier de traduction | `translate/` | `SARICMS_STORAGE_ROOT/translate` ou `SARICMS_TRANSLATE_DIR` |
| Journaux applicatifs | `logs/` | `SARICMS_STORAGE_ROOT/logs` ou `SARICMS_LOGS_DIR` |
| Médias GED, manifestes et états éditables | `public/uploads/` | `SARI_GED_ROOT` (frontend), `GED_UPLOAD_DIR` (API) |
| Gabarits et données du canvas | `public/canvas/` | `SARI_CANVAS_ROOT` (frontend), `GED_CANVAS_DIR` (API) |
| Base JSON de l'API (si `DB_DRIVER=json`) | `backend/storage/json/` par défaut | `JSON_STORE_PATH` |
| Cache fichier backend (reconstructible) | `backend/storage/cache/keyv.json` | `CACHE_L2_PATH` |

`SARICMS_STORAGE_ROOT` s'applique au runtime serveur Next.js seulement. Les variables `SARI_GED_ROOT` / `SARI_CANVAS_ROOT` et `GED_UPLOAD_DIR` / `GED_CANVAS_DIR` doivent désigner les mêmes répertoires physiques partagés si le frontend et l'API tournent dans des conteneurs distincts. Les deux processus doivent pouvoir lire et écrire les fichiers GED/canvas.

`JSON_STORE_PATH` est le stockage de l'API Nest (collections métier si le pilote JSON est choisi). Il ne remplace pas la base de données SQL/Mongo existante et ne doit pas pointer vers `SARICMS_STORAGE_ROOT/data` : ce sont deux magasins distincts. Ne modifiez pas de schéma ou ne relancez pas de seed pour rendre les volumes persistants.

## Variables d'environnement

Les exemples sont dans `.env.example` et `backend/.env.example`. En production, utilisez des chemins absolus et définissez les variables dans les environnements des services concernés. Exemple conceptuel :

```dotenv
# Service frontend Next.js
SARICMS_STORAGE_ROOT=/var/lib/saricms/runtime
SARI_GED_ROOT=/var/lib/saricms/public/uploads
SARI_CANVAS_ROOT=/var/lib/saricms/public/canvas

# Service backend NestJS — mêmes répertoires médias/canvas
GED_UPLOAD_DIR=/var/lib/saricms/public/uploads
GED_CANVAS_DIR=/var/lib/saricms/public/canvas
JSON_STORE_PATH=/var/lib/saricms/backend-json
CACHE_L2_PATH=/var/lib/saricms/cache/keyv.json
# Optionnel : répertoire data/{fr,en,ar} consommé par l'import catalogue Nest
CATALOG_JSON_PATH=/var/lib/saricms/runtime/data
```

Les chemins ci-dessus sont illustratifs. Le répertoire racine doit appartenir à l'utilisateur système du processus Node et être accessible en lecture/écriture. Exemple Linux :

```sh
sudo install -d -o node -g node -m 0750 \
  /var/lib/saricms/runtime/{data,messages,translate,logs} \
  /var/lib/saricms/public/{uploads,canvas} \
  /var/lib/saricms/backend-json /var/lib/saricms/cache
```

Adaptez `node:node` à l'utilisateur et au groupe réellement utilisés par les conteneurs ou le service systemd. Évitez `chmod 777`. Les téléchargements GED sont servis publiquement sous `/uploads/...`; ne placez jamais des secrets, `.env`, sauvegardes privées ou fichiers administratifs sensibles dans `public/uploads` ou `public/canvas`.

## Coolify / Docker

Dans Coolify, attachez des Persistent Storage/bind mounts aux services frontend et backend. Pour une GED partagée, les deux services doivent monter le même stockage source (ou un stockage partagé équivalent) sur leurs chemins de destination configurés. Les volumes Docker locaux distincts, chacun monté sur un chemin identique, **ne partagent pas** les mêmes fichiers.

Exemple de destinations dans les conteneurs :

- frontend : `/app/runtime` pour les données runtime, `/app/public/uploads` et `/app/public/canvas` pour médias/canvas ;
- backend : `/app/storage/json` (si le pilote JSON est utilisé), et les mêmes `/app/public/uploads`, `/app/public/canvas` pour la GED.

Configurez alors `SARICMS_STORAGE_ROOT=/app/runtime`, `SARI_GED_ROOT=/app/public/uploads`, `SARI_CANVAS_ROOT=/app/public/canvas`, `GED_UPLOAD_DIR=/app/public/uploads`, `GED_CANVAS_DIR=/app/public/canvas`, `JSON_STORE_PATH=/app/storage/json`, et, si l'import catalogue Nest doit lire les mêmes fichiers, `CATALOG_JSON_PATH=/app/runtime/data`. Les chemins doivent correspondre aux emplacements réels du conteneur après montage, pas au chemin hôte. En cas de montage vers des destinations différentes entre services, définissez l'env propre à chaque service tout en pointant les deux vers le même stockage source.

Après chaque déploiement, vérifiez dans les journaux que les services démarrent sans erreur de permission, qu'une image existante est consultable, que l'admin peut ajouter puis renommer/supprimer un média et un gabarit, et que les fichiers restent présents après un redéploiement contrôlé. N'activez pas plusieurs réplicas d'une application utilisant des fichiers JSON locaux sans stockage partagé et stratégie de verrouillage : ce magasin est destiné à un seul processus.

## Nginx classique

Avec un déploiement Node classique, créez les répertoires persistants hors du répertoire remplacé lors du déploiement, par exemple sous `/var/lib/saricms`, et définissez les variables ci-dessus dans les unités systemd (frontend et backend). Conservez le proxy `/api/` vers Nest et le proxy du site vers Next. Les chemins `/uploads/...` doivent être servis par Next (qui utilise `public/uploads`) ou par Nginx avec un `alias` vers exactement le même volume. Exemple si Nginx sert lui-même les médias :

```nginx
location ^~ /uploads/ {
    alias /var/lib/saricms/public/uploads/;
    try_files $uri =404;
    access_log off;
}
```

Ne configurez pas simultanément un alias Nginx pointant vers un autre dossier que celui où Next/Nest écrivent. Si vous ne souhaitez pas faire servir les médias par Nginx, omettez ce bloc et laissez le proxy vers Next traiter les fichiers statiques du répertoire `public/uploads` monté.

## Migration et sauvegardes

1. Arrêtez les processus qui peuvent écrire (admin/frontend et API).
2. Copiez les dossiers existants en conservant propriétaires, permissions et arborescence. Exemple :
   ```sh
   rsync -a data/ /var/lib/saricms/runtime/data/
   rsync -a messages/ /var/lib/saricms/runtime/messages/
   rsync -a translate/ /var/lib/saricms/runtime/translate/
   rsync -a logs/ /var/lib/saricms/runtime/logs/
   rsync -a public/uploads/ /var/lib/saricms/public/uploads/
   rsync -a public/canvas/ /var/lib/saricms/public/canvas/
   rsync -a backend/storage/json/ /var/lib/saricms/backend-json/ # seulement si DB_DRIVER=json
   ```
3. Définissez les variables dans les deux services, vérifiez l'identité/permissions, puis redémarrez.
4. Contrôlez les pages et traductions, ouvrez plusieurs médias déjà référencés, testez lecture/écriture de la GED et des réglages, puis redéployez une fois et répétez les contrôles.
5. Conservez une copie de l'ancien emplacement jusqu'à confirmation complète. Pour revenir en arrière, arrêtez les services, restaurez les variables/chemins précédents et resynchronisez les écritures effectuées depuis la migration.

Sauvegardez au minimum les répertoires runtime (`data`, `messages`, `translate`), les contenus `public/uploads` et `public/canvas`, ainsi que `backend/storage/json` uniquement si ce pilote est activé. Le cache fichier est reconstructible. Si les données métier sont dans SQL/Mongo, sauvegardez-les avec l'outil natif de cette base. Effectuez des sauvegardes cohérentes (arrêt ou snapshot atomique), stockez une copie hors serveur, chiffrez les sauvegardes contenant des données personnelles et testez régulièrement une restauration. Un volume persistant n'est pas une sauvegarde.

Pour plusieurs machines/instances, un volume POSIX véritablement partagé ou un stockage objet compatible S3 avec un adaptateur applicatif est requis. Ces variables configurent des chemins filesystem locaux; elles ne transforment pas Google Drive ou un bucket distant en système de fichiers.
