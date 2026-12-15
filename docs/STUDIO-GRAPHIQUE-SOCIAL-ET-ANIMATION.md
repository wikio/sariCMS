# Atelier social et animation — état des lieux et proposition

**Nature du document :** guide d’utilisation et notes d’architecture. L’atelier Canvas est intégré à la bibliothèque des modèles sociaux; les recommandations restantes sont indiquées comme évolutions futures.

## Résumé et recommandation

Ne pas remplacer l’Atelier graphique et ne pas transformer le lecteur de diaporama en éditeur vectoriel. Il vaut mieux réunir les outils autour d’un **contrat de gabarit déclaratif commun** : mêmes dimensions, jetons de thème, calques, règles de mise en page et, lorsqu’il s’agit d’une vidéo, une séquence d’animation. L’Atelier graphique reste l’éditeur de composition visuelle; un espace **Mouvement** spécialisé ajoute une chronologie et des contrôles audio.

L’objectif est qu’un gabarit défini une fois puisse être :

1. prévisualisé et adapté dans l’Atelier social;
2. ouvert dans l’éditeur de calques pour un réglage fin;
3. rendu en image pour une plateforme donnée;
4. animé dans un lecteur avec une activation audio explicite;
5. exporté vers un format réellement pris en charge, puis archivé dans la GED.

**Décision recommandée :** réutiliser le moteur de l’Atelier graphique pour déplacer et éditer les éléments statiques, mais créer une chronologie de mouvement dédiée qui travaille sur les mêmes identifiants de calques. Éviter de maintenir trois compositions indépendantes pour le PNG, le canvas animé et le lecteur API.

### Première tranche mise en place

Le catalogue `config/socialFormats.js` fournit maintenant un même jeu de profils plateforme à l’Atelier social et au panneau de dimensions de Canvas. Canvas permet toujours la saisie manuelle (64–6000 px), ajuste l’affichage du plan après changement de format et signale que les calques ne sont pas automatiquement remaquettés. La publication des gabarits borne maintenant le poids JSON, le nombre de calques et les dimensions; elle rejette les scripts/propriétés d’événements et les images distantes, `data:` ou hors des dossiers publics `/uploads/` et `/canvas/`. Ces contrôles sont appliqués côté GED Next et Nest.

Le gestionnaire de bibliothèque permet de consulter les styles intégrés, d’en créer une copie nommée, puis d’en modifier la palette, les blocs affichés, leur composition et les variantes de dimensions. Chaque variante possède maintenant « Éditer dans Canvas » : l’atelier Fabric complet s’ouvre sur le format choisi pour déplacer, redimensionner, tourner, ajouter, supprimer et styliser les calques, puis enregistrer cette composition comme modèle social. Dans le panneau Objet, « Contenu du bloc » choisit un champ dynamique (titre, résumé, sujet, date, etc.) ou « Texte fixe »; les images et couleurs peuvent aussi être fixes ou liées aux champs proposés. Le rendu de carte charge le document de calques et remplace les slots dynamiques par les données du post. Les formats sans document Canvas gardent le rendu historique. Les modèles personnalisés restent partagés entre Visuels sociaux, Programmation sociale, Template graphique et l’aperçu animé.

### Bibliothèque administrable des modèles visuels

Depuis **Administration → Atelier graphique → Visuels sociaux** ou **Programmation sociale**, ouvrir **Bibliothèque de modèles**. La bibliothèque affiche les styles intégrés (à cloner pour préserver les préréglages communs) et les copies personnalisées. Une copie peut être renommée, changer de composition/style de départ et de couleurs, puis recevoir une ou plusieurs variantes avec dimensions personnalisables. « Modifier » met à jour une copie; « Cloner » crée une nouvelle variante indépendante; « Supprimer » retire uniquement la copie personnalisée.

