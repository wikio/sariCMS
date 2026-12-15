import {
  Package, Wrench, Briefcase, Newspaper, Calendar, MessageCircle, Handshake,
  Layers, Image as ImageIcon, FileText, Images, Mail, FolderOpen, Scale, Menu, User,
} from 'lucide-react';
import { LEGAL_DOC_LABELS, LEGAL_DOC_TYPES, legalDocPath } from '@/lib/legal-docs';

export type FieldKind =
  | 'text' | 'textarea' | 'html' | 'slug' | 'email' | 'phone' | 'url'
  | 'price' | 'number' | 'select' | 'radio' | 'toggle' | 'tags'
  | 'image' | 'gallery' | 'file' | 'faq' | 'list' | 'specs' | 'options' | 'agenda'
  | 'slides' | 'sections' | 'rating' | 'icon' | 'color' | 'process' | 'datetime'
  /** Sélection multiple de produits par autocomplétion (module Solutions). */
  | 'products'
  /** Choix d'un auteur par autocomplétion, avec création à la volée (module Actualités). */
  | 'author';

export type ListLayout = 'catalog' | 'magazine' | 'timeline' | 'mosaic' | 'quotes' | 'people' | 'slides' | 'docs';

export interface FieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
  prefix?: string;
  suffix?: string;
  options?: Array<{ value: string; label: string }>;
  taxonomy?: string;
  slugFrom?: string;
  wide?: boolean;
  group?: string;
  i18n?: boolean;
}

export interface CmsModule {
  key: string;
  resource: string;
  path: string;
  label: string;
  singular: string;
  icon: typeof Package;
  layout: ListLayout;
  titleKey: string;
  imageKey?: string;
  subtitleKey?: string;
  badgeKey?: string;
  searchKeys: string[];
  filterKeys: Array<{ key: string; label: string; options?: string[] }>;
  fields: FieldSpec[];
  defaults: Record<string, unknown>;
  filter?: Record<string, string>;
  orderField?: string;
  /**
   * Bouton de ligne supplémentaire, pour les fiches qui se travaillent ailleurs
   * que dans le formulaire (le constructeur de page, par exemple). `when` limite
   * l'affichage aux lignes concernées ; le lien est construit par le module, qui
   * seul sait ce qu'il ouvre.
   */
  rowAction?: {
    label: string;
    hint?: string;
    when?: { field: string; equals: string };
    href: (row: Record<string, unknown>, locale: string) => string;
  };
  /**
   * Bouton de consultation : la liste ouvre la fiche telle que le site la sert.
   * Un document légal comme une page construite s'écrivent ici mais se lisent
   * ailleurs — vérifier le résultat sans changer d'onglet évite de deviner si la
   * mise en page a suivi.
   */
  publicAction?: {
    label?: string;
    hint?: string;
    href: (row: Record<string, unknown>, locale: string) => string;
  };
}

const STATUS = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'published', label: 'Publié' },
  { value: 'archived', label: 'Archivé' },
];

const LOCALES = [
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'العربية' },
];

const CATEGORIES = ['Diagnostic', 'Cardiologie', 'Imagerie', 'Chirurgie', 'Pédiatrie', 'Urgence', 'Laboratoire', 'Consommables'].map((v) => ({ value: v, label: v }));
const CONTRACTS = ['CDI', 'CDD', 'Stage', 'Alternance', 'Freelance', 'Intérim'].map((v) => ({ value: v, label: v }));
const EVENT_TYPES = ['Salon', 'Formation', 'Conférence', 'Webinar', 'Atelier', 'Lancement', 'Portes Ouvertes'].map((v) => ({ value: v, label: v }));
/**
 * Mises en page d'une page générique. `constructor` est la fiche dessinée dans le
 * constructeur de page de l'admin : son HTML vit dans `content` (avec le style de
 * la page en préambule) et la page se visite sans le menu du site ni son pied.
 */
export const PAGE_SUBTYPES = [
  { value: 'simple', label: 'Simple' },
  { value: 'gallery', label: 'Galerie' },
  { value: 'flyer', label: 'Flyer' },
  { value: 'slide', label: 'Slider d’images' },
  { value: 'scroll', label: 'Défilement par sections' },
  { value: 'full', label: 'Pleine page' },
  { value: 'constructor', label: 'Constructeur de page' },
];

