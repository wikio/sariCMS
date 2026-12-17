# Données et sauvegarde — où vit chaque information

Document d'exploitation : ce qui est en base MySQL, ce qui est sur fichier, ce
qui n'est que dans le navigateur, et quoi emporter dans une sauvegarde. Pour les
variables runtime, les volumes persistants Coolify/Nginx et le stockage
S3-compatible, voir [Stockage persistant](STOCKAGE-PERSISTANT.md).

Tout ce qui suit a été relevé dans le code, pas déduit. Les chemins et les noms
de tables sont ceux du dépôt au moment de la rédaction.

> **Procédure actuelle :** voir [sauvegarder et tester une restauration](INSTALLATION-DEPLOIEMENT-PRODUCTION.md#10-sauvegarder-et-prouver-quon-sait-restaurer). Coupons, taxes, relevés et documents `doc_*` ont désormais des emplacements en base (voir tableau). Cela ne transforme pas les caches du navigateur en sauvegardes : contrôler la synchronisation depuis un autre poste.

---

## 0. L'essentiel

Le projet écrit dans **trois endroits distincts**, et ils ne se sauvegardent pas
de la même façon.

| Support | Contenu | Sauvegarde |
| --- | --- | --- |
| **MySQL** | Contenus, catalogue, commandes, devis, candidatures, comptes, rôles, permissions, pistes d'audit, réglages de visibilité, de maintenance et de marque, coupons, taxes, **relevé d'encaissements** (table `payment_records`), **réglages des écrans d'administration** (table `settings`, clés `doc_*`) et **numérotation des références produits** (clé `sku_seq`) | `mysqldump` |
| **Fichiers du serveur** | Médias (`public/uploads`), réglages SMTP, centre de courrier, SEO, newsletter, vérification | copie des dossiers |
| **Navigateur de l'administrateur** | **Journaux non transférés** : utilisations de coupons, imports, annuaire, notes par personne, contenus d'édition | **aucune** — voir §4 |

> ⚠️ Le troisième étage s'est réduit mais n'a pas disparu. Ce qu'il reste n'est pas
> un réglage recopié : ce sont des **entrées ajoutées les unes après les autres**,
> qui n'ont pas de table et se perdent au vidage des données du site — changer de
> navigateur, de poste, ou de profil, les efface. Les deux défauts les plus graves de
> cette liste sont traités à part : la référence produit double (§4 B bis) et le
> relevé d'encaissements (§4 B ter).

> Les réglages d'écran (devises, taxonomies, modes de paiement, configuration
> boutique, Paramètres, gabarits de notification) vivent en base depuis cette
> vague, sous forme d'un document JSON par écran. Le `localStorage` n'en garde
> qu'un cache d'affichage, résolu §4 B.

---

## 1. Les coupons — circuit complet

### Où ils sont écrits

Table MySQL `coupons`, modèle `Coupon` de `backend/prisma/schema.prisma`,
exposée par `backend/src/modules/coupons/`.

Ils n'ont pas toujours été là. `lib/shop-store.ts` les écrivait avec un simple
`localStorage.setItem('sari_coupons', …)` et la page
`app/[locale]/admin/coupons/page.tsx` n'appelait aucune API : ni modèle Prisma,
ni module backend. Deux conséquences, dont une seule était visible :

1. le catalogue était perdu au vidage du cache et invisible d'un poste à
   l'autre ;
2. **les coupons ne fonctionnaient pas au panier.** `app/[locale]/cart/page.tsx`
   lisait `loadCoupons()` dans son propre `localStorage` — vide chez un client,
   puisque ce n'est pas le poste de l'administrateur. `read()` retombait alors
   sur `DEFAULT_COUPONS`, les trois coupons de démonstration. Un client pouvait
   donc utiliser `SARI10` et `CLINIQUE5000`, jamais un coupon réellement créé.

Le point 2 est le plus coûteux des deux : rien ne le signalait, l'écran
d'administration affichait le coupon comme actif et bien paramétré.

### Le chemin des données

| Étape | Qui | Écrit où |
| --- | --- | --- |
| Ouverture de l'écran | `hydrateShop()` → `GET /coupons/all` | base → cache |
| Modification | `saveCoupons(rows)` | cache, **puis** `POST /coupons/sync` en arrière-plan |
| Suppression | même envoi, champ `removed: [id]` | corbeille (`deletedAt`) |
| Saisie au panier | `POST /public/coupons/validate` | lecture seule, un seul coupon |

`lib/shop-sync.ts` fait les entrées/sorties, `lib/shop-mapping.ts` les
conversions (testés par `npm run shop:test`). L'interface reste synchrone : le
`localStorage` est devenu un cache, pas la source de vérité.

### Ce qu'un coupon contient

Dix-sept champs côté écran (`interface Coupon`, `lib/shop-store.ts:17`) et dix-sept
colonnes métier en base (`model Coupon`), plus l'identifiant auto-incrémenté :

