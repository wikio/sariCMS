'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowRight, BookOpen, Check, ChevronDown, CircleHelp, ExternalLink, FileText, Grid2X2, Lightbulb, ListTree, Search, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { Locale } from '@/lib/i18n';

type Topic = { id: string; title: string; text: string; tags: string[] };
type ModuleGuide = Topic & { route: string; routeLabel: string; steps: string[]; tip: string; visual: 'home' | 'catalog' | 'detail' | 'form' | 'account' | 'reading' };
type Faq = Topic & { answer: string };
type Rule = Topic & { route: string; routeLabel: string };
type Content = {
  eyebrow: string; title: string; intro: string; searchLabel: string; searchHint: string; clear: string;
  contents: string; treeTitle: string; treeHome: string; treeModules: string; treeBlocks: string; treeRules: string; treeFaq: string;
  all: string; filterModules: string; filterBlocks: string; filterRules: string; filterFaq: string; results: string; noResults: string;
  openSection: string; tryPage: string; howTitle: string; tipLabel: string; visualLabel: string; illustrative: string;
  modulesTitle: string; modulesIntro: string; blocksTitle: string; blocksIntro: string; rulesTitle: string; rulesIntro: string;
  faqTitle: string; faqIntro: string; fluidTitle: string; fluidIntro: string; fluidPoints: string[];
  treeItems: Array<{ label: string; route: string }>; modules: ModuleGuide[]; blocks: Topic[]; rules: Rule[]; faqs: Faq[];
  footerNote: string; resultCount: (n: number) => string;
};