Les modèles sont enregistrés dans le document CMS `social-publishing` (champ `visualDesigns`), pas dans le stockage du navigateur. Ils apparaissent dans les sélecteurs **Modèle visuel** et **Template graphique**. Une copie peut aussi être choisie comme **Ambiance animée** : sa palette, ses blocs et sa forme sont utilisés dans le canvas animé. Les profils de sortie sont partagés entre l’atelier social et la programmation; les dimensions personnalisées sont conservées par variante et utilisées au rendu. Les valeurs sont bornées et filtrées à la lecture (identifiant/nom, styles autorisés, couleurs hexadécimales, maximum de modèles/variantes et dimensions de 320 à 2560 px). Pour l’éditeur libre : **Administration → Atelier graphique → Visuels sociaux** (ou **Programmation sociale**) → **Bibliothèque de modèles** → créer/cloner puis ouvrir une variante avec **Éditer dans Canvas**. Dans Canvas, les boutons **Annuler** et **Rétablir** sont visibles dans la barre du haut (raccourcis Ctrl+Z et Ctrl+Maj+Z). Ouvrez l’onglet **Blocs** pour ajouter Image, Logo / marque, Titre, Résumé, Sujet / catégorie ou Date / lieu / détails; l’œil sur chaque ligne masque/réaffiche les calques liés. Utilisez ensuite le menu **Exporter → Enregistrer dans le modèle social**; l’enregistrement associe la planche à cette variante et met à jour la bibliothèque CMS. Pour animer un calque, sélectionnez-le puis réglez **Animation du calque** (entrée, sortie, délai, durée et interpolation). Ces réglages restent dans le gabarit et s’appliquent à l’aperçu et à l’export vidéo de Programmation sociale lorsque le modèle Canvas est choisi comme ambiance animée.

## Outils existants et limites actuelles

| Outil | Ce qu’il fait aujourd’hui | Limite importante pour une édition cohérente |
| --- | --- | --- |
| `components/admin/SocialGraphicsStudio.tsx` et `/admin/media/social` | Choix du contenu, de la plateforme et de formats prédéfinis; styles, couleurs, image, alignement et positions numériques de titre/logo; QR/code-barres; aperçu et envoi vers Canvas. | Le visuel final de la carte est un rendu image. L’envoi de ce rendu dans Canvas ne transforme pas son titre, ses formes et son fond en calques éditables séparément. |
| `config/socialTemplates.js`, `config/socialTheme.js`, `lib/canvasRenderer.js`, `/api/social-card` | Presets, compositions Canvas libres enregistrées par variante, slots de contenu dynamiques, rendu PNG côté serveur et garde-fous de contraste/couleur. | Le renderer Canvas2D reproduit les calques usuels (texte, image, formes simples, polygone, ligne); certains objets Fabric avancés ne sont pas encore reproduits dans les sorties sociales. |
| `components/canvas/CanvasStudio.tsx` et `lib/canvas/*` | Éditeur statique à calques : texte, images, formes, traits, pinceau, couleurs/dégradés, dimensions personnalisées, import/export, historique et modèles GED. | Son document décrit une composition statique; il n’a pas de chronologie native par calque ni de contrat d’animation partagé avec le lecteur social. |
| `public/canvas/templates/` et `GET/POST /api/admin/ged/templates` | Catalogue de gabarits de Canvas versionnés par fichier JSON et index; les gabarits peuvent contenir des zones modifiables. | Ces gabarits Fabric et les styles de `socialTemplates.js` sont deux familles différentes : un gabarit Canvas n’est pas automatiquement un style de carte ni un storyboard animé. |
| `components/admin/SocialPublishingStudio.tsx`, `SocialAnimatedCanvas.tsx` et `/api/social-slideshow` | Composition multi-diapositive; transitions, effets de titre/texte, thèmes, délais, aléatoire; export navigateur WebM et lecteur HTML. Les pistes audio peuvent être stockées en GED pour le lecteur. | Le rendu animé utilise une composition et un moteur distincts du canvas Fabric. Le lecteur API consomme des cartes/images; il ne restitue pas encore un document de calques arbitraire Fabric. MP4 dépend de l’encodeur disponible. |