| Champ écran | Colonne | Note |
| --- | --- | --- |
| `id` | `id` (auto-incrémenté) | texte côté écran, numérique en base |
| `code` | `code` `VARCHAR(40) UNIQUE` | normalisé en majuscules |
| `type` | `type` | `fixed` \| `percent`, énumération fermée |
| `amount` | `amount` `DOUBLE` | valeur du `type` |
| `maxDiscount` | `maxDiscount` | plafond en pourcentage |
| `minOrder` | `minOrder` | panier minimum |
| `start`, `end` | `startDate`, `endDate` `DATETIME(3)` | `AAAA-MM-JJ` ↔ horodatage |
| `limitGlobal`, `limitPerClient` | idem | quotas |
| `used` | `used` | compteur d'utilisations |
| `scope` | `scope` | `all` \| `category` \| `product` |
| `scopeValues`, `excludeValues` | `Json` | inclusions, exclusions |
| `stackable`, `active` | `TINYINT(1)` | cumul, activation |
| `revenue` | `revenue` `DOUBLE` | agrégat |

**Pourquoi `DOUBLE` et pas `DECIMAL`** : Prisma renvoie un `Decimal` qui se
sérialise en chaîne JSON (`"10.00"`), et `lib/commerce-math.ts:64` calcule
`coupon.amount / 100` sans coercition. Ce sont des valeurs de configuration et
des agrégats, pas des écritures comptables. Les montants de ledger — `orders`,
`quotes` et leurs lignes — restent en `DECIMAL(14,2)`.

### Ce que la base ne reprend pas

Les **utilisations** (`CouponUse`, clé `sari_coupon_uses`) restent dans le
navigateur : elles ne sont ni en base, ni synchronisées. En revanche l'effet
d'un coupon sur un document est bien en base, puisque `orders` et `quotes`
portent `coupon` (le code saisi) et `couponDiscount` (la remise accordée).

Le compteur `used` est la valeur envoyée par l'écran : poser un coupon au
panier ne l'incrmente pas côté serveur, comme avant. Un quota déclaré épuisé
doit donc être corrigé à la main.

## 2. Ce qui est dans MySQL

Trente-et-une tables, déclarées dans `backend/prisma/schema.prisma`.

| Groupe | Tables | Contenu |
| --- | --- | --- |
| Comptes | `users`, `roles`, `permissions`, `role_permissions` | identités, rôles, droits |
| Jetons | `refresh_tokens`, `password_reset_tokens` | sessions longues, réinitialisation |
| Contenus | `pages`, `news_articles`, `faqs`, `testimonials`, `menus`, `events`, `home_sections`, `hero_slides` | éditorial et structure de la vitrine |
| Catalogue | `products`, `services`, `partners`, `solutions`, `careers`, `job_applications` | offres et recrutement |
| Commerce | `orders`, `quotes`, **`coupons`**, **`tax_rules`** | commandes et devis (dont `coupon` et `couponDiscount`), catalogue de codes promo, règles de TVA |
| Relation | `contact_info`, `contact_messages`, `newsletter_subscribers` | coordonnées et inscriptions |
| Réglages | `settings`, `translations`, `audit_logs` | clés/valeurs JSON, traductions, journal |

Quatre tables méritent une note :