const C: Record<Locale, Content> = {
  fr: {
    eyebrow: 'CENTRE D’AIDE · VITRINE', title: 'Le guide pratique du site',
    intro: 'Retrouvez les pages publiques, comprenez les modules et leurs blocs, suivez les parcours utiles et trouvez une réponse dans la FAQ. Ce guide concerne l’utilisation de la vitrine, pas l’administration.',
    searchLabel: 'Rechercher dans le guide', searchHint: 'Essayez « devis », « compte », « événements », « bloc » ou une règle…', clear: 'Effacer',
    contents: 'Dans ce guide', treeTitle: 'Arborescence publique', treeHome: 'Accueil', treeModules: 'Modules de la vitrine', treeBlocks: 'Sections et blocs', treeRules: 'Règles et charte', treeFaq: 'Questions fréquentes',
    all: 'Tout', filterModules: 'Modules', filterBlocks: 'Blocs', filterRules: 'Règles', filterFaq: 'FAQ', results: 'Résultats de recherche', noResults: 'Aucun résultat. Essayez un autre mot ou une expression plus courte.',
    openSection: 'Aller à la rubrique', tryPage: 'Ouvrir la page', howTitle: 'Comment l’utiliser', tipLabel: 'Astuce', visualLabel: 'Repère visuel', illustrative: 'Schéma illustratif — le contenu réel varie selon les pages et les options du site.',
    modulesTitle: 'Pages et modules publics', modulesIntro: 'Les liens présents sur le site peuvent varier selon la langue, la page consultée et les modules publiés. Utilisez la navigation du site pour accéder aux pages effectivement disponibles.',
    blocksTitle: 'Comprendre les sections et les blocs', blocksIntro: 'Une page rassemble plusieurs sections. Chaque section peut présenter un bloc de contenu, une liste, un formulaire ou un appel à l’action. Les noms ci-dessous décrivent ce que vous voyez en tant que visiteur.',
    rulesTitle: 'Charte, conditions et bons réflexes', rulesIntro: 'Les règles officielles affichées sur le site prévalent sur ce guide. Consultez les textes juridiques avant d’envoyer une demande, de créer un compte ou de transmettre des informations personnelles.',
    faqTitle: 'Questions fréquentes', faqIntro: 'Réponses rapides sur la navigation et les fonctions de la vitrine.',
    fluidTitle: 'Navigation fluide, animations et accessibilité', fluidIntro: 'Le site utilise des transitions visuelles pour clarifier les changements d’état et rendre les parcours plus lisibles. Elles ne doivent pas empêcher l’accès au contenu.',
    fluidPoints: [
      'Utilisez le menu principal pour changer de rubrique et le fil d’Ariane pour remonter dans une page.',
      'Les effets d’apparition, survols et transitions sont décoratifs : attendez la fin du chargement avant de recommencer une action.',
      'Sur mobile, le menu et les cartes s’adaptent à l’écran. Faites défiler la page plutôt que de zoomer horizontalement.',
      'Le système respecte le réglage « réduire les animations » de votre appareil. Le contenu reste disponible sans effets.',
      'Si une action semble figée, vérifiez votre connexion, actualisez une fois la page et évitez les doubles clics sur un paiement ou un formulaire.'
    ],
    treeItems: [
      { label: 'Solutions', route: '/solutions' }, { label: 'Services', route: '/services' }, { label: 'Produits', route: '/products' },
      { label: 'Actualités', route: '/news' }, { label: 'Événements', route: '/events' }, { label: 'Carrières', route: '/careers' },
      { label: 'Recherche', route: '/search' }, { label: 'Panier', route: '/cart' }, { label: 'Contact', route: '/contact' },
      { label: 'Connexion', route: '/connexion' }, { label: 'Créer un compte', route: '/inscription' }, { label: 'Espace client', route: '/dashboard' },
      { label: 'Mentions et politiques', route: '/legal' },
    ],
    modules: [
      { id: 'guide-home', title: 'Accueil', text: 'La page d’accueil présente les contenus mis en avant et les raccourcis vers les rubriques. Les cartes et boutons conduisent vers une page de détail ou une action.', tags: ['bannière', 'accueil', 'menu', 'raccourci', 'section'], route: '/', routeLabel: 'Accueil', visual: 'home', steps: ['Parcourez la navigation du haut ou faites défiler les sections.', 'Ouvrez une carte pour consulter son contenu complet.', 'Utilisez les boutons d’action pour passer à la rubrique concernée.'], tip: 'Un bouton « En savoir plus » ouvre souvent une page de détail; un bouton « Contact » mène au formulaire.' },
      { id: 'guide-solutions', title: 'Solutions et services', text: 'Les pages Solutions et Services expliquent les offres disponibles. Une fiche présente généralement un titre, une description, des visuels et un moyen de demander plus d’informations.', tags: ['offre', 'service', 'solution', 'fiche', 'demande'], route: '/solutions', routeLabel: 'Solutions', visual: 'detail', steps: ['Choisissez une catégorie ou une fiche dans la liste.', 'Lisez les détails, conditions et éléments associés.', 'Suivez le lien d’action pour demander un devis ou contacter l’équipe.'], tip: 'Une fiche peut être visible dans une langue et masquée dans une autre; si elle manque, revenez à la liste ou changez la langue du site.' },
      { id: 'guide-products', title: 'Catalogue de produits', text: 'Le catalogue permet de parcourir les produits publiés, consulter leurs caractéristiques et, selon la configuration, ajouter des articles au panier ou demander un devis.', tags: ['catalogue', 'produit', 'prix', 'stock', 'panier', 'devis'], route: '/products', routeLabel: 'Produits', visual: 'catalog', steps: ['Parcourez les catégories et utilisez la recherche si elle est proposée.', 'Ouvrez la fiche produit pour lire les options, le prix et la disponibilité affichés.', 'Choisissez la quantité puis ajoutez au panier ou utilisez l’action indiquée.', 'Vérifiez le récapitulatif du panier avant de poursuivre.'], tip: 'Le prix, le stock et les options affichés sur la fiche font foi pour votre demande. Une demande n’est pas nécessairement une commande confirmée.' },
      { id: 'guide-news', title: 'Actualités', text: 'Les actualités publient des annonces, nouvelles et articles. Une carte mène à un article complet avec sa date et ses informations.', tags: ['nouvelles', 'article', 'publication', 'date'], route: '/news', routeLabel: 'Actualités', visual: 'reading', steps: ['Parcourez les articles ou groupes proposés.', 'Ouvrez un titre pour accéder à l’article complet.', 'Utilisez le fil d’Ariane ou le bouton de retour pour retrouver la liste.'], tip: 'Vérifiez la date de publication et les liens associés lorsqu’une information peut avoir changé.' },
      { id: 'guide-events', title: 'Événements', text: 'La rubrique Événements présente les activités publiées, leurs dates, lieux et modalités. Une inscription peut demander une connexion ou des coordonnées.', tags: ['activité', 'agenda', 'inscription', 'date', 'lieu'], route: '/events', routeLabel: 'Événements', visual: 'catalog', steps: ['Ouvrez un événement pour lire sa description, sa date et son lieu.', 'Vérifiez les conditions ou la disponibilité des places.', 'Utilisez le bouton d’inscription et confirmez les informations demandées.'], tip: 'Après l’envoi, conservez le message de confirmation. Pour modifier ou annuler, suivez les indications de l’événement ou contactez l’organisateur.' },
      { id: 'guide-careers', title: 'Carrières et candidatures', text: 'Les offres de carrière décrivent les postes et les critères demandés. Le formulaire de candidature peut demander un CV, des coordonnées et des réponses complémentaires.', tags: ['emploi', 'poste', 'candidature', 'cv', 'recrutement'], route: '/careers', routeLabel: 'Carrières', visual: 'form', steps: ['Lisez les responsabilités, exigences et date limite de l’offre.', 'Préparez des documents lisibles dans les formats acceptés.', 'Complétez les champs obligatoires puis vérifiez les pièces jointes.', 'Envoyez une seule candidature complète et gardez le message de confirmation.'], tip: 'N’envoyez que les renseignements nécessaires à votre candidature et assurez-vous d’avoir sélectionné le bon fichier.' },
      { id: 'guide-search', title: 'Recherche sur le site', text: 'La recherche interne aide à retrouver des pages, produits et contenus indexés. Les résultats peuvent dépendre des mots saisis et des éléments publiés.', tags: ['chercher', 'filtre', 'mot-clé', 'résultat', 'navigation'], route: '/search', routeLabel: 'Recherche', visual: 'reading', steps: ['Saisissez un mot précis ou une expression courte.', 'Essayez un synonyme si aucun résultat n’apparaît.', 'Ouvrez le résultat correspondant et vérifiez son contexte.'], tip: 'La recherche de ce guide est indépendante de la recherche générale du site : elle porte uniquement sur cette documentation.' },
      { id: 'guide-contact', title: 'Contact et demandes', text: 'Le formulaire de contact sert à poser une question ou transmettre une demande. Les champs obligatoires et le type de demande guident son traitement.', tags: ['message', 'formulaire', 'courriel', 'demande', 'captcha'], route: '/contact', routeLabel: 'Contact', visual: 'form', steps: ['Choisissez le sujet le plus proche de votre demande.', 'Indiquez un moyen de réponse valide et décrivez le besoin clairement.', 'Joignez un fichier seulement si le formulaire le permet et si cela est utile.', 'Envoyez une fois et attendez la confirmation à l’écran ou par courriel.'], tip: 'Ne transmettez jamais de mot de passe, de données bancaires complètes ou d’informations sensibles qui ne sont pas nécessaires.' },
      { id: 'guide-cart', title: 'Panier et demandes d’achat', text: 'Le panier réunit les articles sélectionnés. Avant de confirmer, contrôlez les quantités, les options, l’adresse et les conditions affichées.', tags: ['achat', 'commande', 'quantité', 'paiement', 'panier'], route: '/cart', routeLabel: 'Panier', visual: 'detail', steps: ['Relisez chaque ligne et ajustez la quantité si nécessaire.', 'Vérifiez les frais, délais, conditions et coordonnées demandés.', 'Confirmez uniquement après avoir vérifié le récapitulatif.', 'Conservez le numéro ou le courriel de confirmation.'], tip: 'Ajouter un article au panier ne confirme pas à lui seul une commande ou un paiement.' },
      { id: 'guide-account', title: 'Compte, connexion et espace client', text: 'Un compte permet d’accéder aux fonctions réservées, de consulter certaines demandes et de gérer votre profil. L’inscription peut exiger la confirmation de l’adresse courriel.', tags: ['compte', 'inscription', 'connexion', 'mot de passe', 'courriel', 'confirmation'], route: '/connexion', routeLabel: 'Connexion', visual: 'account', steps: ['Créez un compte avec une adresse courriel que vous consultez.', 'Si un message de confirmation est demandé, ouvrez le lien reçu avant de vous connecter.', 'Utilisez « Mot de passe oublié » si nécessaire et suivez le lien à usage limité.', 'Déconnectez-vous sur un appareil partagé.'], tip: 'Vérifiez le dossier de courrier indésirable et l’orthographe de l’adresse si le courriel attendu n’arrive pas.' },
      { id: 'guide-legal', title: 'Mentions, confidentialité et conditions', text: 'Les documents juridiques indiquent l’identité de l’éditeur, les règles d’utilisation et les informations sur la confidentialité. Lisez la version en vigueur avant d’utiliser un service.', tags: ['charte', 'conditions', 'confidentialité', 'mentions légales', 'règles'], route: '/legal', routeLabel: 'Informations légales', visual: 'reading', steps: ['Ouvrez les informations légales depuis le pied de page ou l’arborescence.', 'Sélectionnez le document concerné.', 'Vérifiez sa date de mise à jour et contactez l’équipe si une clause n’est pas claire.'], tip: 'En cas de différence entre le guide et un document officiel, le document officiel applicable prévaut.' },
    ],
    blocks: [
      { id: 'block-header', title: 'En-tête, menus et fil d’Ariane', text: 'L’en-tête donne accès à la navigation, à la langue, à la recherche, au compte et parfois au panier. Le fil d’Ariane montre où se situe une page et offre un chemin de retour.', tags: ['menu', 'navigation', 'langue', 'fil d’ariane'] },
      { id: 'block-hero', title: 'Bannière et introduction', text: 'La bannière ou section d’introduction annonce le sujet de la page. Le titre, le texte court et le bouton d’action aident à choisir la suite.', tags: ['bannière', 'titre', 'bouton', 'hero'] },
      { id: 'block-cards', title: 'Cartes et listes', text: 'Les cartes regroupent un aperçu, une image, un titre et parfois un statut ou une date. Sélectionnez le titre ou le bouton pour ouvrir le détail.', tags: ['carte', 'liste', 'grille', 'bloc'] },
      { id: 'block-detail', title: 'Page de détail', text: 'Une page de détail fournit les informations complètes d’un produit, d’un service, d’un article ou d’un événement. Vérifiez les dates, options et conditions avant d’agir.', tags: ['détail', 'fiche', 'contenu'] },
      { id: 'block-form', title: 'Formulaire et validation', text: 'Les formulaires indiquent les champs obligatoires. Les erreurs s’affichent près du champ ou au moment de l’envoi; corrigez-les puis soumettez une fois.', tags: ['formulaire', 'champ', 'validation', 'captcha'] },
      { id: 'block-footer', title: 'Pied de page et liens utiles', text: 'Le pied de page regroupe les coordonnées, les rubriques et les liens juridiques. Certains liens peuvent être masqués si la rubrique n’est pas publiée.', tags: ['pied de page', 'lien', 'contact', 'légal'] },
    ],
    rules: [
      { id: 'rule-charter', title: 'Charte de bonne utilisation', text: 'Utilisez le site de manière licite et respectueuse. Ne publiez pas de contenu illégal, trompeur, offensant ou portant atteinte aux droits d’autrui. Ne tentez pas de perturber le service ni de contourner ses contrôles.', tags: ['charte', 'respect', 'abus', 'contenu'], route: '/legal', routeLabel: 'Consulter les règles publiées' },
      { id: 'rule-accuracy', title: 'Exactitude des renseignements', text: 'Fournissez des coordonnées exactes et maintenez-les à jour. Relisez les formulaires, pièces jointes, quantités et choix avant envoi; une confirmation à l’écran ne remplace pas les conditions d’acceptation.', tags: ['renseignements', 'formulaire', 'exactitude', 'confirmation'], route: '/legal', routeLabel: 'Voir les conditions' },
      { id: 'rule-privacy', title: 'Vie privée et données personnelles', text: 'Ne transmettez que les données nécessaires à votre demande. Consultez la politique de confidentialité pour connaître les informations recueillies, leur usage, leur conservation et les moyens de joindre le responsable.', tags: ['vie privée', 'confidentialité', 'données', 'sécurité'], route: '/legal', routeLabel: 'Lire la politique de confidentialité' },
      { id: 'rule-rights', title: 'Droits d’auteur et contenus', text: 'Respectez les droits sur les textes, images, marques et documents. N’envoyez que des pièces que vous êtes autorisé à communiquer et à utiliser.', tags: ['droit', 'copyright', 'image', 'document'], route: '/legal', routeLabel: 'Consulter les mentions légales' },
    ],
    faqs: [
      { id: 'faq-find', title: 'Comment retrouver une page ou un produit ?', text: 'Utilisez le menu du site, la recherche générale ou l’arborescence de ce guide.', answer: 'Pour un contenu de la vitrine, utilisez la recherche dans l’en-tête ou ouvrez la rubrique correspondante. Pour les instructions, saisissez un mot dans la recherche de cette page et filtrez les résultats par module, bloc, règle ou FAQ.', tags: ['recherche', 'trouver', 'produit', 'page', 'menu'] },
      { id: 'faq-missing', title: 'Pourquoi un module ou un lien est-il absent ?', text: 'Toutes les rubriques ne sont pas nécessairement publiées ou visibles dans chaque langue.', answer: 'Le site peut afficher seulement les pages publiées et actives. Essayez une autre langue, retournez à l’accueil ou contactez l’équipe si vous pensez qu’un lien devrait être disponible.', tags: ['absent', 'introuvable', 'lien', 'langue', 'visibilité'] },
      { id: 'faq-create-account', title: 'Je ne peux pas me connecter après l’inscription', text: 'Une confirmation de l’adresse courriel peut être nécessaire.', answer: 'Ouvrez le courriel de confirmation et suivez le lien avant de vous connecter. Vérifiez les courriers indésirables. Si le lien a expiré, retournez à la page de confirmation et demandez un nouveau message.', tags: ['connexion', 'inscription', 'confirmation', 'courriel', 'compte'] },
      { id: 'faq-email', title: 'Je n’ai pas reçu le courriel attendu', text: 'Vérifiez l’adresse saisie, les dossiers de filtrage et attendez quelques minutes.', answer: 'Confirmez que l’adresse courriel est correcte, vérifiez les dossiers indésirables et promotions, puis demandez un nouvel envoi si cette option est proposée. Ne partagez pas le lien de confirmation avec une autre personne.', tags: ['courriel', 'email', 'confirmation', 'retard', 'spam'] },
      { id: 'faq-form', title: 'Que faire si un formulaire affiche une erreur ?', text: 'Lisez le message, corrigez le champ indiqué et réessayez une seule fois.', answer: 'Vérifiez les champs obligatoires, le format des coordonnées et les pièces jointes. Si le problème persiste, notez le message d’erreur et contactez le site sans transmettre de mot de passe.', tags: ['erreur', 'formulaire', 'captcha', 'envoi'] },
      { id: 'faq-order', title: 'Mon panier confirme-t-il ma commande ?', text: 'Non. Une commande est confirmée seulement après la dernière étape et son accusé de réception.', answer: 'Le panier est un récapitulatif. Suivez toutes les étapes de confirmation et conservez le numéro ou le courriel de confirmation. Si aucun accusé n’apparaît, vérifiez votre compte avant de soumettre de nouveau.', tags: ['panier', 'commande', 'achat', 'paiement'] },
      { id: 'faq-language', title: 'Comment changer la langue ?', text: 'Utilisez le sélecteur de langue dans l’en-tête.', answer: 'Choisissez une langue dans le sélecteur. Certaines pages ou certains contenus peuvent ne pas être disponibles dans toutes les langues; le site peut alors revenir à une page équivalente ou afficher moins de résultats.', tags: ['langue', 'traduction', 'arabe', 'anglais'] },
      { id: 'faq-legal', title: 'Où consulter la charte et les conditions ?', text: 'Les liens officiels sont dans le pied de page et dans la rubrique légale.', answer: 'Ouvrez « Informations légales » depuis le pied de page. Consultez les conditions d’utilisation et la politique de confidentialité. Les textes officiels en vigueur priment sur les résumés de ce guide.', tags: ['charte', 'conditions', 'confidentialité', 'légal'] },
      { id: 'faq-accessibility', title: 'Les animations peuvent-elles être réduites ?', text: 'Le site respecte le réglage de réduction des animations de votre appareil.', answer: 'Activez « Réduire les animations » dans les réglages d’accessibilité de votre appareil ou navigateur. Les transitions décoratives sont alors supprimées ou limitées; elles ne sont pas nécessaires pour accéder aux fonctions.', tags: ['animation', 'fluidité', 'accessibilité', 'mouvement'] },
    ],
    footerNote: 'Ce guide est un complément d’aide. Les informations, disponibilités et règles officielles publiées sur le site restent la référence.',
    resultCount: (n) => `${n} résultat${n > 1 ? 's' : ''}`,
  },
  en: {
    eyebrow: 'HELP CENTRE · PUBLIC WEBSITE', title: 'Your practical website guide',
    intro: 'Explore public pages, understand modules and page blocks, follow common journeys and search the FAQ. This guide is for using the public website, not the administration area.',
    searchLabel: 'Search this guide', searchHint: 'Try “quote”, “account”, “events”, “block” or a rule…', clear: 'Clear',
    contents: 'In this guide', treeTitle: 'Public site map', treeHome: 'Home', treeModules: 'Website modules', treeBlocks: 'Sections and blocks', treeRules: 'Rules and charter', treeFaq: 'Frequently asked questions',
    all: 'All', filterModules: 'Modules', filterBlocks: 'Blocks', filterRules: 'Rules', filterFaq: 'FAQ', results: 'Search results', noResults: 'No results. Try a different or shorter search term.',
    openSection: 'Go to section', tryPage: 'Open page', howTitle: 'How to use it', tipLabel: 'Tip', visualLabel: 'Visual guide', illustrative: 'Illustrative diagram — actual content varies by page and site settings.',
    modulesTitle: 'Public pages and modules', modulesIntro: 'Links may vary by language, page and published modules. Use the site navigation to reach the pages currently available.',
    blocksTitle: 'Understanding sections and blocks', blocksIntro: 'A page brings together sections. Each section can contain content, a list, a form or a call to action. These descriptions explain what visitors see.',
    rulesTitle: 'Charter, terms and good practices', rulesIntro: 'Official rules published on the website take precedence over this guide. Review them before submitting requests, creating an account or sharing personal information.',
    faqTitle: 'Frequently asked questions', faqIntro: 'Quick answers about navigating and using the public website.',
    fluidTitle: 'Smooth navigation, motion and accessibility', fluidIntro: 'Visual transitions clarify changes and make journeys easier to follow. They should never prevent access to content.',
    fluidPoints: [
      'Use the main menu to change sections and breadcrumbs to move back through a page.',
      'Entrance effects, hover states and transitions are decorative: let a page finish loading before repeating an action.',
      'On mobile, menus and cards adapt to the screen. Scroll vertically instead of zooming horizontally.',
      'The site respects your device’s reduced-motion setting. Content remains available without animation.',
      'If an action seems stuck, check your connection, refresh once and avoid double-clicking payment or form buttons.'
    ],
    treeItems: [
      { label: 'Solutions', route: '/solutions' }, { label: 'Services', route: '/services' }, { label: 'Products', route: '/products' },
      { label: 'News', route: '/news' }, { label: 'Events', route: '/events' }, { label: 'Careers', route: '/careers' },
      { label: 'Search', route: '/search' }, { label: 'Cart', route: '/cart' }, { label: 'Contact', route: '/contact' },
      { label: 'Sign in', route: '/connexion' }, { label: 'Create an account', route: '/inscription' }, { label: 'Customer area', route: '/dashboard' },
      { label: 'Legal information', route: '/legal' },
    ],
    modules: [
      { id: 'guide-home', title: 'Home', text: 'The home page highlights selected content and shortcuts to key sections. Cards and buttons lead to details or an action.', tags: ['banner', 'home', 'menu', 'shortcut', 'section'], route: '/', routeLabel: 'Home', visual: 'home', steps: ['Browse the top navigation or scroll through the sections.', 'Open a card to read its full content.', 'Use action buttons to continue to the relevant page.'], tip: '“Learn more” usually opens a detail page; a “Contact” button leads to a form.' },
      { id: 'guide-solutions', title: 'Solutions and services', text: 'Solutions and Services explain the available offerings. A detail page usually includes a title, description, visuals and a way to request more information.', tags: ['offer', 'service', 'solution', 'detail', 'request'], route: '/solutions', routeLabel: 'Solutions', visual: 'detail', steps: ['Choose a category or item from the list.', 'Review the details, conditions and related information.', 'Follow the action link to request a quote or contact the team.'], tip: 'An item may be available in one language and hidden in another; return to the list or switch the site language.' },
      { id: 'guide-products', title: 'Product catalogue', text: 'Browse published products, view their details and, depending on site settings, add items to a cart or request a quote.', tags: ['catalogue', 'product', 'price', 'stock', 'cart', 'quote'], route: '/products', routeLabel: 'Products', visual: 'catalog', steps: ['Browse categories or use search if available.', 'Open a product to review options, price and displayed availability.', 'Choose a quantity and add it to the cart or follow the listed action.', 'Check the cart summary before continuing.'], tip: 'The price, stock and options shown on the product page apply to your request. A request is not always a confirmed order.' },
      { id: 'guide-news', title: 'News', text: 'News pages publish announcements and articles. Select a card to open the full story and its publication date.', tags: ['news', 'article', 'publication', 'date'], route: '/news', routeLabel: 'News', visual: 'reading', steps: ['Browse the articles or groups shown.', 'Open a headline to read the full article.', 'Use breadcrumbs or the back link to return to the list.'], tip: 'Check the publication date and related links when information may have changed.' },
      { id: 'guide-events', title: 'Events', text: 'Events show published activities, dates, locations and participation details. Registration may require an account or contact details.', tags: ['activity', 'calendar', 'registration', 'date', 'location'], route: '/events', routeLabel: 'Events', visual: 'catalog', steps: ['Open an event to read its description, date and location.', 'Check the conditions and whether places are available.', 'Use the registration button and confirm the requested details.'], tip: 'Keep the confirmation message. Follow the event instructions or contact the organizer to change or cancel.' },
      { id: 'guide-careers', title: 'Careers and applications', text: 'Job listings describe roles and requirements. An application form may ask for a CV, contact details and additional answers.', tags: ['job', 'role', 'application', 'cv', 'recruitment'], route: '/careers', routeLabel: 'Careers', visual: 'form', steps: ['Review responsibilities, requirements and the closing date.', 'Prepare readable documents in accepted formats.', 'Complete required fields and check attachments.', 'Submit one complete application and keep the confirmation.'], tip: 'Only provide information needed for the application and make sure you selected the correct file.' },
      { id: 'guide-search', title: 'Site search', text: 'Search helps find indexed pages, products and content. Results depend on the search terms and what is published.', tags: ['search', 'filter', 'keyword', 'result', 'navigation'], route: '/search', routeLabel: 'Search', visual: 'reading', steps: ['Enter a specific word or short phrase.', 'Try a synonym if there are no results.', 'Open a relevant result and review its context.'], tip: 'This guide’s search is separate from the main site search and only searches this documentation.' },
      { id: 'guide-contact', title: 'Contact and requests', text: 'Use the contact form to ask a question or submit a request. Required fields and the subject help route it correctly.', tags: ['message', 'form', 'email', 'request', 'captcha'], route: '/contact', routeLabel: 'Contact', visual: 'form', steps: ['Choose the subject that best matches your request.', 'Provide a valid reply address and describe what you need.', 'Attach a file only if the form allows it and it is useful.', 'Submit once and wait for on-screen or email confirmation.'], tip: 'Never share passwords, full payment details or unnecessary sensitive information.' },
      { id: 'guide-cart', title: 'Cart and purchase requests', text: 'The cart gathers selected items. Before confirming, review quantities, options, address and displayed terms.', tags: ['purchase', 'order', 'quantity', 'payment', 'cart'], route: '/cart', routeLabel: 'Cart', visual: 'detail', steps: ['Review each line and adjust quantities if needed.', 'Check fees, delivery times, terms and requested contact details.', 'Confirm only after checking the summary.', 'Keep the confirmation number or email.'], tip: 'Adding an item to the cart does not by itself confirm an order or payment.' },
      { id: 'guide-account', title: 'Account, sign-in and customer area', text: 'An account provides access to restricted features and selected requests or profile details. Email confirmation may be required after sign-up.', tags: ['account', 'sign-up', 'sign-in', 'password', 'email', 'confirmation'], route: '/connexion', routeLabel: 'Sign in', visual: 'account', steps: ['Create an account with an email address you can access.', 'If asked, open the confirmation email link before signing in.', 'Use “Forgot password” if needed and follow the limited-use link.', 'Sign out on a shared device.'], tip: 'Check junk mail and the spelling of your email address if the expected message does not arrive.' },
      { id: 'guide-legal', title: 'Legal notices, privacy and terms', text: 'Legal documents identify the publisher and explain site rules and privacy practices. Review the current version before using a service.', tags: ['charter', 'terms', 'privacy', 'legal notices', 'rules'], route: '/legal', routeLabel: 'Legal information', visual: 'reading', steps: ['Open legal information from the footer or site map.', 'Select the document you need.', 'Check its update date and contact the team if a clause is unclear.'], tip: 'If this guide differs from an official document, the applicable official document takes precedence.' },
    ],
    blocks: [
      { id: 'block-header', title: 'Header, menus and breadcrumbs', text: 'The header provides navigation, language, search, account and sometimes cart access. Breadcrumbs show where you are and offer a way back.', tags: ['menu', 'navigation', 'language', 'breadcrumb'] },
      { id: 'block-hero', title: 'Banner and introduction', text: 'A banner or introduction tells you what the page is about. The title, short text and action button help you choose what to do next.', tags: ['banner', 'title', 'button', 'hero'] },
      { id: 'block-cards', title: 'Cards and lists', text: 'Cards group a preview, image, title and sometimes a status or date. Select a title or button to open the full item.', tags: ['card', 'list', 'grid', 'block'] },
      { id: 'block-detail', title: 'Detail page', text: 'A detail page provides full information about a product, service, article or event. Check dates, options and conditions before acting.', tags: ['detail', 'item', 'content'] },
      { id: 'block-form', title: 'Forms and validation', text: 'Forms mark required fields. Errors appear near a field or at submission; correct them and submit once more.', tags: ['form', 'field', 'validation', 'captcha'] },
      { id: 'block-footer', title: 'Footer and useful links', text: 'The footer groups contact details, sections and legal links. Some links may be hidden when a section is unpublished.', tags: ['footer', 'link', 'contact', 'legal'] },
    ],
    rules: [
      { id: 'rule-charter', title: 'Good-use charter', text: 'Use the website lawfully and respectfully. Do not publish illegal, misleading or abusive content or infringe others’ rights. Do not disrupt the service or bypass its safeguards.', tags: ['charter', 'respect', 'abuse', 'content'], route: '/legal', routeLabel: 'Read published rules' },
      { id: 'rule-accuracy', title: 'Accurate information', text: 'Provide accurate contact details and keep them current. Review forms, attachments, quantities and choices before submitting; an on-screen message does not replace acceptance terms.', tags: ['information', 'form', 'accuracy', 'confirmation'], route: '/legal', routeLabel: 'Review the terms' },
      { id: 'rule-privacy', title: 'Privacy and personal data', text: 'Share only the information needed for your request. Read the privacy policy to understand what is collected, how it is used and retained, and how to contact the responsible team.', tags: ['privacy', 'data', 'security'], route: '/legal', routeLabel: 'Read the privacy policy' },
      { id: 'rule-rights', title: 'Copyright and content', text: 'Respect rights in text, images, trademarks and documents. Only submit files you are allowed to share and use.', tags: ['rights', 'copyright', 'image', 'document'], route: '/legal', routeLabel: 'Read legal notices' },
    ],
    faqs: [
      { id: 'faq-find', title: 'How do I find a page or product?', text: 'Use the site menu, site-wide search or this guide’s site map.', answer: 'For website content, use search in the header or open the relevant section. For instructions, search this guide and filter by module, block, rule or FAQ.', tags: ['search', 'find', 'product', 'page', 'menu'] },
      { id: 'faq-missing', title: 'Why is a module or link missing?', text: 'Not every section is necessarily published or visible in every language.', answer: 'The site may show only published and active pages. Try another language, return to the home page or contact the team if you believe a link should be available.', tags: ['missing', 'not found', 'link', 'language', 'visibility'] },
      { id: 'faq-create-account', title: 'I cannot sign in after registering', text: 'You may need to confirm your email address first.', answer: 'Open the confirmation email and follow its link before signing in. Check junk mail. If the link expired, return to the confirmation page and request a new message.', tags: ['sign in', 'register', 'confirmation', 'email', 'account'] },
      { id: 'faq-email', title: 'I did not receive the expected email', text: 'Check the address, filtered folders and allow a few minutes.', answer: 'Confirm the email address is correct, check junk and promotions folders, then request another message if offered. Do not share your confirmation link.', tags: ['email', 'confirmation', 'delay', 'spam'] },
      { id: 'faq-form', title: 'What if a form shows an error?', text: 'Read the message, correct the field and try once more.', answer: 'Check required fields, contact formats and attachments. If the issue persists, note the error and contact the site without sharing your password.', tags: ['error', 'form', 'captcha', 'submit'] },
      { id: 'faq-order', title: 'Does my cart confirm an order?', text: 'No. An order is confirmed only after the final step and acknowledgement.', answer: 'The cart is a summary. Complete the confirmation steps and keep the order number or email. If no acknowledgement appears, check your account before submitting again.', tags: ['cart', 'order', 'purchase', 'payment'] },
      { id: 'faq-language', title: 'How do I change the language?', text: 'Use the language selector in the header.', answer: 'Choose a language in the selector. Some pages or content may not be available in every language, so an equivalent page or fewer results may appear.', tags: ['language', 'translation', 'Arabic', 'English'] },
      { id: 'faq-legal', title: 'Where can I read the charter and terms?', text: 'Official links are in the footer and legal information section.', answer: 'Open Legal Information from the footer. Review the terms of use and privacy policy. Current official documents take precedence over this guide.', tags: ['charter', 'terms', 'privacy', 'legal'] },
      { id: 'faq-accessibility', title: 'Can animations be reduced?', text: 'The site respects your device’s reduced-motion setting.', answer: 'Enable “Reduce motion” in your device or browser accessibility settings. Decorative transitions will be reduced or removed; they are not required to use site features.', tags: ['animation', 'smooth', 'accessibility', 'motion'] },
    ],
    footerNote: 'This guide is supplementary help. Information, availability and official rules published on the website remain the reference.',
    resultCount: (n) => `${n} result${n === 1 ? '' : 's'}`,
  },
  ar: {
    eyebrow: 'مركز المساعدة · الموقع العام', title: 'دليلك العملي لاستخدام الموقع',
    intro: 'تعرّف على الصفحات العامة والوحدات وأقسام الصفحات، واتبع المسارات الشائعة وابحث في الأسئلة الشائعة. هذا الدليل لاستخدام واجهة الموقع، وليس لوحة الإدارة.',
    searchLabel: 'ابحث في الدليل', searchHint: 'جرّب «طلب عرض سعر» أو «حساب» أو «الفعاليات» أو «قسم»…', clear: 'مسح',
    contents: 'محتويات الدليل', treeTitle: 'خريطة الموقع العامة', treeHome: 'الرئيسية', treeModules: 'وحدات الموقع', treeBlocks: 'الأقسام والكتل', treeRules: 'القواعد والميثاق', treeFaq: 'الأسئلة الشائعة',
    all: 'الكل', filterModules: 'الوحدات', filterBlocks: 'الأقسام', filterRules: 'القواعد', filterFaq: 'الأسئلة', results: 'نتائج البحث', noResults: 'لا توجد نتائج. جرّب كلمة مختلفة أو أقصر.',
    openSection: 'انتقل إلى القسم', tryPage: 'فتح الصفحة', howTitle: 'طريقة الاستخدام', tipLabel: 'نصيحة', visualLabel: 'دليل مرئي', illustrative: 'رسم توضيحي — يختلف المحتوى الفعلي حسب الصفحة وإعدادات الموقع.',
    modulesTitle: 'الصفحات والوحدات العامة', modulesIntro: 'قد تختلف الروابط حسب اللغة والصفحة والوحدات المنشورة. استخدم قائمة الموقع للوصول إلى الصفحات المتاحة فعليًا.',
    blocksTitle: 'فهم الأقسام والكتل', blocksIntro: 'تتكون الصفحة من عدة أقسام، وقد يعرض كل قسم محتوى أو قائمة أو نموذجًا أو زرًا للإجراء. توضح هذه الأوصاف ما يراه زائر الموقع.',
    rulesTitle: 'الميثاق والشروط والممارسات الجيدة', rulesIntro: 'تسود القواعد الرسمية المنشورة في الموقع على هذا الدليل. راجعها قبل إرسال طلب أو إنشاء حساب أو مشاركة معلومات شخصية.',
    faqTitle: 'الأسئلة الشائعة', faqIntro: 'إجابات سريعة حول التنقل واستخدام الموقع العام.',
    fluidTitle: 'سهولة التنقل والحركة وإمكانية الوصول', fluidIntro: 'توضح الانتقالات المرئية التغييرات وتجعل المسارات أسهل. يجب ألا تمنع الوصول إلى المحتوى.',
    fluidPoints: [
      'استخدم القائمة الرئيسية للتنقل بين الأقسام ومسار التنقل للعودة داخل الصفحة.',
      'تأثيرات الظهور والتحويم شكلية؛ انتظر اكتمال تحميل الصفحة قبل تكرار الإجراء.',
      'تتكيف القوائم والبطاقات مع شاشة الهاتف. مرّر رأسيًا بدلًا من التكبير الأفقي.',
      'يحترم الموقع إعداد تقليل الحركة في جهازك، ويبقى المحتوى متاحًا دون رسوم متحركة.',
      'إذا بدا الإجراء متوقفًا، فتحقق من الاتصال وحدّث الصفحة مرة واحدة وتجنب النقر المزدوج على الدفع أو النماذج.'
    ],
    treeItems: [
      { label: 'الحلول', route: '/solutions' }, { label: 'الخدمات', route: '/services' }, { label: 'المنتجات', route: '/products' },
      { label: 'الأخبار', route: '/news' }, { label: 'الفعاليات', route: '/events' }, { label: 'الوظائف', route: '/careers' },
      { label: 'البحث', route: '/search' }, { label: 'السلة', route: '/cart' }, { label: 'اتصل بنا', route: '/contact' },
      { label: 'تسجيل الدخول', route: '/connexion' }, { label: 'إنشاء حساب', route: '/inscription' }, { label: 'حساب العميل', route: '/dashboard' },
      { label: 'المعلومات القانونية', route: '/legal' },
    ],
    modules: [
      { id: 'guide-home', title: 'الصفحة الرئيسية', text: 'تعرض الصفحة الرئيسية المحتوى المميز وروابط مختصرة إلى الأقسام. تنقل البطاقات والأزرار إلى التفاصيل أو إلى إجراء.', tags: ['الرئيسية', 'قائمة', 'رابط', 'قسم'], route: '/', routeLabel: 'الرئيسية', visual: 'home', steps: ['تصفح القائمة العلوية أو مرّر بين الأقسام.', 'افتح البطاقة لقراءة المحتوى الكامل.', 'استخدم أزرار الإجراءات للانتقال إلى الصفحة المناسبة.'], tip: 'ينقل زر «اعرف المزيد» عادةً إلى صفحة التفاصيل، بينما ينقل زر الاتصال إلى النموذج.' },
      { id: 'guide-solutions', title: 'الحلول والخدمات', text: 'تشرح صفحتا الحلول والخدمات العروض المتاحة. تعرض صفحة التفاصيل عادةً عنوانًا ووصفًا وصورًا وطريقة لطلب معلومات إضافية.', tags: ['عرض', 'خدمة', 'حل', 'تفاصيل'], route: '/solutions', routeLabel: 'الحلول', visual: 'detail', steps: ['اختر فئة أو عنصرًا من القائمة.', 'راجع التفاصيل والشروط والمعلومات المرتبطة.', 'اتبع رابط الإجراء لطلب عرض سعر أو التواصل مع الفريق.'], tip: 'قد يظهر المحتوى بلغة ويُخفى بلغة أخرى؛ ارجع إلى القائمة أو غيّر لغة الموقع.' },
      { id: 'guide-products', title: 'كتالوج المنتجات', text: 'تصفح المنتجات المنشورة واطلع على تفاصيلها، وقد تتمكن حسب إعدادات الموقع من إضافتها إلى السلة أو طلب عرض سعر.', tags: ['كتالوج', 'منتج', 'سعر', 'مخزون', 'سلة'], route: '/products', routeLabel: 'المنتجات', visual: 'catalog', steps: ['تصفح الفئات أو استخدم البحث إن توفر.', 'افتح المنتج لمراجعة الخيارات والسعر والتوفر.', 'حدد الكمية وأضف المنتج إلى السلة أو اتبع الإجراء الموضح.', 'راجع ملخص السلة قبل المتابعة.'], tip: 'السعر والمخزون والخيارات المعروضة هي المرجع لطلبك. ولا يعني الطلب دائمًا تأكيد الشراء.' },
      { id: 'guide-news', title: 'الأخبار', text: 'تنشر صفحة الأخبار الإعلانات والمقالات. افتح البطاقة لقراءة المقال كاملًا وتاريخ نشره.', tags: ['أخبار', 'مقال', 'نشر', 'تاريخ'], route: '/news', routeLabel: 'الأخبار', visual: 'reading', steps: ['تصفح المقالات أو المجموعات المعروضة.', 'افتح العنوان لقراءة المقال كاملًا.', 'استخدم مسار التنقل أو زر الرجوع للعودة إلى القائمة.'], tip: 'تحقق من تاريخ النشر والروابط المرتبطة إذا كان المحتوى قابلًا للتغيير.' },
      { id: 'guide-events', title: 'الفعاليات', text: 'تعرض الفعاليات المنشورة ومواعيدها وأماكنها وشروط المشاركة. وقد يتطلب التسجيل حسابًا أو بيانات اتصال.', tags: ['نشاط', 'موعد', 'تسجيل', 'مكان'], route: '/events', routeLabel: 'الفعاليات', visual: 'catalog', steps: ['افتح الفعالية لقراءة الوصف والتاريخ والمكان.', 'تحقق من الشروط وتوفر المقاعد.', 'استخدم زر التسجيل وأكد البيانات المطلوبة.'], tip: 'احتفظ برسالة التأكيد، واتبع تعليمات الفعالية أو تواصل مع المنظم للتعديل أو الإلغاء.' },
      { id: 'guide-careers', title: 'الوظائف والترشح', text: 'توضح عروض العمل المهام والمتطلبات. وقد يطلب نموذج الترشح سيرة ذاتية وبيانات اتصال وإجابات إضافية.', tags: ['وظيفة', 'ترشح', 'سيرة ذاتية', 'توظيف'], route: '/careers', routeLabel: 'الوظائف', visual: 'form', steps: ['راجع المسؤوليات والمتطلبات وآخر موعد.', 'جهز مستندات واضحة بالصيغة المقبولة.', 'أكمل الحقول المطلوبة وتحقق من المرفقات.', 'أرسل طلبًا مكتملًا واحدًا واحتفظ بالتأكيد.'], tip: 'أرسل المعلومات الضرورية فقط وتأكد من اختيار الملف الصحيح.' },
      { id: 'guide-search', title: 'البحث في الموقع', text: 'يساعد البحث على العثور على الصفحات والمنتجات والمحتوى المفهرس. تعتمد النتائج على الكلمات والمحتوى المنشور.', tags: ['بحث', 'تصفية', 'كلمة', 'نتيجة'], route: '/search', routeLabel: 'البحث', visual: 'reading', steps: ['اكتب كلمة دقيقة أو عبارة قصيرة.', 'جرّب مرادفًا إذا لم تظهر نتائج.', 'افتح النتيجة المناسبة وتحقق من سياقها.'], tip: 'بحث هذا الدليل مستقل عن بحث الموقع ويبحث في هذه الوثيقة فقط.' },
      { id: 'guide-contact', title: 'الاتصال والطلبات', text: 'يتيح نموذج الاتصال طرح سؤال أو إرسال طلب. تساعد الحقول المطلوبة والموضوع على توجيه رسالتك.', tags: ['رسالة', 'نموذج', 'بريد', 'طلب'], route: '/contact', routeLabel: 'اتصل بنا', visual: 'form', steps: ['اختر الموضوع الأقرب إلى طلبك.', 'أدخل وسيلة رد صالحة واشرح ما تحتاجه.', 'أرفق ملفًا فقط إذا كان النموذج يسمح وكان ذلك مفيدًا.', 'أرسل مرة واحدة وانتظر التأكيد على الشاشة أو بالبريد.'], tip: 'لا ترسل كلمة مرور أو بيانات دفع كاملة أو معلومات حساسة غير ضرورية.' },
      { id: 'guide-cart', title: 'السلة وطلبات الشراء', text: 'تجمع السلة العناصر المحددة. قبل التأكيد، راجع الكميات والخيارات والعنوان والشروط المعروضة.', tags: ['شراء', 'طلب', 'كمية', 'دفع', 'سلة'], route: '/cart', routeLabel: 'السلة', visual: 'detail', steps: ['راجع كل بند وعدل الكمية عند الحاجة.', 'تحقق من الرسوم والمدة والشروط وبيانات الاتصال.', 'أكد بعد مراجعة الملخص فقط.', 'احتفظ برقم التأكيد أو الرسالة.'], tip: 'إضافة منتج للسلة لا تؤكد الطلب أو الدفع وحدها.' },
      { id: 'guide-account', title: 'الحساب وتسجيل الدخول', text: 'يتيح الحساب الوصول إلى الوظائف المحمية وبعض الطلبات والملف الشخصي. قد يلزم تأكيد البريد بعد التسجيل.', tags: ['حساب', 'تسجيل', 'دخول', 'كلمة مرور', 'بريد'], route: '/connexion', routeLabel: 'تسجيل الدخول', visual: 'account', steps: ['أنشئ حسابًا بعنوان بريد يمكنك الوصول إليه.', 'إذا طُلب التأكيد، افتح رسالة البريد واتبع الرابط قبل الدخول.', 'استخدم «نسيت كلمة المرور» عند الحاجة واتبع الرابط المحدود الاستخدام.', 'سجل الخروج من الأجهزة المشتركة.'], tip: 'تحقق من البريد غير المرغوب فيه ومن كتابة عنوانك بشكل صحيح.' },
      { id: 'guide-legal', title: 'الإشعارات والخصوصية والشروط', text: 'تحدد الوثائق القانونية هوية الناشر وقواعد الاستخدام وممارسات الخصوصية. راجع النسخة الحالية قبل استخدام الخدمة.', tags: ['ميثاق', 'شروط', 'خصوصية', 'قانوني'], route: '/legal', routeLabel: 'المعلومات القانونية', visual: 'reading', steps: ['افتح المعلومات القانونية من التذييل أو خريطة الموقع.', 'اختر الوثيقة المطلوبة.', 'راجع تاريخ التحديث وتواصل مع الفريق إذا لم يتضح بند.'], tip: 'إذا اختلف هذا الدليل عن وثيقة رسمية، تسود الوثيقة الرسمية المعمول بها.' },
    ],
    blocks: [
      { id: 'block-header', title: 'الترويسة والقوائم ومسار التنقل', text: 'تتيح الترويسة الوصول إلى القائمة واللغة والبحث والحساب والسلة أحيانًا. يوضح مسار التنقل مكانك ويوفر طريقًا للعودة.', tags: ['قائمة', 'تنقل', 'لغة', 'مسار'] },
      { id: 'block-hero', title: 'الواجهة التمهيدية', text: 'توضح الواجهة موضوع الصفحة. ويساعد العنوان والنص القصير وزر الإجراء على اختيار الخطوة التالية.', tags: ['واجهة', 'عنوان', 'زر', 'قسم'] },
      { id: 'block-cards', title: 'البطاقات والقوائم', text: 'تجمع البطاقة ملخصًا وصورة وعنوانًا وربما حالة أو تاريخًا. اختر العنوان أو الزر لفتح العنصر كاملًا.', tags: ['بطاقة', 'قائمة', 'شبكة', 'كتلة'] },
      { id: 'block-detail', title: 'صفحة التفاصيل', text: 'تعرض صفحة التفاصيل معلومات كاملة عن منتج أو خدمة أو مقال أو فعالية. تحقق من التاريخ والخيارات والشروط قبل الإجراء.', tags: ['تفاصيل', 'عنصر', 'محتوى'] },
      { id: 'block-form', title: 'النماذج والتحقق', text: 'تحدد النماذج الحقول المطلوبة. تظهر الأخطاء بجانب الحقل أو عند الإرسال؛ صححها ثم أرسل مرة أخرى.', tags: ['نموذج', 'حقل', 'تحقق', 'captcha'] },
      { id: 'block-footer', title: 'التذييل والروابط المفيدة', text: 'يجمع التذييل معلومات الاتصال والأقسام والروابط القانونية. وقد تختفي بعض الروابط إذا لم يكن القسم منشورًا.', tags: ['تذييل', 'رابط', 'اتصال', 'قانوني'] },
    ],
    rules: [
      { id: 'rule-charter', title: 'ميثاق الاستخدام الجيد', text: 'استخدم الموقع بشكل قانوني ومحترم. لا تنشر محتوى غير قانوني أو مضلل أو مسيئًا ولا تنتهك حقوق الآخرين. لا تعطل الخدمة ولا تتجاوز وسائل الحماية.', tags: ['ميثاق', 'احترام', 'إساءة', 'محتوى'], route: '/legal', routeLabel: 'اقرأ القواعد المنشورة' },
      { id: 'rule-accuracy', title: 'دقة المعلومات', text: 'أدخل بيانات اتصال صحيحة وحافظ على تحديثها. راجع النماذج والمرفقات والكميات والاختيارات قبل الإرسال.', tags: ['معلومات', 'نموذج', 'دقة', 'تأكيد'], route: '/legal', routeLabel: 'راجع الشروط' },
      { id: 'rule-privacy', title: 'الخصوصية والبيانات الشخصية', text: 'لا تشارك إلا البيانات اللازمة لطلبك. راجع سياسة الخصوصية لمعرفة البيانات التي تجمع وكيف تستخدم وتحفظ وطرق التواصل مع المسؤول.', tags: ['خصوصية', 'بيانات', 'أمان'], route: '/legal', routeLabel: 'اقرأ سياسة الخصوصية' },
      { id: 'rule-rights', title: 'حقوق المحتوى والنشر', text: 'احترم حقوق النصوص والصور والعلامات والوثائق. أرسل فقط ملفات يحق لك مشاركتها واستخدامها.', tags: ['حقوق', 'نشر', 'صورة', 'وثيقة'], route: '/legal', routeLabel: 'اقرأ الإشعارات القانونية' },
    ],
    faqs: [
      { id: 'faq-find', title: 'كيف أعثر على صفحة أو منتج؟', text: 'استخدم قائمة الموقع أو البحث أو خريطة هذا الدليل.', answer: 'للعثور على محتوى الموقع استخدم البحث في الترويسة أو افتح القسم المناسب. وللعثور على تعليمات، ابحث في هذا الدليل وصفِّ النتائج حسب الوحدة أو القسم أو القاعدة أو السؤال.', tags: ['بحث', 'عثور', 'منتج', 'صفحة', 'قائمة'] },
      { id: 'faq-missing', title: 'لماذا لا يظهر قسم أو رابط؟', text: 'قد لا تكون جميع الأقسام منشورة أو ظاهرة بكل اللغات.', answer: 'قد يعرض الموقع الصفحات المنشورة والنشطة فقط. جرّب لغة أخرى أو عد إلى الرئيسية أو تواصل مع الفريق إذا كنت تتوقع ظهور الرابط.', tags: ['غير موجود', 'رابط', 'لغة', 'ظهور'] },
      { id: 'faq-create-account', title: 'لا أستطيع الدخول بعد التسجيل', text: 'قد تحتاج إلى تأكيد عنوان البريد الإلكتروني أولًا.', answer: 'افتح رسالة التأكيد واتبع الرابط قبل تسجيل الدخول. تحقق من البريد غير المرغوب فيه. إذا انتهت صلاحية الرابط، اطلب رسالة جديدة من صفحة التأكيد.', tags: ['دخول', 'تسجيل', 'تأكيد', 'بريد', 'حساب'] },
      { id: 'faq-email', title: 'لم تصلني رسالة البريد المطلوبة', text: 'تحقق من العنوان ومجلدات البريد وانتظر قليلًا.', answer: 'تأكد من صحة عنوان البريد وافحص مجلدات غير المرغوب فيه والعروض، ثم اطلب إعادة الإرسال إذا توفر الخيار. لا تشارك رابط التأكيد مع أي شخص.', tags: ['بريد', 'تأكيد', 'تأخير', 'رسائل مزعجة'] },
      { id: 'faq-form', title: 'ماذا أفعل إذا ظهر خطأ في النموذج؟', text: 'اقرأ الرسالة وصحح الحقل ثم أعد المحاولة مرة واحدة.', answer: 'تحقق من الحقول المطلوبة وصيغة البيانات والمرفقات. إذا استمرت المشكلة، سجّل رسالة الخطأ وتواصل مع الموقع دون مشاركة كلمة المرور.', tags: ['خطأ', 'نموذج', 'captcha', 'إرسال'] },
      { id: 'faq-order', title: 'هل تؤكد السلة الطلب؟', text: 'لا. يتأكد الطلب بعد إكمال الخطوة الأخيرة وظهور الإشعار.', answer: 'السلة ملخص فقط. أكمل خطوات التأكيد واحتفظ برقم الطلب أو البريد. إذا لم يظهر إشعار، تحقق من حسابك قبل إعادة الإرسال.', tags: ['سلة', 'طلب', 'شراء', 'دفع'] },
      { id: 'faq-language', title: 'كيف أغيّر اللغة؟', text: 'استخدم محدد اللغة في الترويسة.', answer: 'اختر اللغة من القائمة. قد لا تتوفر بعض الصفحات أو المحتويات بكل اللغات، وقد تظهر صفحة مكافئة أو نتائج أقل.', tags: ['لغة', 'ترجمة', 'عربي', 'إنجليزي'] },
      { id: 'faq-legal', title: 'أين أجد الميثاق والشروط؟', text: 'توجد الروابط الرسمية في التذييل وقسم المعلومات القانونية.', answer: 'افتح المعلومات القانونية من التذييل، وراجع شروط الاستخدام وسياسة الخصوصية. تسود الوثائق الرسمية الحالية على هذا الدليل.', tags: ['ميثاق', 'شروط', 'خصوصية', 'قانوني'] },
      { id: 'faq-accessibility', title: 'هل يمكن تقليل الحركة والرسوم؟', text: 'يحترم الموقع إعداد تقليل الحركة في جهازك.', answer: 'فعّل خيار تقليل الحركة من إعدادات إمكانية الوصول في جهازك أو متصفحك. ستقل الانتقالات الشكلية أو تختفي، ويمكنك استخدام وظائف الموقع دونها.', tags: ['حركة', 'رسوم', 'سهولة الوصول', 'انسيابية'] },
    ],
    footerNote: 'هذا الدليل مساعدة إضافية. تبقى المعلومات والتوفر والقواعد الرسمية المنشورة في الموقع هي المرجع.',
    resultCount: (n) => `${n} نتيجة`,
  },
};