const ICONS = ['package', 'heart-pulse', 'stethoscope', 'wrench', 'users', 'shopping-cart', 'briefcase', 'activity', 'hospital', 'syringe', 'microscope'].map((v) => ({ value: v, label: v }));

export const CMS_MODULES: CmsModule[] = [
  {
    key: 'products', resource: 'products', path: 'products', label: 'Produits', singular: 'produit',
    icon: Package, layout: 'catalog', titleKey: 'name', imageKey: 'image', subtitleKey: 'category', badgeKey: 'status',
    searchKeys: ['name', 'category', 'sku', 'shortDesc'],
    filterKeys: [
      { key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) },
      { key: 'category', label: 'Catégorie' },
      { key: 'locale', label: 'Langue', options: ['fr', 'en', 'ar'] },
      { key: 'inStock', label: 'Stock', options: ['true', 'false'] },
    ],
    orderField: 'sortOrder',
    defaults: { name: 'Nouveau produit', status: 'draft', inStock: true, stockQty: 10, stockFinal: false, locale: 'fr', gallery: [], features: [], specs: {}, options: [] },
    fields: [
      { key: 'name', label: 'Nom commercial', kind: 'text', required: true, placeholder: 'Ex. Échographe Portable Pro X1', hint: 'Nom affiché sur la vitrine.', maxLength: 120, group: 'Identité', i18n: true },
      { key: 'slug', label: 'Slug URL', kind: 'slug', slugFrom: 'name', hint: 'Généré depuis le titre, modifiable.', group: 'Identité' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Identité' },
      { key: 'status', label: 'Publication', kind: 'radio', options: STATUS, group: 'Identité' },
      { key: 'category', label: 'Catégorie', kind: 'select', taxonomy: 'products.category', options: CATEGORIES, hint: 'Gérée dans Taxonomies. Vous pouvez en créer une ici.', group: 'Catalogue' },
      { key: 'sku', label: 'Code produit', kind: 'text', prefix: 'SKU', placeholder: 'Laissé vide → attribué à l’enregistrement',
        hint: 'Attribué par le serveur sur un compteur partagé — deux postes ne publient plus la même référence. Une saisie manuelle est conservée telle quelle.', group: 'Catalogue' },
      { key: 'price', label: 'Prix HT', kind: 'price', wide: true, hint: 'Montant et devise sont deux champs distincts. Ajoutez une devise manquante via « Ajouter ». HT avant TVA/remises.', group: 'Catalogue' },
      { key: 'vatRate', label: 'TVA produit (%)', kind: 'number', placeholder: '19', hint: 'Vide = utilise la taxe globale/catégorie. Ex: 19, 9, 0. Prioritaire sur les taxes globales.', group: 'Commerce' },
      { key: 'vatIncluded', label: 'TVA incluse dans le prix', kind: 'toggle', hint: 'Si oui, la TVA est déjà comprise dans le prix affiché.', group: 'Commerce' },
      { key: 'discountType', label: 'Type de remise', kind: 'select', options: [{value:'percent',label:'% Pourcentage'},{value:'fixed',label:'Montant fixe (DA)'}], hint: 'Remise spécifique à ce produit, cumulable avec remise globale et coupons.', group: 'Commerce' },
      { key: 'discountValue', label: 'Valeur remise', kind: 'number', placeholder: '0', hint: 'Ex: 10 pour 10% ou 5000 DA si fixe. Par unité.', group: 'Commerce' },
      { key: 'shippingType', label: 'Frais livraison produit', kind: 'select', options: [{value:'fixed',label:'Fixe par ligne'},{value:'per_qty',label:'Par quantité'},{value:'free',label:'Gratuit'}], hint: 'Frais spécifiques à ce produit, additionnés au forfait global par zone.', group: 'Commerce' },
      { key: 'shippingFee', label: 'Montant livraison produit (DA)', kind: 'number', placeholder: '0', hint: 'Ex: 300 DA. Si par quantité, multiplié par Qté.', group: 'Commerce' },
      { key: 'weight', label: 'Poids (kg)', kind: 'number', placeholder: '0.5', hint: 'Utile si livraison au poids (mode global).', group: 'Commerce' },
      { key: 'zones', label: 'Zones disponibles', kind: 'tags', placeholder: 'Ex: DZ-16, DZ-31 ou vide = toutes', hint: 'Wilayas où ce produit est vendable. Vide = toutes zones globales actives. Ex: DZ-16,DZ-31.', group: 'Commerce' },
      { key: 'inStock', label: 'En stock', kind: 'toggle', group: 'Catalogue' },
      { key: 'stockQty', label: 'Quantité stock', kind: 'number', placeholder: '10', hint: 'Stock disponible, décrémenté à la commande si stockFinal.', group: 'Catalogue' },
      { key: 'stockFinal', label: 'Stock définitif (décrément auto)', kind: 'toggle', hint: 'Si oui, le stock est décrémenté et le produit passe hors stock à 0.', group: 'Catalogue' },
      { key: 'deliveryTime', label: 'Délai de livraison', kind: 'text', group: 'Catalogue' },
      { key: 'image', label: 'Visuel principal', kind: 'image', group: 'Médias' },
      { key: 'gallery', label: 'Galerie', kind: 'gallery', wide: true, group: 'Médias' },
      { key: 'catalogPdf', label: 'Fiche technique PDF', kind: 'file', hint: 'Upload, GED, consultation et téléchargement.', group: 'Médias' },
      { key: 'shortDesc', label: 'Accroche', kind: 'textarea', wide: true, maxLength: 280, placeholder: 'Résumé court pour les cartes…', hint: 'Max 280 caractères.', group: 'Contenu', i18n: true },
      { key: 'fullDesc', label: 'Description détaillée', kind: 'html', wide: true, hint: 'Éditeur riche — section pleine largeur.', group: 'Contenu', i18n: true },
      { key: 'features', label: 'Points forts', kind: 'list', wide: true, group: 'Technique' },
      { key: 'specs', label: 'Spécifications', kind: 'specs', wide: true, group: 'Technique' },
      { key: 'options', label: 'Options / variantes', kind: 'options', wide: true, group: 'Technique' },
    ],
  },
  {
    key: 'services', resource: 'services', path: 'services', label: 'Services', singular: 'service',
    icon: Wrench, layout: 'mosaic', titleKey: 'title', imageKey: 'image', subtitleKey: 'icon', badgeKey: 'status',
    searchKeys: ['title', 'shortDesc'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }],
    orderField: 'sortOrder',
    defaults: { title: 'Nouveau service', status: 'draft', locale: 'fr', features: [], faq: [] },
    fields: [
      { key: 'title', label: 'Intitulé', kind: 'text', required: true, group: 'Identité', i18n: true },
      { key: 'slug', label: 'Slug', kind: 'slug', slugFrom: 'title', group: 'Identité' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Identité' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Identité' },
      { key: 'icon', label: 'Icône Lucide', kind: 'icon', options: ICONS, hint: 'Recherchez le nom Lucide, l’icône s’affiche à côté.', group: 'Identité' , i18n: true },
      { key: 'color', label: 'Couleur', kind: 'color', group: 'Identité' , i18n: true },
      { key: 'image', label: 'Visuel', kind: 'image', group: 'Média', i18n: true },
      { key: 'shortDesc', label: 'Accroche', kind: 'textarea', wide: true, group: 'Contenu', i18n: true },
      { key: 'fullDesc', label: 'Présentation', kind: 'html', wide: true, group: 'Contenu', i18n: true },
      { key: 'features', label: 'Engagements', kind: 'list', wide: true, group: 'Détails', i18n: true },
      { key: 'faq', label: 'FAQ', kind: 'faq', wide: true, group: 'Détails', i18n: true },
    ],
  },
  {
    key: 'careers', resource: 'careers', path: 'careers', label: 'Offres d’emploi', singular: 'offre',
    icon: Briefcase, layout: 'docs', titleKey: 'title', imageKey: 'image', subtitleKey: 'location', badgeKey: 'type',
    searchKeys: ['title', 'location', 'type'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }, { key: 'type', label: 'Contrat' }],
    defaults: { title: 'Nouvelle offre', status: 'draft', locale: 'fr', type: 'CDI', objectifs: [], prerequis: [], workflow: [], benefits: [] },
    fields: [
      { key: 'title', label: 'Intitulé du poste', kind: 'text', required: true, placeholder: 'Ex. Ingénieur biomédical', maxLength: 140, group: 'Poste', i18n: true },
      { key: 'slug', label: 'Slug', kind: 'slug', slugFrom: 'title', group: 'Poste' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Poste' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Poste' },
      { key: 'type', label: 'Contrat', kind: 'select', taxonomy: 'careers.type', options: CONTRACTS, hint: 'Ajoutez un type à côté du sélecteur.', group: 'Poste' },
      { key: 'applyAuth', label: 'Connexion pour postuler', kind: 'select', options: [
        { value: 'inherit', label: 'Selon la configuration globale' },
        { value: 'optional', label: 'Postuler sans connexion' },
        { value: 'required', label: 'Connexion obligatoire' },
      ], hint: 'Définit si le candidat doit être connecté pour postuler à cette offre.', group: 'Poste' },
      { key: 'location', label: 'Lieu', kind: 'text', placeholder: 'Alger, hybride…', group: 'Poste' },
      { key: 'salary', label: 'Rémunération', kind: 'price', placeholder: '80000', group: 'Poste' },
      { key: 'typeTravail', label: 'Rythme', kind: 'text', placeholder: 'Temps plein', group: 'Poste' },
      { key: 'contact', label: 'Contact RH', kind: 'email', placeholder: 'rh@sarisysteme.com', group: 'Poste' },
      { key: 'image', label: 'Visuel', kind: 'image', group: 'Média' },
      { key: 'shortDesc', label: 'Accroche', kind: 'textarea', wide: true, group: 'Mission', i18n: true },
      { key: 'mission', label: 'Mission', kind: 'textarea', wide: true, group: 'Mission', i18n: true },
      { key: 'fullDesc', label: 'Description', kind: 'html', wide: true, group: 'Mission', i18n: true },
      { key: 'objectifs', label: 'Objectifs', kind: 'list', wide: true, group: 'Profil' },
      { key: 'prerequis', label: 'Prérequis', kind: 'list', wide: true, group: 'Profil' },
      { key: 'experience', label: 'Expérience', kind: 'text', group: 'Profil' },
      { key: 'workflow', label: 'Processus de recrutement', kind: 'process', wide: true, group: 'Profil' },
      { key: 'benefits', label: 'Avantages', kind: 'list', wide: true, group: 'Profil' },
    ],
  },
  {
    key: 'news', resource: 'news', path: 'news', label: 'Actualités', singular: 'article',
    icon: Newspaper, layout: 'magazine', titleKey: 'title', imageKey: 'image', subtitleKey: 'category', badgeKey: 'status',
    searchKeys: ['title', 'authorName', 'sujet', 'category'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }, { key: 'category', label: 'Rubrique' }],
    defaults: { title: 'Nouvel article', status: 'draft', locale: 'fr', tags: [] },
    fields: [
      { key: 'title', label: 'Titre', kind: 'text', required: true, placeholder: 'Ex. Nouvelle sonde cardiaque', maxLength: 160, group: 'Article', i18n: true },
      { key: 'slug', label: 'Slug', kind: 'slug', slugFrom: 'title', group: 'Article' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Article' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Article' },
      { key: 'category', label: 'Rubrique', kind: 'select', taxonomy: 'news.category', options: ['Innovation', 'Produits', 'Santé', 'Formation', 'Corporate'].map((v) => ({ value: v, label: v })), hint: 'Gérée dans Taxonomies.', group: 'Article' },
      { key: 'classification', label: 'Classification', kind: 'text', group: 'Article' },
      { key: 'sujet', label: 'Sujet', kind: 'text', group: 'Article' },
      { key: 'authorId', label: 'Auteur', kind: 'author', group: 'Article', hint: 'Choisissez une fiche auteur ; sa qualification et sa description sont reprises sur la vitrine. Sans auteur, l\'article utilise l\'auteur par défaut.' },
      { key: 'publicationDate', label: 'Date de publication', kind: 'datetime', required: true, hint: 'Date et heure de publication de l\'article.', group: 'Article' },
      { key: 'readTime', label: 'Temps de lecture', kind: 'text', suffix: 'min', group: 'Article' },
      { key: 'image', label: 'Une', kind: 'image', group: 'Média' },
      { key: 'tags', label: 'Tags', kind: 'tags', wide: true, group: 'Média' },
      { key: 'shortDesc', label: 'Chapô', kind: 'textarea', wide: true, maxLength: 280, placeholder: 'Accroche de l’article…', group: 'Texte', i18n: true },
      { key: 'fullContent', label: 'Corps de l’article', kind: 'html', wide: true, hint: 'Éditeur riche — pleine largeur.', group: 'Texte', i18n: true },
    ],
  },
  {
    key: 'events', resource: 'events', path: 'events', label: 'Événements', singular: 'événement',
    // `subtitleKey` pointait `date`, un champ hérité que l'éditeur ne remplit
    // plus (il enregistre `startDate`) : la colonne affichait donc la valeur
    // brute de la base au lieu de la date mise en forme.
    icon: Calendar, layout: 'timeline', titleKey: 'title', imageKey: 'image', subtitleKey: 'startDate', badgeKey: 'type',
    searchKeys: ['title', 'location', 'type', 'category'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }, { key: 'type', label: 'Type' }, { key: 'category', label: 'Catégorie' }],
    defaults: { title: 'Nouvel événement', status: 'draft', locale: 'fr', agenda: [], isSariEvent: true },
    fields: [
      { key: 'title', label: 'Titre', kind: 'text', required: true, placeholder: 'Ex. Salon médical Alger', maxLength: 140, group: 'Événement', i18n: true },
      { key: 'slug', label: 'Slug', kind: 'slug', slugFrom: 'title', group: 'Événement' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Événement' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Événement' },
      { key: 'type', label: 'Type', kind: 'select', taxonomy: 'events.type', options: EVENT_TYPES, hint: 'Ajoutez un type si besoin.', group: 'Événement' },
      { key: 'category', label: 'Catégorie', kind: 'select', taxonomy: 'events.category', hint: 'Catégorie de l\'événement (ex: Médical, Technologie, Formation). Gérée dans Taxonomies.', group: 'Événement' },
      { key: 'isSariEvent', label: 'Organisé par SARI Système', kind: 'toggle', hint: 'Si désactivé et sans lien d’inscription, aucun formulaire interne ne sera proposé.', group: 'Inscription' },
      { key: 'registrationUrl', label: 'Lien d’inscription', kind: 'url', wide: true, placeholder: 'https://…', hint: 'Si renseigné, le bouton « Participer » redirige vers cette adresse. Sans lien, un formulaire interne est proposé uniquement pour les événements SARI.', group: 'Inscription' },
      { key: 'targetAudience', label: 'Public cible', kind: 'text', placeholder: 'Ex: Professionnels de santé, Étudiants, Grand public...', hint: 'Décrivez le public visé par cet événement.', group: 'Événement', i18n: true },
      { key: 'startDate', label: 'Date de début', kind: 'datetime', required: true, hint: 'Date et heure de début de l\'événement.', group: 'Dates' },
      { key: 'endDate', label: 'Date de fin', kind: 'datetime', hint: 'Date et heure de fin (optionnel). Laissez vide si événement sur une seule journée.', group: 'Dates' },
      { key: 'location', label: 'Lieu', kind: 'text', placeholder: 'Hôtel El Aurassi, Alger', group: 'Événement' },
      { key: 'image', label: 'Visuel', kind: 'image', group: 'Média' },
      { key: 'shortDesc', label: 'Accroche', kind: 'textarea', wide: true, group: 'Contenu', i18n: true },
      { key: 'fullContent', label: 'Présentation', kind: 'html', wide: true, group: 'Contenu', i18n: true },
      { key: 'agenda', label: 'Programme', kind: 'agenda', wide: true, group: 'Programme' },
    ],
  },
  {
    key: 'authors', resource: 'authors', path: 'authors', label: 'Auteurs', singular: 'auteur',
    icon: User, layout: 'people', titleKey: 'name', imageKey: 'photo', subtitleKey: 'role',
    searchKeys: ['name', 'email', 'role'],
    filterKeys: [],
    defaults: { name: 'Nouvel auteur', bio: '', role: '', isFallback: false, status: 'published', locale: 'fr' },
    fields: [
      { key: 'name', label: 'Nom complet', kind: 'text', required: true, placeholder: 'Ex: Dr. Martin Dupont', maxLength: 120, group: 'Identité' },
      { key: 'role', label: 'Qualification', kind: 'text', placeholder: 'Ex: Directrice médicale, Expert en cardiologie', hint: 'Affichée sous le nom de l\'auteur sur la page de l\'article.', group: 'Identité', i18n: true },
      { key: 'email', label: 'Email', kind: 'email', placeholder: 'auteur@exemple.com', group: 'Identité' },
      { key: 'photo', label: 'Photo', kind: 'image', group: 'Média' },
      { key: 'bio', label: 'Description', kind: 'textarea', wide: true, placeholder: 'Présentez l\'auteur en quelques lignes...', hint: 'Reprise dans le bloc « À propos de l\'auteur » de la vitrine.', group: 'Contenu', i18n: true },
      { key: 'isFallback', label: 'Auteur par défaut', kind: 'toggle', hint: 'Utilisé pour les articles sans auteur. Un seul auteur par défaut : activer celui-ci désactive le précédent.', group: 'Publication' },
    ],
  },
  {
    key: 'testimonials', resource: 'testimonials', path: 'testimonials', label: 'Témoignages', singular: 'témoignage',
    icon: MessageCircle, layout: 'quotes', titleKey: 'name', imageKey: 'image', subtitleKey: 'clinic', badgeKey: 'rating',
    searchKeys: ['name', 'clinic', 'text'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }],
    orderField: 'sortOrder',
    defaults: { name: 'Nouveau témoignage', text: '', rating: 5, status: 'published', locale: 'fr' },
    fields: [
      { key: 'name', label: 'Nom', kind: 'text', required: true, placeholder: 'Dr. …', group: 'Auteur' },
      { key: 'role', label: 'Fonction', kind: 'text', group: 'Auteur' },
      { key: 'clinic', label: 'Établissement', kind: 'text', group: 'Auteur' },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Auteur' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Auteur' },
      { key: 'rating', label: 'Note', kind: 'rating', group: 'Auteur' },
      { key: 'image', label: 'Portrait', kind: 'image', group: 'Média' },
      { key: 'text', label: 'Citation', kind: 'textarea', wide: true, group: 'Citation' },
    ],
  },
  {
    key: 'partners', resource: 'partners', path: 'partners', label: 'Partenaires', singular: 'partenaire',
    icon: Handshake, layout: 'mosaic', titleKey: 'name', imageKey: 'logo', subtitleKey: 'category', badgeKey: 'status',
    searchKeys: ['name', 'category'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }],
    orderField: 'sortOrder',
    defaults: { name: 'Nouveau partenaire', status: 'published', locale: 'fr' },
    fields: [
      { key: 'name', label: 'Nom', kind: 'text', group: 'Fiche' },
      { key: 'slug', label: 'Slug', kind: 'slug', slugFrom: 'name', group: 'Fiche' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Fiche' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Fiche' },
      { key: 'category', label: 'Catégorie', kind: 'select', taxonomy: 'partners.category', options: CATEGORIES, group: 'Fiche' },
      { key: 'website', label: 'Site web', kind: 'url', prefix: 'https', group: 'Fiche' },
      { key: 'logo', label: 'Logo', kind: 'image', group: 'Média' },
    ],
  },
  {
    key: 'solutions', resource: 'solutions', path: 'solutions', label: 'Solutions', singular: 'solution',
    icon: Layers, layout: 'catalog', titleKey: 'title', imageKey: 'image', subtitleKey: 'slug', badgeKey: 'status',
    searchKeys: ['title', 'slug'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }],
    orderField: 'sortOrder',
    defaults: { title: 'Nouvelle solution', status: 'draft', locale: 'fr', features: [], faq: [], productIds: [] },
    fields: [
      { key: 'title', label: 'Titre', kind: 'text', required: true, placeholder: 'Ex. Bloc opératoire connecté', maxLength: 140, group: 'Identité' },
      { key: 'slug', label: 'Slug', kind: 'slug', slugFrom: 'title', group: 'Identité' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Identité' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Identité' },
      { key: 'icon', label: 'Icône', kind: 'icon', options: ICONS, group: 'Identité' , i18n: true },
      { key: 'color', label: 'Couleur', kind: 'color', group: 'Identité' , i18n: true },
      { key: 'image', label: 'Visuel', kind: 'image', group: 'Média' },
      { key: 'shortDesc', label: 'Accroche', kind: 'textarea', wide: true, group: 'Contenu' },
      { key: 'fullDesc', label: 'Présentation', kind: 'html', wide: true, group: 'Contenu' },
      { key: 'features', label: 'Atouts', kind: 'list', wide: true, group: 'Détails' },
      { key: 'productIds', label: 'Produits associés', kind: 'products', wide: true, group: 'Détails' },
      { key: 'faq', label: 'FAQ', kind: 'faq', wide: true, group: 'Détails' },
    ],
  },
  {
    key: 'hero', resource: 'hero', path: 'hero', label: 'Hero / Bannière', singular: 'slide',
    icon: ImageIcon, layout: 'slides', titleKey: 'title', imageKey: 'image', subtitleKey: 'cta', badgeKey: 'status',
    searchKeys: ['title', 'cta'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }],
    orderField: 'sortOrder',
    defaults: { title: 'Nouveau slide', status: 'draft', locale: 'fr' },
    fields: [
      { key: 'title', label: 'Titre', kind: 'text', required: true, placeholder: 'Titre du slide', maxLength: 80, group: 'Slide' },
      { key: 'eyebrow', label: 'Sur-titre (au-dessus du titre)', kind: 'text', placeholder: 'Excellence Médicale', maxLength: 120, group: 'Slide' },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Slide' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Slide' },
      { key: 'subtitle', label: 'Sous-titre', kind: 'text', group: 'Slide' },
      { key: 'cta', label: 'Libellé CTA', kind: 'text', group: 'Slide' },
      { key: 'ctaLink', label: 'Lien CTA', kind: 'text', prefix: '/', group: 'Slide' },
      { key: 'image', label: 'Visuel plein écran', kind: 'image', group: 'Média' },
      { key: 'description', label: 'Texte', kind: 'textarea', wide: true, group: 'Contenu' },
    ],
  },
  {
    key: 'pages', resource: 'pages', path: 'pages', label: 'Pages CMS', singular: 'page',
    icon: FileText, layout: 'docs', titleKey: 'title', subtitleKey: 'kind', badgeKey: 'status',
    searchKeys: ['title', 'slug', 'kind'],
    filterKeys: [
      { key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) },
      { key: 'kind', label: 'Type' },
      { key: 'subtype', label: 'Mise en page', options: PAGE_SUBTYPES.map((v) => v.value) },
    ],
    // Une page « Constructeur » ne s'écrit pas dans le formulaire : elle se
    // construit. Le bouton mène à l'éditeur visuel, qui retrouve la fiche.
    rowAction: {
      label: 'Construire',
      hint: 'Ouvrir le constructeur de page (rendu sans menu ni pied de page)',
      when: { field: 'subtype', equals: 'constructor' },
      href: (row, locale) => `/${locale}/admin/builder?page=${encodeURIComponent(String(row.id ?? row.slug ?? ''))}`,
    },
    defaults: { title: 'Nouvelle page', slug: 'nouvelle-page', kind: 'generic', subtype: 'simple', status: 'draft', locale: 'fr', slides: [], sections: [] },
    fields: [
      { key: 'title', label: 'Titre', kind: 'text', group: 'Page' },
      { key: 'slug', label: 'Slug', kind: 'slug', slugFrom: 'title', group: 'Page' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Page' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Page' },
      { key: 'kind', label: 'Famille', kind: 'select', options: [{ value: 'generic', label: 'Générique' }, { value: 'legal', label: 'Légal' }, { value: 'about', label: 'À propos' }], group: 'Page' },
      {
        key: 'subtype',
        label: 'Mise en page',
        kind: 'select',
        options: PAGE_SUBTYPES,
        group: 'Page',
        hint:
          '« Constructeur de page » : la page se dessine dans l’éditeur visuel et se visite sans le menu du site, à l’adresse /{langue}/p/{slug}.',
      },
      { key: 'subtitle', label: 'Sous-titre', kind: 'text', group: 'Page' },
      { key: 'category', label: 'Catégorie', kind: 'text', group: 'Page' },
      { key: 'media', label: 'Médias', kind: 'gallery', wide: true, group: 'Média' },
      {
        key: 'content',
        label: 'Contenu HTML',
        kind: 'html',
        wide: true,
        group: 'Contenu',
        hint:
          'Pour une page « Constructeur », ce champ porte la construction elle-même : le style de la page en préambule <style>, puis le HTML. Le constructeur de page lit et réécrit ce couple — le modifier ici se voit dans la page.',
      },
      { key: 'slides', label: 'Slides', kind: 'slides', wide: true, group: 'Blocs' },
      { key: 'sections', label: 'Sections scroll', kind: 'sections', wide: true, group: 'Blocs' },
    ],
  },
  {
    key: 'legal', resource: 'pages', path: 'legal', label: 'Pages légales', singular: 'page légale',
    icon: Scale, layout: 'docs', titleKey: 'title', subtitleKey: 'slug', badgeKey: 'status',
    searchKeys: ['title', 'slug'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }],
    filter: { kind: 'legal' },
    defaults: {
      title: 'Page légale', slug: 'mentions', kind: 'legal', subtype: 'simple',
      category: 'mentions', status: 'draft', locale: 'fr',
    },
    publicAction: {
      label: 'Consulter',
      hint: 'Ouvrir le document tel que le site le publie',
      href: (row, locale) => legalDocPath(locale, row),
    },
    fields: [
      { key: 'title', label: 'Titre', kind: 'text', group: 'Légal' },
      {
        key: 'category',
        label: 'Type de document',
        kind: 'select',
        options: LEGAL_DOC_TYPES.map((value) => ({ value, label: LEGAL_DOC_LABELS[value] })),
        group: 'Légal',
        hint:
          'Ce champ décide de la page publique où se lit le document : /legal/mentions, ' +
          '/legal/privacy, /legal/conditions ou /legal/about. Le slug, lui, reste libre.',
      },
      { key: 'slug', label: 'Slug', kind: 'slug', slugFrom: 'title', group: 'Légal' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Légal' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Légal' },
      { key: 'content', label: 'Texte juridique', kind: 'html', wide: true, group: 'Contenu' },
    ],
  },
  {
    key: 'galleries', resource: 'pages', path: 'galleries', label: 'Galeries', singular: 'galerie',
    // `subtype` vaut « gallery » sur toutes les lignes (c'est le filtre du
    // module) : la colonne répétait la même valeur. Le slug, lui, est déclaré
    // dans `fields` et distingue les galeries entre elles.
    icon: Images, layout: 'mosaic', titleKey: 'title', subtitleKey: 'slug', badgeKey: 'status',
    searchKeys: ['title'],
    filterKeys: [{ key: 'status', label: 'Statut', options: STATUS.map((s) => s.value) }],
    filter: { subtype: 'gallery' },
    defaults: { title: 'Nouvelle galerie', slug: 'galerie', kind: 'generic', subtype: 'gallery', status: 'draft', locale: 'fr', media: [] },
    fields: [
      { key: 'title', label: 'Titre', kind: 'text', group: 'Galerie' },
      { key: 'slug', label: 'Slug', kind: 'slug', slugFrom: 'title', group: 'Galerie' , i18n: true },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Galerie' },
      { key: 'status', label: 'Statut', kind: 'radio', options: STATUS, group: 'Galerie' },
      { key: 'media', label: 'Images', kind: 'gallery', wide: true, group: 'Médias' },
      { key: 'content', label: 'Légende / texte', kind: 'html', wide: true, group: 'Contenu' },
    ],
  },
  {
    key: 'menus', resource: 'menus', path: 'menus', label: 'Menus', singular: 'menu',
    icon: Menu, layout: 'docs', titleKey: 'name', subtitleKey: 'location', badgeKey: 'status',
    searchKeys: ['name', 'location'],
    filterKeys: [{ key: 'status', label: 'Statut', options: ['draft', 'published'] }],
    defaults: { name: 'Menu', location: 'main', items: [], status: 'published', locale: 'fr' },
    fields: [
      { key: 'name', label: 'Nom', kind: 'text', group: 'Menu' },
      { key: 'location', label: 'Emplacement', kind: 'select', options: [
        { value: 'main', label: 'Principal' },
        { value: 'footer-nav', label: 'Pied navigation' },
        { value: 'footer-legal', label: 'Pied légal' },
        { value: 'social', label: 'Réseaux' },
      ], group: 'Menu' },
      { key: 'locale', label: 'Langue', kind: 'radio', options: LOCALES, group: 'Menu' },
      { key: 'status', label: 'Statut', kind: 'radio', options: [{ value: 'draft', label: 'Brouillon' }, { value: 'published', label: 'Publié' }], group: 'Menu' },
    ],
  },
];

export function getModule(key: string) {
  return CMS_MODULES.find((m) => m.key === key);
}