- **`settings`** est un magasin clé/valeur JSON. Elle porte notamment la
  visibilité du site (module `visibility`) et les réglages de maintenance
  (rétention de l'audit, planifications des purges, clé `maintenance`).
- **`audit_logs`** journalise chaque création, modification, suppression,
  restauration et purge. Sa charge utile est bornée (chaînes tronquées à
  500 caractères, objets volumineux résumés) et sa rétention est configurable —
  30 jours par défaut.
- **`coupons`** porte un `code` unique. La vérification d'unicité inclut la
  corbeille, donc un code supprimé reste réservé jusqu'à la purge automatique
  (30 jours par défaut) : c'est voulu, réutiliser un code rendrait ambigus les
  `orders.coupon` déjà enregistrés.
- **`tax_rules`** garantit « au plus une taxe par défaut » côté serveur. Cette
  règle ne tenait auparavant que dans `saveTaxes()`, donc que sur le poste qui
  enregistrait.

### Le cas particulier du pilote JSON

Si `DB_DRIVER=json`, ces mêmes « tables » deviennent des fichiers dans
`backend/storage/json/`. Ce mode sert au développement et aux démonstrations ;
en production avec MySQL, ce dossier reste vide.

---

## 3. Ce qui est sur fichier, côté serveur

### `public/uploads/` — les médias

Racine de la GED (`backend/src/modules/ged/ged.service.ts` :
`path.resolve(process.cwd(), '..', 'public', 'uploads')`). Images importées,
retouches, planches de l'atelier et leurs fiches `.sari.json`.

**Ignoré par git** (`.gitignore:25-26`, seul `.gitkeep` est suivi). Une
sauvegarde de la base sans ce dossier donne un site aux images cassées.

### `data/` — réglages et journaux applicatifs

| Fichier | Écrit par | Suivi par git |
| --- | --- | --- |
| `data/seo.json` | `lib/seo.ts` | oui |
| `data/newsletter.json` | `lib/newsletter-store.ts` | oui |
| `data/verification.json` | `lib/verification.ts` | oui |
| `data/mail/policy.json` | `lib/mail-center-store.ts` | **non** |
| `data/mail/modules.json` | idem | **non** |
| `data/mail/layouts.json` | idem | **non** |
| `data/mail/sent-log.json` | idem | **non** |
| `data/fr\|en\|ar/**` | contenu d'amorçage, importé à la demande | oui |

Le centre de courrier est volontairement hors base de données : fichiers JSON
lisibles et éditables à la main sur le serveur. Trois garde-fous à l'écriture —
fichier temporaire puis `rename`, valeurs bornées, historique élagué selon
`logRetentionDays` (60 jours par défaut) et plafonné à 5 000 lignes.

`data/mail/*` n'est **ni ignoré ni committé** : ce sont des fichiers créés au
premier enregistrement. Ils ne sont donc dans aucune sauvegarde git et doivent
être copiés à part.

### `backend/storage/` — côté backend

| Chemin | Contenu | Suivi |
| --- | --- | --- |
| `storage/mail/smtp.json` | identifiants SMTP saisis dans l'écran | **ignoré** (`backend/.gitignore:14`) |
| `storage/private/contact-ai.json` | connexion LLM du formulaire Contact saisie en administration ; peut contenir la clé API (fichier `0600`) | ignoré, à sauvegarder comme un secret |
| `storage/json/*.json` | données du pilote JSON | ignoré |
| `storage/cache/*` | cache L2 | ignoré, reconstructible |

`smtp.json` contient un mot de passe. Il est prioritaire sur les variables
d'environnement : le restaurer restaure aussi la configuration d'envoi.

---

## 4. Inventaire complet de `localStorage`

Vue d'ensemble, clé par clé, de ce que le navigateur de l'administrateur ou du
visiteur conserve. La question posée était : *tout ce qui est en `localStorage`
doit-il passer en base ?* — la réponse est non, mais il fallait le vérifier pour
chaque clé au lieu de le supposer.

**Comment retrouver la liste** (un `grep` distrait en rate une catégorie) :

```bash
grep -rhoE "['\`]sari_[A-Za-z_]*" --include=*.ts --include=*.tsx app components lib | tr -d "'\`" | sort -u
```

Le motif couvre les trois écritures : `'sari_x'`, `` `sari_x${id}` `` et les
constantes de clé. S'en tenir à `localStorage.getItem('sari_…')` avait fait passer
à côté de `sari_config_<locale>` — toute la « Configuration du site ».

### A. Cache d'une table — la base fait déjà autorité

| Clé | Cache de | Autorité |
| --- | --- | --- |
| `sari_coupons`, `sari_taxes` | coupons, barèmes de taxe | tables `coupons`, `tax_rules` |
| `sari_orders`, `sari_quotes`, `sari_applications` | CRM | tables correspondantes |
| `sari_site_visibility` | visibilité des pages | table `settings` |
| `sari_orders_ctx` | contexte de la file de commandes | synchronisé |
| `sari_sync_ids_<ressource>` | correspondance d'identifiants local ↔ base | utilitaire |

Vider ces clés ne coûte rien : elles se rechargent (`lib/shop-sync.ts`,
`lib/crm-sync.ts`).

### B. Réglages d'écran — migrés cette fois-ci en documents JSON

Cinq magasins d'configuration n'existaient que sur le poste. Ils vivent désormais
dans la table `settings`, un document par écran, liste blanche de champs à
l'entrée (`backend/src/modules/settings/settings-docs.service.ts`,
`lib/settings-doc.ts`) :