Cette séparation explique pourquoi changer un preset ou une ambiance dans un outil ne met pas toujours à jour l’autre : les contrôles n’alimentent pas tous le même modèle de données ni le même moteur de rendu.

### Parcours conseillé aujourd’hui

- **Créer une carte de réseau rapidement :** Administration → Atelier social; choisir contenu, plateforme, format, thème et positions; vérifier l’aperçu puis enregistrer le rendu dans la GED.
- **Déplacer ou ajouter des calques sur un visuel existant :** ouvrir le visuel dans Atelier graphique. À noter : si la source est un PNG déjà aplati, le texte qui y est dessiné ne peut pas être séparé; il faut repartir d’un gabarit à calques ou recréer les éléments.
- **Créer un gabarit réutilisable pour l’Atelier graphique :** ouvrir une planche, modifier ses calques, puis Réglages/Exporter → « Publier comme gabarit ». Les gabarits livrés sont des JSON versionnés sous `public/canvas/templates/`.
- **Créer un diaporama animé :** sélectionner et ordonner les diapositives, régler transitions, thèmes, animations, délais et audio; enregistrer les sources audio dans la GED pour qu’elles soient accessibles au lecteur API. Le lecteur démarre le son après une action de l’utilisateur.
- **Créer une composition sociale libre :** dans la Bibliothèque de modèles, cloner ou créer un modèle, choisir une variante et cliquer **Éditer dans Canvas**. Ajouter ou modifier les calques dans l’atelier, sélectionner pour chaque objet un champ dynamique ou une valeur fixe, puis **Exporter → Enregistrer dans le modèle social**. La variante utilise le document Canvas dans les aperçus/rendus de carte et reste choisissable dans les ateliers sociaux. Le moteur social serveur prend en charge les calques texte, images, formes simples, ellipses, triangles et traits; les types Fabric non pris en charge par Canvas2D sont ignorés au rendu social mais restent enregistrés et éditables dans Canvas.

## Architecture cible : un document de design, plusieurs rendus

### Contrat de gabarit déclaratif

Créer un schéma JSON versionné et validé, indépendant de Fabric et de Canvas2D. Les versions de schéma sont migrées explicitement; un document inconnu ou invalide doit être refusé avec un message lisible, pas exécuté comme du code.

Exemple de structure indicative :

```json
{
  "schemaVersion": 1,
  "id": "sari-article-carre",
  "revision": 1,
  "name": { "fr": "Article · carré", "en": "Article · square" },
  "artboards": [
    {
      "id": "instagram-square",
      "platform": "instagram",
      "width": 1080,
      "height": 1080,
      "safeArea": { "top": 72, "right": 64, "bottom": 72, "left": 64 },
      "layers": [
        {
          "id": "title",
          "type": "text",
          "binding": "content.title",
          "frame": { "x": 8, "y": 62, "width": 84, "height": 20, "unit": "percent" },
          "style": { "fontToken": "heading", "colorToken": "onSurface", "align": "start" },
          "motion": { "enter": "rise", "exit": "fade", "durationMs": 500, "delayMs": 80 }
        }
      ]
    }
  ],
  "theme": { "tokens": { "primary": "brand.primary", "surface": "brand.surface" } },
  "timeline": { "slideDurationMs": 4000, "transition": "wipe", "transitionMs": 700 },
  "audio": { "musicAsset": null, "loop": true, "volume": 0.35, "cues": [] }
}
```

Les champs de l’exemple constituent une **proposition**, pas le contrat actuel du dépôt.

### Calques et géométrie

Types de calques prévus : texte lié à un champ de contenu, image/recadrage, forme, icône de catalogue, tracé libre et éventuellement bloc vectoriel simple. Chaque élément a un `id` stable, un ordre, une position, une taille, une rotation, une visibilité, un style et des contraintes.