const filters = ['all', 'modules', 'blocks', 'rules', 'faqs'] as const;
type Filter = typeof filters[number];
type SearchItem = { id: string; title: string; text: string; tags: string[]; kind: Exclude<Filter, 'all'> };

function PagePreview({ variant, locale }: { variant: ModuleGuide['visual']; locale: Locale }) {
  const label = locale === 'ar' ? 'عرض توضيحي' : locale === 'en' ? 'Illustrative preview' : 'Aperçu illustratif';
  const nav = locale === 'ar' ? ['الرئيسية', 'الخدمات', 'اتصل بنا'] : locale === 'en' ? ['Home', 'Services', 'Contact'] : ['Accueil', 'Services', 'Contact'];
  const title = locale === 'ar' ? 'محتوى الصفحة' : locale === 'en' ? 'Page content' : 'Contenu de la page';
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900" aria-label={label}>
      <div className="flex h-7 items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-800">
        <i className="h-2 w-2 rounded-full bg-rose-300" /><i className="h-2 w-2 rounded-full bg-amber-300" /><i className="h-2 w-2 rounded-full bg-emerald-300" />
        <span className="ms-2 h-3 flex-1 rounded-full bg-slate-200 dark:bg-slate-700" />
      </div>
      <div className="p-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
          <span className="h-3 w-12 rounded bg-blue-700" />
          <div className="flex gap-2">{nav.map((n) => <span className="text-[7px] text-slate-500" key={n}>{n}</span>)}</div>
        </div>
        {variant === 'home' && <div className="my-3 rounded-lg bg-gradient-to-r from-blue-900 to-cyan-700 p-3"><span className="block h-2 w-2/3 rounded bg-white/85" /><span className="mt-2 block h-1.5 w-1/2 rounded bg-white/50" /><span className="mt-3 block h-4 w-14 rounded bg-lime-300" /></div>}
        {variant === 'form' && <div className="my-3 rounded-lg bg-slate-100 p-3 dark:bg-slate-800"><span className="mb-2 block h-2 w-1/2 rounded bg-slate-400" /><span className="mb-2 block h-5 rounded border border-slate-200 bg-white dark:border-slate-600 dark:bg-slate-900" /><span className="mb-2 block h-5 rounded border border-slate-200 bg-white dark:border-slate-600 dark:bg-slate-900" /><span className="block h-5 w-16 rounded bg-blue-700" /></div>}
        {variant === 'account' && <div className="my-3 flex justify-center"><div className="w-2/3 rounded-lg border border-slate-200 p-3 dark:border-slate-700"><span className="mx-auto mb-2 block h-3 w-3 rounded-full bg-cyan-600" /><span className="mx-auto mb-2 block h-2 w-1/2 rounded bg-slate-400" /><span className="mb-2 block h-4 rounded bg-slate-100 dark:bg-slate-800" /><span className="mb-2 block h-4 rounded bg-slate-100 dark:bg-slate-800" /><span className="mx-auto block h-4 w-14 rounded bg-blue-700" /></div></div>}
        {(variant === 'catalog' || variant === 'detail' || variant === 'reading') && <>
          <div className="my-3"><span className="mb-2 block h-2 w-1/2 rounded bg-slate-700 dark:bg-slate-300" /><span className="block h-1.5 w-4/5 rounded bg-slate-200 dark:bg-slate-700" /></div>
          {variant === 'detail' ? <div className="grid grid-cols-2 gap-2"><div className="h-12 rounded bg-cyan-100 dark:bg-cyan-950" /><div><span className="mb-2 block h-2 rounded bg-slate-300 dark:bg-slate-700" /><span className="block h-2 w-3/4 rounded bg-slate-200 dark:bg-slate-700" /><span className="mt-3 block h-4 w-12 rounded bg-lime-400" /></div></div>
            : variant === 'reading' ? <div className="space-y-1.5"><span className="block h-1.5 rounded bg-slate-100 dark:bg-slate-800" /><span className="block h-1.5 rounded bg-slate-100 dark:bg-slate-800" /><span className="block h-1.5 w-5/6 rounded bg-slate-100 dark:bg-slate-800" /><span className="mt-2 block h-12 rounded bg-blue-50 dark:bg-blue-950" /></div>
              : <div className="grid grid-cols-3 gap-2">{[1, 2, 3].map((i) => <div key={i} className="rounded border border-slate-100 p-1.5 dark:border-slate-700"><div className="h-8 rounded bg-cyan-50 dark:bg-cyan-950" /><span className="mt-1 block h-1.5 rounded bg-slate-200 dark:bg-slate-700" /><span className="mt-1 block h-1 w-2/3 rounded bg-slate-100 dark:bg-slate-800" /></div>)}</div>}
        </>}
        <div className="mt-3 flex items-center gap-1 border-t border-slate-100 pt-2 dark:border-slate-800"><span className="h-1.5 w-10 rounded bg-slate-200 dark:bg-slate-700" /><span className="h-1.5 w-8 rounded bg-slate-100 dark:bg-slate-800" /><span className="ms-auto text-[7px] text-slate-400">{title}</span></div>
      </div>
    </div>
  );
}