| Clé locale | Document en base | Ce qui reste volontairement local |
| --- | --- | --- |
| `sari_admin_settings` | `doc_admin` | `smtp`, `db`, `erp` (secrets), `siteLogo` (voir C) |
| `sari_shop_config` | `doc_shop` | `importApi` (clé d'API tierce) |
| `sari_taxonomies` | `doc_taxonomies` | rien — l'objet est indexé par taxon, pas par locale |
| `sari_currencies` | `doc_currencies` | rien |
| `sari_payments` | `doc_payments` | rien |
| `sari_notify_messages` | `doc_notify` | rien — les textes des gabarits de notification |

Deux marqueurs accompagnent chaque document : `sari_doc_synced_<kind>` (la date du
dernier échange, seule base de la décision « premier contact ») et
`sari_doc_backup_<kind>` (la copie locale immédiatement avant un rattrapage, donc
réécrite à chaque fois et non datée d'une heure fixe). Ces marqueurs sont locaux par
nature : ils décrivent le poste, pas l'entreprise, et ne se sauvegardent pas.

**Pourquoi les secrets restent-ils hors de la base ?** Parce que migrer le blob tel
quel aurait migré `smtp.pass`, `db.url`, `erp.apiKey` et `importApi.apiKey` dans une
table lue par un endpoint de réglages. Ils sont retirés **côté client avant l'envoi**
et **rejetés côté serveur**, le second filtre ne valant que si le premier a été
contourné : la valeur ne part même pas sur le réseau.

**Ce que l'exploitation a révélé depuis, et qui a été corrigé.** Un administrateur
a signalé l'écran *Modes de paiement* vide alors que la base était remplie. Deux
défauts s'étaient donné rendez-vous, et aucun ne se voyait dans un test unitaire :

- *l'écran relisait une seule fois.* `useEffect(() => setRows(loadX()), [])` copie
  le cache dans un `useState` au montage, et l'amorçage d'`AdminLayout` descend la
  base une fraction de seconde **après** : sur un poste neuf, l'écran restait sur le
  cache vide. Dans l'autre sens c'était plus grave — l'écran affichait le vieux
  cache de l'opérateur, qui l'enregistrait par-dessus la configuration d'un
  collègue. Cinq écrans sont maintenant abonnés via `useDocRefresh`
  (`lib/use-settings-doc.ts`) ; un seul hook pour tous, parce que cinq abonnements
  écrits à la main, c'est un écran oublié. Le contrôle est dans `npm run
  settings-doc:test`, qui lit les sources des cinq écrans.
- *la lecture fabriquait le magasin.* `loadPayments()`, `loadCurrencies()` et
  `loadMessages()` écrivaient leur jeu par défaut dans le cache quand la clé était
  absente. Depuis la mise en base, ce n'est plus une paresse inoffensive :
  `localHasContent()` prend ce jeu pour une saisie, la branche `seed` de `pullDoc()`
  l'envoie au serveur, et des lignes que personne n'a écrites deviennent la
  configuration partagée — au détriment de celle d'un autre poste. Une lecture ne
  rend plus rien d'écrit ; le repli reste une valeur d'affichage. (Le même défaut,
  trouvé sur le relevé d'encaissements, avait été corrigé de la même façon.)

Un troisième point, préventif : `syncDoc()` repartait de la réponse du serveur pour
remplir le cache. C'était juste pour les listes nues et faux pour les objets — la
réponse d'un objet est la projection de la liste blanche du serveur, et repartir
d'elle aurait effacé du cache `smtp`, `db`, `erp` et tout champ que le serveur
n'admet pas encore. L'adoption est donc bornée à `shape === 'array'`.

Un échec de lecture côté base est désormais **traduit** au lieu d'être recopié : une
table absente répondait « The table `payment_records` does not exist in this
database », qui ressemble à un bug de l'écran et ne mentionne pas le fichier qui la
crée. `PrismaRepository.explainReadError` (P2021, P2022) nomme la collection, le
rattrapage additif (`npm run db:schema-check` puis `db:schema-fix` dans `backend/`,
ou le fichier additif du dépôt — `sql/migrate-payment-records.mysql.sql`, jamais
`sql/schema.mysql.sql` qui commence par des `DROP`) et dit pourquoi
`prisma migrate deploy` n'est pas la réponse sur une base reprise hors Prisma. Le
même `count()` de `/settings/status` est maintenant tolérant : une collection qui ne
répond pas sort de `counts` et entre dans `unavailable`, que l'accueil affiche. Avant
cela, une table manquante suffisait à vider toute la page d'accueil de ses chiffres.

### « Modes de paiement » : ce qui est en base, et ce qui ne l'est pas

Deux listes différentes vivent sur cet écran, et les confondre produit exactement la
question « est-ce que ces infos sont dans la BD ? ».

- **Les types** — virement, carte CIB, carte internationale, PayPal, chèque, paiement
  à la livraison, autre — sont une **constante du code** (`PaymentType`,
  `lib/shop-store.ts`, présentée par le `TYPES` de l'écran). Ils ne sont pas en base
  et n'y seront jamais : chaque type pilote un comportement du site (champ IBAN
  contrôlé pour le virement, e-mail pour PayPal, frais en dinars et non en pourcent
  pour la livraison, 3D Secure pour la carte). Une liste de types éditable en base
  serait un réglage capable de casser le code qui le lit. Ce qu'on crée par un clic,
  c'est un **mode** posé sur l'un de ces types (« Virement agence Est », type
  `transfer`) — et là, oui, c'est en base.
- **Les modes** (les lignes du tableau) sont le document `doc_payments` de la table
  `settings`. Leurs valeurs par défaut — les six modes livrés avec le produit — ne
  sont **pas** en base : elles vivent dans `DEFAULT_PAYMENTS`, et n'y entrent qu'au
  premier enregistrement fait depuis l'écran.

L'écran dit maintenant lequel de ces états il voit, parce qu'un tableau vide se lit
de trois façons et se répare trois fois différemment :

| État | Ce que l'écran affiche | Remède proposé |
| --- | --- | --- |
| `doc_payments` absent | « jamais enregistré en base » + la liste par défaut du poste | bouton **Enregistrer en base** |
| `doc_payments` présent, vide | « enregistré vide » | **Repartir des valeurs livrées**, ou **Rendre la copie locale** (`sari_doc_backup_payments`) si ce poste la garde |
| route muette ou 403 | « la base n'a pas répondu » | droits `payments:read`, puis recharger |

Le bouton de la copie locale est le premier endroit où `sari_doc_backup_<kind>` se
consulte sans console : c'était le seul recours documenté d'une liste écrasée par une
base vide, et il demandait d'ouvrir les outils de développement pour y lire du JSON.

Depuis, l'accueil de l'administration porte un panneau **« Données & source »** qui
répond à la même question sans console : pour chaque écran concerné, le nom de la
table ou du document, le nombre de lignes en base, et un macaron « en base » ou
« cache du poste ». Les compteurs de volume viennent de `/settings/status`, qui
compte désormais commandes, devis, candidatures, coupons, taxes et encaissements —
avant, l'accueil affichait son chiffre d'affaires depuis `loadOrders()`, un cache
qui se fabrique un jeu de démonstration quand on le lui demande.

Pour regarder ce que la base contient réellement, en SQL cette fois (lecture seule,
sans risque sur la production) : `backend/sql/check-data-sources.mysql.sql`. Il
départage notamment les trois sens d'une liste de modes de paiement vide — document
absent, document enregistré vide, ou poste qui n'a pas le droit de le lire.

```sql
SELECT `key`, JSON_LENGTH(JSON_EXTRACT(`value`, '$.items')) AS lignes,
       CHAR_LENGTH(`value`) AS octets
  FROM `settings` WHERE `key` LIKE 'doc\_%';
```

Une ligne absente veut dire « jamais enregistré » — l'écran garde ses défauts
d’affichage et la base ne sera écrite qu'au premier enregistrement. Une ligne à `0`
veut dire « enregistré vide » : là, c'est un geste d'opérateur (ou une reprise
depuis un cache vidé) qu'il faut retrouver, pas un bug d'affichage.

### B bis. Le compteur de références produits, devenu serveur

| | Avant | Maintenant |
| --- | --- | --- |
| Numérotation | `sari_sku_seq` dans le navigateur de chaque poste | ligne `sku_seq` de la table `settings`, groupe `counter` |
| Format | appliqué par le navigateur, depuis son cache | relu dans `doc_admin.codes.product` à l'écriture |
| Référence non fournie | `PRO-` + 5 chiffres de l'horodatage | première référence libre, vérifiée en table |

Le compteur local était le défaut le plus grave de l'inventaire : deux
administrateurs publiaient des produits portant **la même référence**, et
`products.sku` n'a aucune contrainte d'unicité pour la refuser. Le repli du
serveur, `Date.now()` tronqué à cinq chiffres, bouclait toutes les 100 000 ms —
deux créations à environ 1 min 40 s d'intervalle portaient donc déjà la même
valeur.

Trois garde-fous, dans l'ordre où ils interviennent :

- le compteur est **re-calé sur l'existant** à chaque attribution (plus haut
  numéro trouvé parmi les 200 premières références triées) : une base restaurée,
  un poste neuf ou la ligne effacée ne remettent pas la numérotation à 1 ;
- la référence candidate est **contrôlée en table avant insertion**, corbeille
  incluse, et on passe à la suivante si elle est prise ;
- une référence **saisie à la main est conservée** telle quelle — c'est souvent un
  code fabricant ou un code repris de l'ERP, et le réécrire serait pire que le
  défaut combattu ; le compteur est seulement relevé au-dessus.

Mesuré : dix créations lancées en parallèle rendent dix références distinctes
(sous le pilote JSON, un seul processus). La limite est honnête : sous MySQL avec
plusieurs instances, une réservation est une lecture suivie d'une écriture, et
l'abstraction de dépôt ne permet ni `UPDATE … WHERE` ni transaction. Fermer
définitivement cette fenêtre demande une table de compteur contrainte, donc une
migration Prisma — voir §7 et `docs/REPRISE-MYSQL.md` §2.1 ter.

L'écran ne pré-remplit plus le champ « Code produit » : une proposition faite avec
un compteur local serait exactement le défaut supprimé. Le champ reste vide, avec
« Laissé vide → attribué à l'enregistrement ».

La clé `sari_sku_seq` peut subsister dans un cache déjà en place : plus rien ne la
lit.

### B ter. Le relevé d'encaissements, devenu table de journal (`payment_records`)

`lib/payments.ts` tenait le relevé dans `sari_payment_records`, sans aucun appel
serveur : ni modèle Prisma, ni module. Un encaissement validé lundi restait
invisible mardi depuis le poste du comptable ; une sauvegarde complète de la base
ne le contenait pas ; un navigateur vidé le supprimait — sauf à le recomposer
lui-même, ce que la vague précédente a justement corrigé (voir « Un défaut annexe »
plus bas).

**Pourquoi une table et non un document `doc_*` comme les réglages.** Le relevé est
en append : chaque ligne doit rester lisible après la suivante, et un document JSON
s'écrase au dernier appel. `payment_records` porte donc une ligne par
encaissement, avec les colonnes que l'écran affichait déjà — `client`, `email`,
`method`, `methodName`, `amount`, `status`, `cardLast4`, `note`, `date`,
`validatedAt` — plus `externalId`, `orderId`, `orderCode`.

**Deux règles, parce que c'est un relevé comptable et non un catalogue.**

- *L'envoi est idempotent.* `externalId` (l'identifiant que le poste s'était donné
  lui-même) est **unique en base** : le rapprochement se fait dessus, puis sur l'id
  numérique. Un onglet qui repart, une reprise après réseau instable, un cache
  relancé : rien ne double. C'est la contrainte qui manque à `products.sku` — d'où
  les références produits en double que §4 B bis a dû rattraper.
- *Une absence n'est jamais une suppression.* Le cache passe par
  `planPaymentRemoved(previous, next)` pour **nommer** les retraits, que le serveur
  applique ; les lignes absentes de l'envoi restent. Un poste partiellement à jour
  — deux onglets, un poste neuf, un poste dont la synchronisation a échoué — ne peut
  donc pas effacer un encaissement enregistré ailleurs, pas plus qu'un poste au cache
  vidé ne peut purger le journal.

Deux détails de colonnes, pour mémoire : `amount` est en `DECIMAL(14,2)` comme les
montants de `orders` (une somme en binaire ne tombe jamais juste au centime), et le
service le rend en nombre pour que le total de l'écran reste une addition ;
`cardMasked` **n'est pas une colonne** — il se déduit des quatre derniers chiffres à
la lecture. Le numéro complet n'est stocké nulle part, et un PAN collé en entier
dans le champ n'y laisse que sa fin.

**À faire chez l’exploitant, dans l’ordre :**

```bash
cd backend
npx prisma migrate deploy --config=prisma/mysql.config.cjs   # ou, à la main :
mysql -u… -p… base < sql/migrate-payment-records.mysql.sql   # additif et idempotent
npm run sql:fix-permissions
mysql -u… -p… base < sql/fix-permissions.mysql.sql           # lignes de permissions
```

Le fichier additif ne crée **que** la table : l'attribution des droits reste une
décision de l'exploitant, à cocher dans Administration → Rôles (c’est la règle de tous les fichiers
`migrate-*`, et ce n’est pas un oubli).

`migrate deploy` joue `prisma/migrations/20260922_add_payment_records` ; le fichier
`sql/` fait la même chose sans Prisma, avec un contrôle de colonnes à la fin. Les
deux sont additifs : aucune table existante n'est touchée. **Sans les lignes de
permission, l'écran répond 403** aux rôles autres que super-admin — et un 403 sur
une route neuve ressemble à un module absent, pas à un droit manquant.

**Ce que la mise en base ne change pas.** La vitrine, elle, n'appelle aucune API
d'administration : un encaissement saisi depuis le parcours de commande reste dans
le cache du navigateur, et partira en base au premier montage d'un écran
d'administration (le `planPull` de `lib/payment-records-sync.ts` pousse alors le
poste vers une base vide). C'est un différé, pas une perte — mais un encaissement
saisi sur un poste qui n'ouvre jamais l'administration n'est pas en base, et
n'entre donc pas dans la sauvegarde de la base. Le reflexe à prendre : ouvrir
l'écran *Journal des paiements* avant de sauvegarder, ce qui déclenche la
poussée.

Vérification : `npm run payments:test` à la racine (27 cas, dont le mappage et les
retraits), `npx jest src/modules/payments` côté backend (16 cas).

### C. Relié à une table qui existait déjà — sans nouveau magasin

Le **logo de la vitrine** est le cas qui a déclenché cette vague, et il ne
méritait pas une table de plus :

| Champ | Avant | Maintenant |
| --- | --- | --- |
| Paramètres → logo du site vitrine | `sari_admin_settings.siteLogo`, navigateur | `contact_info.logo` |
| Configuration du site (entière) | `sari_config_<locale>`, navigateur | `contact_info`, lu et écrit en base |

`ContactInfo` portait déjà la colonne `logo`, une ligne par locale, une écriture
`PATCH`, et surtout **la seule lecture que le rendu serveur applique** :
`lib/data.ts:getConfig` → `GET /public/contact?locale=` → l'en-tête et le pied de
page. Un logo écrit dans `localStorage` ne pouvait donc jamais devenir visible pour
le visiteur — il changeait l'apparence sur le seul poste qui l'avait saisi. La
copie locale subsiste comme miroir d'affichage immédiat ; la base décide.

### D. Fichier serveur — laissé là où il est

La consigne était de ne pas déplacer ce qui est déjà persisté côté serveur :

| Fichier | Contenu |
| --- | --- |
| `data/mail/modules.json` | centre de messagerie : modules, gabarits, envois |
| `backend/storage/mail/smtp.json` | configuration SMTP réelle |
| `data/seo.json`, `data/newsletter.json`, `data/verification.json` | réglages et journaux applicatifs |

Ces fichiers sont déjà hors du navigateur : ils survivent au vidage d'un cache et se
sauvegardent avec le serveur. Les basculer en table n'aurait changé ni leur accès ni
leur solidité, et aurait coupé le code qui les lit aujourd'hui.

À ne pas confondre avec `sari_notify_messages`, qui **ressemble** à ces gabarits mais
n'en partage pas le support : l'écran « Messages » écrivait sa liste uniquement dans
le navigateur. Elle est donc migrée en `doc_notify` (section B), et le centre de
messagerie reste sur son fichier.

### E. Non migré, et pour une raison de forme

Deux magasins n'ont pas été basculés, et ce n'est pas un oubli : **un document JSON
s'écrase au dernier appel**. Or ce sont des journaux en append — chaque entrée doit
rester lisible après la suivante. Ils demandent des **lignes**, donc une migration
Prisma, donc un arbitrage de schéma ; un document les aurait détruits à la longue.

| Clé | Contenu | Ce qu'il faudrait |
| --- | --- | --- |
| `sari_coupon_uses` | usages par coupon | table de journal |
| `sari_import_log` | imports de catalogue | table de journal |

Les comptes vitrine sont conservés dans `users`. L’ancien annuaire du navigateur
contenait des mots de passe : la vitrine l’efface, il ne faut ni l’exporter ni le restaurer.

**Deux autres cas ont été traités depuis, et chacun autrement.**
`sari_sku_seq` n'était pas un journal à transférer mais un défaut à supprimer :
voir §4 B bis. `sari_payment_records` est bien devenu une table de journal,
`payment_records` : voir §4 B ter.

`globalTaxId` de `sari_shop_config` désigne désormais une taxe **en base** alors que
l'aiguillage vivait dans un cache local : les deux sont maintenant synchronisés, ce
qui ferme une incohérence ancienne entre l'écran de facturation et le moteur de taxe.

### F. Clés qui doivent rester dans le navigateur

Rien à migrer ici — elles décrivent un poste ou une session, pas l'entreprise :
`sari_theme`, `sari_admin_theme` (préférence d'affichage), `sari_admin_time`
(fuseau de l'opérateur), `sari_cart`, `sari_pending_cart`, `sari_pending_action`,
`sari_pending_open_thread` (reprises après connexion), `sari_ged_surface` (vue de
bibliothèque), `sari_front_access`, `sari_admin_auth`, les cookies
`sari_admin_access` / `sari_admin_refresh` / `sari_admin_user` / `sari_csrf`
(double submission), `__SARI_DEBUG`, `sari_demo_v3` (marqueur d'amorçage).

### G. Écrans d'édition de contenu — hors vague, à arbitrer

Ces clés portent du **contenu**, pas du réglage, et leurs écrans ont une logique
d'enregistrement propre. Un document ne leur convient pas davantage qu'aux journaux :

| Clé | Écran |
| --- | --- |
| `sari_admin_genericContent` | Contenus génériques |
| `sari_component_<locale>_<type>` | Blocs de page |
| `sari_page_builder_<slug>_<lang>` | Constructeur de page |
| `sari_notes_<id>` | Notes sur une personne (`PeopleDesk`) |
| `sari_threads` | Fil de discussion messages |
| `sari_flow_*` (templates, legacy, progress, answers) | Entonnoir de recrutement |
| `sari_fiche_i18n` | Traductions de fiche |
| `sari_geo_<code>` | réponse de géocodage — un cache, pas une donnée |

### Limite assumée : ces documents ne sont pas lus par la vitrine

Les routes `doc/:kind` sont gardées par `settings:read` / `settings:admin`. Les
réglages **partagés avec la vitrine** — formats de date, message de
réapprovisionnement, formats de codes — vivent donc dans le même cache local qu'avant
pour le visiteur : lui continue de voir les valeurs par défaut. Rendre ces valeurs
visibles exige une lecture **serveur** au rendu de la page, étape distincte de
celle-ci et non faite. Le logo, lui, est déjà dans ce cas favorable : sa table est
publiquement lue, ce qui est précisément la raison pour laquelle il y a été mis
plutôt que dans un document.

### Un défaut annexe, trouvé puis corrigé

`lib/payments.ts` **écrivait** de faux encaissements de démonstration dans le
`localStorage` de toute personne ouvrant l'écran — virements « rapprochés », carte
`**** 4242` validée pour 18 500 €. Un poste sans aucune transaction affichait donc
un relevé, avec un total, et l'export CSV l'emportait. Un `catch` sur cache
illisible rendait le même jeu fictif.

Corrigé depuis, dans l'ordre :

- la lecture n'écrit plus rien ; un cache absent ou illisible rend une liste vide ;
- les lignes de démonstration **intactes** d'un cache héritée sont écartées à la
  lecture et la purge est réécrite, pour que le total cesse de les compter ;
- une ligne de démonstration **retouchée** par l'opérateur est conservée : son `id`
  reste `pr1` alors que la donnée est devenue réelle, et détruire une saisie sur le
  seul critère de l'identifiant serait un dommage plus grand que le défaut. La
  reconnaissance se fait donc sur l'ensemble (id, montant, statut, date, client).
  Corollaire assumé : une ligne fictive retouchée reste dans les totaux.

Le jeu de démonstration reste disponible (`DEMO_PAYMENT_RECORDS`) pour un amorçage
volontaire, jamais pour une lecture. `npm run payments:test` fige ces cinq
comportements, parce qu'aucun d'eux ne fait d'erreur visible.

**L'amorçage volontaire, précisément.** `lib/demo-seed.ts` appelle
`saveOrders()` et `saveQuotes()`, et ces deux fonctions répliquent vers l'API
(`lib/crm-sync.ts`) : le bouton « Charger le jeu de démo » posait donc **onze
commandes et six devis fictifs dans `orders` et `quotes`**, avec leurs montants,
dans la même table que les vraies et sans aucun marqueur de statut. D'où trois
changement depuis : le bouton a quitté l'accueil pour
Paramètres → Intégrations → « Import & jeu de démonstration » ; il exige une case
à cocher qui n'est mémorisée nulle part (elle se re-coche à chaque séance) ; et
`seedDemoWorkspace()` **refuse** une base qui contient déjà des commandes ou des
devis, sauf forçage explicite. Le refus est un résultat, pas une exception :
l'écran affiche les compteurs qui l'ont provoqué.

---

## 5. Que mettre dans une sauvegarde

Dans l'ordre d'importance :

1. **La base MySQL** — `mysqldump` de toutes les tables. C'est le cœur :
   contenus, commandes, comptes, coupons, taxes, audit.
2. **`public/uploads/`** — tous les médias. Sans lui, la base restaurée pointe
   des images absentes.
3. **`data/mail/`** — configuration et gabarits du centre de courrier, plus
   l'historique d'envoi.
4. **`backend/storage/mail/smtp.json`** — sinon l'envoi repart en mode
   « fichier » sans avertissement autre qu'une ligne de log.
5. **`backend/storage/private/contact-ai.json`**, si configuré : sauvegarde protégée et chiffrée, jamais dans un export public. Sans lui le [tri Contact](CONTACT-TRI-ET-ROUTAGE.md) utilise le `.env` du backend.
6. **Les exports manuels de l'étage navigateur** — voir ci-dessous.

### Récupérer l'étage navigateur

Coupons et taxes n'ont plus besoin d'être exportés à la main : au premier
chargement de l'écran après la mise en base, `lib/shop-sync.ts` regarde ce que
rend la base. Si elle est vide **et** que ce poste n'a jamais synchronisé, il
pousse le catalogue local avant d'écrire quoi que ce soit, et l'administrateur
voit « N coupons repris de ce poste et enregistrés en base ». Ouvrir l'écran ne
détruit donc plus les données — c'était le risque de la bascule.

Règle complète, dans `decidePull()` :

| Base | Cache du poste | Déjà synchronisé | Ce qui se passe |
| --- | --- | --- | --- |
| lignes | peu importe | peu importe | la base remplit le cache |
| vide | vide | — | rien |
| vide | des lignes | non | **migration** : le local est poussé |
| vide | des lignes | oui | la base gagne (suppression consentie) |

La dernière ligne est ce qui empêche un catalogue supprimé de revenir sans
cesse. Dans les deux derniers cas, une copie du cache est écrite au préalable
dans `sari_shop_backup_coupons` et `sari_shop_backup_taxes` : c'est le filet si
un écrasement tourne mal.

**Depuis que les réglages d'écran sont en base, cette extraction ne concerne plus
quatre de leurs magasins.** `sari_shop_config`, `sari_payments`, `sari_currencies`,
`sari_taxonomies` et `sari_notify_messages` se sauvegardent avec la table `settings`
(clés `doc_*`) : les sortir du navigateur serait recopier une valeur que le serveur
connaît déjà, et la réinjecter par `localStorage.setItem` ne déclencherait aucune
synchronisation — le poste partirait en avance sur la base sans jamais le dire.

Ce qui attend encore un export automatique, parce que ce sont des journaux en
append et non des réglages (voir §4 E), reste donc à sauver à la main depuis le
poste qui les détient. Le compteur de références n'en fait plus partie (§4 B bis),
ni le relevé d'encaissements (§4 B ter) : `sari_payment_records` se sauvegarde avec
la table `payment_records`.

```js
copy(JSON.stringify({
  uses:    JSON.parse(localStorage.getItem('sari_coupon_uses')     || '[]'),
  imports: JSON.parse(localStorage.getItem('sari_import_log')       || '[]'),
}, null, 2));
```

Un relevé récupéré sur un poste de secours se réinjecte tout de même dans
`sari_payment_records` si la base l'aurait perdu : le cache reste la file
d'attente, et `externalId` unique garantit que les lignes déjà parties ne sont pas
doublonnées à la réinjection.

Le JSON est dans le presse-papiers. Le conserver avec les sauvegardes ; pour le
réinjecter sur un autre poste, faire l'opération inverse avec
`localStorage.setItem` — c'est le bon geste **ici**, car ces clés n'ont pas encore
de pendant en base.

---

## 6. Restauration

1. Recréer la base et rejouer le `mysqldump`.
2. Remettre `public/uploads/`, `data/mail/`, `backend/storage/mail/smtp.json` et, si présent, `backend/storage/private/contact-ai.json` aux mêmes chemins, avec les droits du compte de service.
3. Vérifier la cohérence des migrations : `npx prisma migrate deploy` ne doit
   rien trouver à appliquer. En cas d'erreur `P3009` ou `P3018`, voir
   `docs/REPRISE-MYSQL.md` §2.1 ter.
4. Redémarrer le backend. Au démarrage il replanifie les deux purges sur les
   valeurs enregistrées en base — aucun réglage à refaire.
5. Réinjecter le JSON du §5 sur le poste de l'administrateur.

---

## 7. Points d'attention

- **Les réglages sont en base et entrent dans le `mysqldump`** : coupons, taxes,
  et depuis cette vague devises, taxonomies, modes de paiement, configuration
  boutique, écran Paramètres et gabarits de notification (table `settings`,
  clés `doc_admin`, `doc_shop`, `doc_taxonomies`, `doc_currencies`,
  `doc_payments`, `doc_notify`).
  **Passé en base depuis, donc dans le `mysqldump`** : le relevé
  d'encaissements (table `payment_records`, §4 B ter).
  **Restent sans sauvegarde automatique** : utilisations de coupons, journal
  d'imports. Ce sont des journaux, pas des réglages : ils
  demandent des lignes et une migration, non un document — voir §4 E. Le compteur de références produits, lui, est passé en
  base et entre dans le `mysqldump` — voir §4 B bis.
- **La reprise du catalogue existant est automatique** (§5), mais elle ne se
  déclenche qu'une fois : au tout premier chargement d'un poste qui n'a jamais
  synchronisé, et seulement si la base est vide. Si l'administrateur ouvre
  d'abord un autre poste, déjà synchronisé lui, c'est ce dernier qui remplira la
  base et le premier verra son cache remplacé — la copie
  `sari_shop_backup_coupons` reste alors le seul recours. Mieux vaut faire
  la bascule depuis le poste qui détient le catalogue.
- **`data/mail/` n'est ni ignoré ni versionné** : il disparaît d'un
  déploiement qui repart d'un clone propre.
- **`smtp.json` contient un secret** et n'est pas dans git — à traiter comme
  une pièce d'infrastructure, pas comme du code.
- **`public/uploads/` est ignoré par git** : un `git clone` ne le contient pas.
- **La piste d'audit s'auto-limite** (30 jours par défaut, réglable dans
  Paramètres → Journaux & maintenance). En revanche les lignes plus anciennes
  que la fenêtre sont **définitivement supprimées** : si un audit long terme est
  exigé, il faut l'exporter avant, ou allonger la fenêtre.
- **La corbeille ne supprime pas** : une suppression depuis l'administration
  pose `deletedAt`, et la ligne reste en base jusqu'à la purge (30 jours par
  défaut) ou jusqu'à une suppression définitive confirmée par jeton.