- Stocker les positions en fractions ou pourcentages du plan de travail, puis convertir en pixels au rendu. Les dimensions de sortie restent les dimensions exactes du profil plateforme.
- Ajouter des ancrages et marges de sécurité; ne pas simplement étirer un carré en bannière. Chaque ratio peut avoir une variante du gabarit ou des règles de reflow testées.
- Définir des limites sur les côtés, nombre de calques, points d’un tracé, nombre de polices et taille des images. Le moteur existant borne déjà le plan Canvas; ces limites doivent aussi s’appliquer au schéma partagé.
- Les images doivent utiliser une référence GED ou une URL validée; elles ne doivent pas provoquer de récupération arbitraire côté serveur.

### Thèmes de marque

Ne pas recopier les couleurs SARI dans chaque gabarit. Résoudre les jetons sémantiques depuis une palette de marque partagée : `primary`, `secondary`, `accent`, `surface`, `onSurface`, `muted`, `success`, `warning`. Un thème peut fournir ses propres valeurs, mais le système doit vérifier leur validité et la lisibilité du texte sur le fond.

Le rendu doit respecter les dimensions des plateformes, le sens RTL, la locale, les polices autorisées, les marges de sécurité et les limites de texte. Les modes clairs/sombres doivent calculer une couleur de texte de contraste; les couleurs personnalisées ne doivent pas pouvoir rendre un contenu illisible sans avertissement.

### Chronologie d’animation et audio

La chronologie doit distinguer clairement :

- durée d’affichage de chaque diapositive;
- durée de la transition et délai avant la transition;
- animation d’entrée et de sortie de chaque calque;
- effet global de transition entre diapositives;
- pistes musicales (boucle, volume, fondus) et effets ponctuels synchronisés.

Les animations sont des noms d’effets autorisés et des valeurs bornées — durée, délai, easing, direction — jamais des scripts, expressions ou CSS fourni par l’utilisateur. Le lecteur API doit obtenir les références audio publiques GED, afficher les commandes nécessaires et n’essayer aucun autoplay sonore. L’utilisateur peut régler une musique par défaut dans ses préférences de composition; le fichier lui-même reste une référence d’asset et non une donnée audio en base.

## Éditeur recommandé

### Ne pas dupliquer le Canvas

Conserver l’Atelier graphique comme éditeur de **composition** et lui ajouter un mode/profil « Réseaux sociaux ». Réutiliser son moteur pour les opérations statiques déjà maîtrisées : glisser-déposer, sélection, calques, formes, traits, texte, recadrage, grille, guides, undo/redo, dimensions personnalisées et GED.

Ajouter une chronologie dédiée à côté du canvas, plutôt que d’ajouter des notions de temps partout dans les composants du moteur statique. Elle modifie les propriétés de mouvement attachées aux mêmes `layer.id`; elle ne crée pas un deuxième objet de dessin.

### Disposition de l’interface proposée

1. **Rail outils :** sélection, texte, image/GED, formes, icônes SARI, tracé libre, ligne/flèche.
2. **Plan central :** zone de travail à l’échelle, guides, safe area, grille, alignement, accrochage et aperçu plateforme.
3. **Inspecteur :** position X/Y, largeur/hauteur, rotation, opacité, remplissage/dégradé, contour, typographie, ancrage, recadrage et ordre.
4. **Chronologie (mode animé) :** rangées par calque et par diapositive, poignées de durée, apparition/disparition et marqueurs audio.
5. **Catalogue :** sélectionner, prévisualiser, dupliquer, enregistrer comme brouillon, publier une révision et restaurer une révision précédente.

Le glisser-déposer doit toujours rester possible par les champs numériques; prévoir undo/redo, clavier, focus visible, texte alternatif et contrôles accessibles. Une interaction « glisser » seule ne suffit pas pour un usage précis ou accessible.

## Cycle de vie des modèles