export default function FrontendGuide({ locale }: { locale: Locale }) {
  const c = C[locale] || C.fr;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const normalized = query.trim().toLocaleLowerCase(locale);
  const searchable = useMemo<SearchItem[]>(() => [
    ...c.modules.map((x) => ({ ...x, kind: 'modules' as const })),
    ...c.blocks.map((x) => ({ ...x, kind: 'blocks' as const })),
    ...c.rules.map((x) => ({ ...x, kind: 'rules' as const })),
    ...c.faqs.map((x) => ({ ...x, text: `${x.text} ${x.answer}`, kind: 'faqs' as const })),
  ], [c]);
  const results = normalized ? searchable.filter((x) => (filter === 'all' || x.kind === filter) && `${x.title} ${x.text} ${x.tags.join(' ')}`.toLocaleLowerCase(locale).includes(normalized)) : [];
  const kindLabel = (kind: SearchItem['kind']) => kind === 'modules' ? c.filterModules : kind === 'blocks' ? c.filterBlocks : kind === 'rules' ? c.filterRules : c.filterFaq;
  const jump = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const details = target.closest('details');
    if (details) details.open = true;
    target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };

  const pageLink = (path: string) => path === '/' ? `/${locale}` : `/${locale}${path}`;

  return (
    <main className="guide-page min-h-screen pb-20 pt-28 text-slate-800 dark:text-slate-100" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <div className="container mx-auto max-w-7xl px-4 sm:px-6">
        <header className="guide-reveal relative mb-9 overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-cyan-900 px-6 py-10 text-white shadow-xl sm:px-10 sm:py-14">
          <div className="pointer-events-none absolute -end-12 -top-20 h-64 w-64 rounded-full border-[36px] border-white/5" />
          <div className="pointer-events-none absolute -bottom-28 start-1/3 h-60 w-60 rounded-full bg-cyan-400/10 blur-3xl" />
          <div className="relative max-w-3xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold tracking-wide text-cyan-100"><BookOpen className="h-4 w-4" />{c.eyebrow}</div>
            <h1 className="text-3xl font-black leading-tight sm:text-5xl">{c.title}</h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-blue-100 sm:text-base">{c.intro}</p>
            <a href="#guide-search" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-lime-300 px-4 py-3 font-bold text-slate-950 transition hover:bg-lime-200 focus:outline-none focus:ring-4 focus:ring-lime-200/50"><Search className="h-4 w-4" />{c.searchLabel}<ArrowDown className="h-4 w-4" /></a>
          </div>
        </header>

        <div className="grid items-start gap-7 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="guide-reveal guide-delay-1 lg:sticky lg:top-24">
            <nav aria-label={c.contents} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold"><ListTree className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />{c.contents}</h2>
              <div className="space-y-1 text-sm">
                {[[c.treeHome, 'guide-home'], [c.treeModules, 'guide-modules'], [c.treeBlocks, 'guide-blocks'], [c.treeRules, 'guide-rules'], [c.fluidTitle, 'guide-fluid'], [c.treeFaq, 'guide-faq']].map(([label, id]) => <a key={id} href={`#${id}`} className="block rounded-lg px-3 py-2 text-slate-600 transition hover:bg-cyan-50 hover:text-cyan-900 focus:outline-none focus:ring-2 focus:ring-cyan-500 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-cyan-200">{label}</a>)}
              </div>
              <div className="my-4 border-t border-slate-100 dark:border-slate-800" />
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{c.treeTitle}</h3>
              <div className="grid grid-cols-2 gap-1 text-xs sm:grid-cols-1">
                <Link href={pageLink('/')} className="rounded-md px-2 py-1.5 font-semibold text-blue-800 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-slate-800">⌂ {c.treeHome}</Link>
                {c.treeItems.map((item) => <Link key={item.route} href={pageLink(item.route)} className="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">↳ {item.label}</Link>)}
              </div>
            </nav>
          </aside>

          <div className="min-w-0 space-y-8">
            <section id="guide-search" className="guide-reveal guide-delay-1 scroll-mt-28 rounded-2xl border border-cyan-200 bg-cyan-50/70 p-5 shadow-sm dark:border-cyan-950 dark:bg-cyan-950/20 sm:p-6" aria-labelledby="guide-search-title">
              <div className="mb-3 flex items-center gap-2"><Search className="h-5 w-5 text-cyan-800 dark:text-cyan-200" /><h2 id="guide-search-title" className="text-lg font-extrabold">{c.searchLabel}</h2></div>
              <label className="sr-only" htmlFor="guide-search-input">{c.searchLabel}</label>
              <div className="relative">
                <input id="guide-search-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={c.searchHint} className="w-full rounded-xl border border-slate-300 bg-white py-3 ps-4 pe-12 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-cyan-600 focus:ring-4 focus:ring-cyan-600/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white" />
                {query && <button type="button" onClick={() => setQuery('')} aria-label={c.clear} className="absolute end-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={c.results}>
                {filters.map((f) => <button type="button" key={f} onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1.5 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-cyan-500 ${filter === f ? 'border-cyan-800 bg-cyan-800 text-white dark:border-cyan-400 dark:bg-cyan-300 dark:text-slate-950' : 'border-slate-300 bg-white text-slate-600 hover:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'}`}>{f === 'all' ? c.all : f === 'modules' ? c.filterModules : f === 'blocks' ? c.filterBlocks : f === 'rules' ? c.filterRules : c.filterFaq}</button>)}
              </div>
              {normalized && <div className="mt-4" aria-live="polite"><p className="mb-2 text-xs font-bold text-slate-500">{c.results} · {c.resultCount(results.length)}</p>{results.length ? <ul className="grid gap-2 sm:grid-cols-2">{results.slice(0, 12).map((r) => <li key={r.id}><button type="button" onClick={() => jump(r.id)} className="group flex h-full w-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-start transition hover:border-cyan-500 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"><span className="mt-0.5 rounded-lg bg-cyan-100 p-2 text-cyan-900 dark:bg-cyan-950 dark:text-cyan-200"><ArrowRight className="h-4 w-4" /></span><span><span className="block text-[10px] font-bold uppercase tracking-wide text-cyan-800 dark:text-cyan-300">{kindLabel(r.kind)}</span><span className="font-bold text-slate-800 group-hover:text-cyan-900 dark:text-slate-100 dark:group-hover:text-cyan-200">{r.title}</span><span className="mt-1 line-clamp-2 block text-xs leading-5 text-slate-500 dark:text-slate-400">{r.text}</span></span></button></li>)}</ul> : <p className="rounded-xl bg-white p-4 text-sm text-slate-600 dark:bg-slate-900 dark:text-slate-300">{c.noResults}</p>}</div>}
            </section>

            <section id="guide-home" className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              <div className="mb-4 flex items-center gap-2"><ListTree className="h-5 w-5 text-cyan-700 dark:text-cyan-300" /><h2 className="text-xl font-extrabold">{c.treeTitle}</h2></div>
              <p className="mb-4 text-sm leading-6 text-slate-600 dark:text-slate-300">{c.modulesIntro}</p>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {c.treeItems.map((item, i) => <Link key={item.route} href={pageLink(item.route)} className="group flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:-translate-y-0.5 hover:border-cyan-500 hover:shadow-md dark:border-slate-800">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-black text-cyan-800 group-hover:bg-cyan-100 dark:bg-slate-800 dark:text-cyan-200">{String(i + 1).padStart(2, '0')}</span><span className="min-w-0 flex-1 text-sm font-bold">{item.label}</span><ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-cyan-700" />
                </Link>)}
              </div>
              <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-4 text-sm dark:border-slate-800"><Link href={pageLink('/legal')} className="inline-flex items-center gap-1 font-semibold text-cyan-800 hover:underline dark:text-cyan-300">{c.treeRules}<ExternalLink className="h-3.5 w-3.5" /></Link><Link href={pageLink('/contact')} className="inline-flex items-center gap-1 font-semibold text-cyan-800 hover:underline dark:text-cyan-300">{c.treeItems.find(x => x.route === '/contact')?.label}<ExternalLink className="h-3.5 w-3.5" /></Link></div>
            </section>

            <section id="guide-modules" className="scroll-mt-28">
              <div className="mb-4 flex items-start gap-3"><span className="rounded-xl bg-blue-100 p-2.5 text-blue-900 dark:bg-blue-950 dark:text-blue-200"><Grid2X2 className="h-5 w-5" /></span><div><h2 className="text-2xl font-black">{c.modulesTitle}</h2><p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-400">{c.modulesIntro}</p></div></div>
              <div className="space-y-4">{c.modules.map((m, index) => <article id={m.id} key={m.id} className="guide-reveal scroll-mt-28 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900" style={{ animationDelay: `${Math.min(index * 45, 360)}ms` }}>
                <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_280px]">
                  <div className="p-5 sm:p-6">
                    <div className="mb-2 flex flex-wrap items-center gap-2"><span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-blue-800 dark:bg-blue-950 dark:text-blue-200">{c.filterModules}</span><h3 className="text-lg font-extrabold">{m.title}</h3></div>
                    <p className="mb-4 text-sm leading-6 text-slate-600 dark:text-slate-300">{m.text}</p>
                    <h4 className="mb-2 text-sm font-bold">{c.howTitle}</h4><ol className="mb-4 space-y-2">{m.steps.map((step, i) => <li className="flex gap-2 text-sm leading-6 text-slate-600 dark:text-slate-300" key={step}><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-black text-cyan-900 dark:bg-slate-800 dark:text-cyan-200">{i + 1}</span><span>{step}</span></li>)}</ol>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950 dark:border-amber-950 dark:bg-amber-950/30 dark:text-amber-100"><span className="mb-1 flex items-center gap-1.5 font-extrabold"><Lightbulb className="h-4 w-4" />{c.tipLabel}</span>{m.tip}</div>
                    <Link href={pageLink(m.route)} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-800 px-3.5 py-2 text-sm font-bold text-white transition hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-500/20 dark:bg-cyan-700 dark:hover:bg-cyan-600">{c.tryPage}: {m.routeLabel}<ArrowRight className="h-4 w-4" /></Link>
                  </div>
                  <div className="border-t border-slate-100 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/40 md:border-s-0 md:border-t-0 md:border-s md:p-5">
                    <p className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-500"><Sparkles className="h-3.5 w-3.5" />{c.visualLabel}</p><PagePreview variant={m.visual} locale={locale} /><p className="mt-2 text-[10px] leading-4 text-slate-500 dark:text-slate-400">{c.illustrative}</p>
                  </div>
                </div>
              </article>)}</div>
            </section>

            <section id="guide-blocks" className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              <div className="mb-2 flex items-center gap-2"><Grid2X2 className="h-5 w-5 text-cyan-700 dark:text-cyan-300" /><h2 className="text-2xl font-black">{c.blocksTitle}</h2></div><p className="mb-5 text-sm leading-6 text-slate-600 dark:text-slate-400">{c.blocksIntro}</p>
              <div className="grid gap-3 sm:grid-cols-2">{c.blocks.map((b) => <article id={b.id} key={b.id} className="scroll-mt-28 rounded-xl border border-slate-200 p-4 transition hover:border-cyan-500 hover:shadow-sm dark:border-slate-800"><div className="mb-2 flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-cyan-600" /><h3 className="font-extrabold">{b.title}</h3></div><p className="text-sm leading-6 text-slate-600 dark:text-slate-300">{b.text}</p></article>)}</div>
            </section>

            <section id="guide-rules" className="scroll-mt-28 rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-sm dark:border-amber-950 dark:bg-amber-950/15 sm:p-6">
              <div className="mb-2 flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-amber-800 dark:text-amber-300" /><h2 className="text-2xl font-black">{c.rulesTitle}</h2></div><p className="mb-5 text-sm leading-6 text-slate-700 dark:text-slate-300">{c.rulesIntro}</p>
              <div className="grid gap-3 sm:grid-cols-2">{c.rules.map((r) => <article id={r.id} key={r.id} className="scroll-mt-28 rounded-xl border border-amber-200 bg-white p-4 dark:border-amber-950 dark:bg-slate-900"><h3 className="mb-2 font-extrabold">{r.title}</h3><p className="mb-3 text-sm leading-6 text-slate-600 dark:text-slate-300">{r.text}</p><Link href={pageLink(r.route)} className="inline-flex items-center gap-1 text-xs font-bold text-cyan-800 hover:underline dark:text-cyan-300">{r.routeLabel}<ExternalLink className="h-3.5 w-3.5" /></Link></article>)}</div>
            </section>

            <section id="guide-fluid" className="scroll-mt-28 rounded-2xl bg-gradient-to-br from-slate-900 to-blue-950 p-5 text-white shadow-lg sm:p-6">
              <div className="mb-2 flex items-center gap-2"><Sparkles className="h-5 w-5 text-lime-300" /><h2 className="text-2xl font-black">{c.fluidTitle}</h2></div><p className="mb-4 text-sm leading-6 text-blue-100">{c.fluidIntro}</p><ul className="grid gap-3 sm:grid-cols-2">{c.fluidPoints.map((point) => <li key={point} className="flex gap-2 rounded-xl border border-white/10 bg-white/5 p-3 text-sm leading-6 text-blue-50"><Check className="mt-1 h-4 w-4 shrink-0 text-lime-300" />{point}</li>)}</ul>
            </section>

            <section id="guide-faq" className="scroll-mt-28">
              <div className="mb-4 flex items-start gap-3"><span className="rounded-xl bg-violet-100 p-2.5 text-violet-900 dark:bg-violet-950 dark:text-violet-200"><CircleHelp className="h-5 w-5" /></span><div><h2 className="text-2xl font-black">{c.faqTitle}</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{c.faqIntro}</p></div></div>
              <div className="space-y-2">{c.faqs.map((f) => <details id={f.id} key={f.id} className="group scroll-mt-28 rounded-xl border border-slate-200 bg-white p-4 shadow-sm open:border-cyan-300 dark:border-slate-800 dark:bg-slate-900 dark:open:border-cyan-900"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold marker:hidden [&::-webkit-details-marker]:hidden"><span>{f.title}</span><ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition group-open:rotate-180" /></summary><p className="mt-3 border-t border-slate-100 pt-3 text-sm leading-6 text-slate-600 dark:border-slate-800 dark:text-slate-300">{f.answer}</p></details>)}</div>
            </section>

            <footer className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-5 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"><div className="flex gap-2"><FileText className="mt-0.5 h-4 w-4 shrink-0" />{c.footerNote}</div></footer>
          </div>
        </div>
      </div>
    </main>
  );
}