### Modèles intégrés

- Les modèles fournis par SARI sont versionnés dans le dépôt, identifiés de façon stable et validés par tests.
- Modifier un modèle publié crée une révision; ne pas changer silencieusement le rendu d’une publication déjà en file.
- Chaque modèle expose les ratios et plateformes réellement couverts, les champs de contenu liés, les safe areas, les polices et les règles de contraste.

### Modèles administrés

- L’administrateur crée une copie d’un modèle existant, ajuste couleurs, position, taille et couches, puis enregistre un brouillon.
- La validation contrôle le schéma, les références GED, les formats, les limites et le rendu de chaque ratio.
- La publication exige une permission d’administration appropriée et conserve auteur, date, révision et historique.
- Prévisualiser l’aperçu de contenu réel pour chaque format avant publication; pouvoir revenir à la version précédente.

Les métadonnées de catalogue peuvent être partagées via le magasin CMS existant; les assets image/audio sont dans la GED. Un gabarit est public s’il est rendu publiquement ou référence des assets de `public/uploads`; aucun secret, jeton API ou document privé ne doit y être incorporé.

## Sécurité, vie privée et cohérence du site

1. **Pas de code arbitraire dans les modèles.** Aucun `eval`, script, URL `javascript:`, HTML libre, import de police distante ou CSS exécuté. Les formes et animations proviennent d’une liste contrôlée; les icônes sont des identifiants d’un registre.
2. **Validation à chaque frontière.** Valider la version du schéma, les nombres finis, dimensions, points, palette, chaînes, nombre d’éléments et taille JSON côté client et serveur. Une validation UI seule n’est pas une protection.
3. **Médias sûrs.** Filtrer par extension et signature réelle (magic bytes), type MIME et taille. Les appels réseau du renderer restent limités aux hôtes publics autorisés; éviter SSRF vers réseau privé, métadonnées cloud, `file:` ou `data:` non borné.
4. **GED publique.** Un asset dans `public/uploads` est public et partageable; ne pas y téléverser une piste privée ou une donnée personnelle non destinée à diffusion. Les références aux fichiers ne remplacent pas les droits d’accès.
5. **Secrets et API.** Les identifiants sociaux restent dans le coffre serveur chiffré; les gabarits et URL du lecteur ne contiennent jamais les jetons. Le lecteur n’est pas un canal d’automatisation de publication.
6. **Rendu public.** Garder CSP, CORS, limitation de débit, bornes de durée et de dimensions. Les paramètres de l’URL de lecteur peuvent être journalisés par le navigateur, le proxy ou le serveur; ne pas y placer de texte confidentiel.
7. **Audio/licences.** Garder l’asset et ses métadonnées de licence/source; proposer une validation éditoriale avant diffusion. L’audio du lecteur commence après un geste explicite de l’utilisateur, conformément aux règles des navigateurs.
8. **Protection de marque.** Définir des jetons SARI et des marges non destructibles dans les modèles de marque; avertir lorsqu’un logo, texte ou contraste sort de la safe area.

## Plan de développement proposé

### Phase 0 — Contrat et inventaire

- Définir le schéma `SocialTemplate` et ses règles de migration.
- Établir la table de correspondance entre `SOCIAL_STYLE_PRESETS`, les modèles Canvas GED, les thèmes et les formats sociaux.
- Ajouter un outil de validation CLI et des tests de rendu des presets existants; figer des images de référence pour détecter les régressions.

**Critère d’acceptation :** les modèles actuels sont listés, avec formats, style, tokens et champs; la conversion vers le nouveau schéma est testée sans changement visuel inattendu.

### Phase 1 — Catalogue unifié et édition statique

- Charger les modèles sociaux dans le panneau Gabarits du Canvas.
- Créer un modèle à calques plutôt qu’importer une image aplatie depuis SocialGraphicsStudio.
- Éditer positions, dimensions personnalisées, couleurs, photos, texte, formes, icônes et tracés; enregistrer dans GED/CMS avec révisions.
- Ajouter des profils de formats pour Instagram, Facebook, LinkedIn, YouTube, X et Pinterest sans supposer qu’ils partagent les mêmes ratios.

**Critère d’acceptation :** un titre, une image, un logo et une forme provenant d’un modèle restent quatre calques distincts après enregistrement, réouverture, export et changement de format.

### Phase 2 — Adaptation par plateforme et contrôle de marque

- Définir une variante explicite ou des règles de reflow pour chaque ratio.
- Montrer les safe areas, limites de caractères et zones réservées aux contrôles d’interface des plateformes.
- Vérifier locales FR/EN/AR, RTL, polices, contraste et tailles de sortie.

**Critère d’acceptation :** toutes les variantes prévues s’aperçoivent dans leur taille réelle, sans texte tronqué ni logo hors zone.

### Phase 3 — Mouvement et lecteur

- Ajouter timeline et contrôles d’entrée/sortie par calque; conserver le choix entre transition fixe et aléatoire.
- Ajouter tempo, pause, durée de transition, musique en boucle, volume, fade-in/out et effets ponctuels.
- Réutiliser le même document design pour l’aperçu Canvas et le lecteur API.
- L’audio du lecteur est référencé par asset GED et nécessite un clic « Lecture/Activer le son »; le son ne doit pas être lancé silencieusement ni sans geste utilisateur.

**Critère d’acceptation :** une même animation, palette et géométrie apparaissent dans l’aperçu, le lecteur API et l’export avec un écart temporel documenté.

### Phase 4 — Exports robustes et exploitation

- WebM navigateur comme chemin léger; MP4 uniquement si l’encodeur natif est disponible.
- Si MP4 universel est exigé, évaluer un worker de rendu côté serveur avec FFmpeg maintenu, isolé, quotas, nettoyage des fichiers temporaires et surveillance mémoire. Ne pas exécuter FFmpeg avec arguments utilisateur non contrôlés.
- Enregistrer les sorties dans la GED avec type/préfixe vidéo, format MIME, dimensions, durée et référence au modèle/révision.

**Critère d’acceptation :** tests de compatibilité par navigateur, rendu de test audio/vidéo, interruption/échec propre, limites de taille et reprise d’export.

## Tests de non-régression à maintenir

- Importer, dupliquer, enregistrer, réouvrir et publier un modèle; vérifier le numéro de révision.
- Parcourir les presets de chaque ratio et comparer le rendu serveur PNG au rendu Canvas.
- Tester textes longs, absence d’image, images interdites, SVG hostile, polices manquantes et modèle JSON malformé.
- Tester coordonnées/rotation, glisser-déposer, clavier, undo/redo, zoom, haute résolution et conversion RTL.
- Tester l’absence d’autoplay, l’activation audio explicite, boucle, cue ponctuel, piste absente et CORS refusé.
- Tester export WebM, disponibilité/absence de MP4 et enregistrement/réouverture GED.

## Fichiers de référence

- `components/admin/SocialGraphicsStudio.tsx` — atelier social de cartes et transfert vers Canvas.
- `config/socialTemplates.js`, `config/socialTheme.js`, `lib/canvasRenderer.js` — préréglages et renderer de carte.
- `components/canvas/CanvasStudio.tsx`, `lib/canvas/engine.ts`, `lib/canvas/document.ts` — éditeur statique Fabric et formats de document.
- `public/canvas/templates/index.json`, `lib/ged/client.ts` — catalogue actuel de gabarits Canvas et persistance GED.
- `components/admin/SocialPublishingStudio.tsx`, `components/admin/SocialAnimatedCanvas.tsx`, `app/api/social-slideshow/route.js` — composition animée, export et lecteur.
- `docs/ATELIER-GRAPHIQUE.md`, `docs/social-card-api.md` — guide de l’éditeur et contrat de l’API image.
