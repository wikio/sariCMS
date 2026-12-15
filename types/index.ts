// types/index.ts
import type { NewsGroupBy } from '@/lib/news-groups';

export interface Config {
  meta: {
    companyName: string;
    tagline: string;
    description: string;
    logo: string;
    /** Logos dédiés du bandeau et du pied de page; `logo` reste le repli commun. */
    headerLogo?: string;
    footerLogo?: string;
    footerLogoWidth?: number;
    footerLogoHeight?: number;
    footerLogoEffect?: string;
    phone: string;
    email: string;
    address: string;
    hours: string;
    social: {
      facebook: string;
      linkedin: string;
      twitter: string;
      youtube: string;
    };
  };
  stats: {
    clients: string;
    experience: string;
    support: string;
    satisfaction: string;
  };
}

/**
 * Règle de sous-menu généré depuis le contenu.
 * Voir `lib/menu-auto.ts` : la liste est résolue à l'affichage, pas figée.
 */
export interface MenuAutoRule {
  source: 'solutions' | 'services' | 'products' | 'news' | 'events';
  /** `groups` : les catégories du module au lieu de ses fiches. */
  mode: 'all' | 'pick' | 'groups';
  /** Dans Actualités : par catégorie (défaut), tag ou type d’article. */
  groupBy?: NewsGroupBy;
  /** Ids de fiches en mode `pick`, libellés de groupes en mode `groups`. */
  ids?: Array<string | number>;
  limit?: number;
  /** Description courte sous le titre. Absent = affichée. */
  showDesc?: boolean;
  /** Icône de la fiche devant le titre. Absent = masquée. */
  showIcon?: boolean;
  /** Vignette de l'image de la fiche. Absent = masquée. */
  showImage?: boolean;
}

export interface MenuLink {
  id?: string;
  label: string;
  href: string;
  desc?: string;
  icon?: string;
  /** Vignette affichée devant le libellé du sous-lien. */
  image?: string;
  submenu?: MenuLink[];
  /** Présente si le sous-menu est généré ; `submenu` est alors calculé. */
  auto?: MenuAutoRule | null;
}

export interface Menu {
  mainMenu: Array<MenuLink & { id: string }>;
  footerMenu: {
    navigation: MenuLink[];
    legal: Array<{ label: string; href: string }>;
  };
  socialLinks: Record<string, string>;
}

export interface Product {
  id: number | string;
  slug?: string;
  /** Langue de la fiche (utile quand chaque langue a sa propre ligne en base). */
  locale?: string;
  /** Identifiant partagé par les versions FR/EN/AR d'un même produit. */
  legacyId?: string;
  /** ID de la fiche par défaut, utilisé comme ID d'URL dans toutes les langues. */
  parentId?: number | string | null;
  name: string;
  category: string;
  price: string;
  shortDesc: string;
  fullDesc?: string;
  image: string;
  gallery?: string[];
  inStock: boolean;
  deliveryTime?: string;
  features?: string[];
  specs?: Record<string, string>;
  options?: Array<{
    name: string;
    choices: string[];
    /** Prix spécifique par choix (ex: taille M = 1500 DA, L = 1700 DA). Si absent, utilise prix de base. */
    prices?: Record<string, number>;
    /** SKU suffixe par choix */
    skus?: Record<string, string>;
  }>;
  /** Prix variantes rapides (alternative plate : clé "Taille:M" -> prix) */
  variantPrices?: Record<string, number>;
  catalogPdf?: string;
  // --- Commerce enrichi (frais, remises, TVA, zones) ---
  /** Code produit / SKU */
  sku?: string;
  /** Frais de livraison spécifiques au produit (DA) */
  shippingFee?: number;
  /** Mode de frais : fixe par ligne, par quantité, ou gratuit */
  shippingType?: 'fixed' | 'per_qty' | 'free';
  /** Remise produit */
  discountValue?: number;
  discountType?: 'fixed' | 'percent';
  /** TVA prédéfinie (%) pour ce produit ; undefined = utilise la taxe globale/catégorie */
  vatRate?: number;
  vatIncluded?: boolean;
  /** Zones où ce produit est vendable/livrable ; vide = toutes zones globales */
  zones?: string[];
  /** Poids (kg) utile pour frais au poids */
  weight?: number;
  /** Gestion stock */
  stockQty?: number;
  stockFinal?: boolean;
  sortOrder?: number;
  status?: string;
}

// Configuration globale boutique
export interface ShippingZoneFee {
  zone: string; // ex: DZ-16, DZ-31, ALL
  label: string;
  fee: number;
  perQty?: number; // supplément par quantité au-delà de 1
  freeFrom?: number; // franco à partir de X DA
}

export interface GlobalShippingConfig {
  mode: 'fixed' | 'per_qty' | 'by_zone' | 'weight';
  defaultFee: number;
  perQtyFee: number;
  perKgFee?: number;
  freeThreshold?: number; // franco global
  zoneFees: ShippingZoneFee[];
}

export interface GlobalDiscountConfig {
  active: boolean;
  type: 'fixed' | 'percent';
  value: number;
  minOrder?: number;
  maxDiscount?: number;
}

export interface SaleZone {
  code: string; // ex: DZ-16
  label: string;
  wilaya?: string;
  active: boolean;
  deliveryDays?: string;
  codAllowed?: boolean;
}

export interface ShopConfig {
  currency: string;
  shipping: GlobalShippingConfig;
  globalDiscount: GlobalDiscountConfig;
  saleConditions: string; // CGV rappel
  deliveryNotes: string;
  saleZones: SaleZone[]; // zones globales disponibles
  deliveryZones: SaleZone[];
  /** TVA globale par défaut (id TaxRule) — ajoutée automatiquement à chaque commande */
  globalTaxId?: string | null;
  importApi?: {
    enabled: boolean;
    url: string;
    authHeader: 'none' | 'X-API-Key' | 'Authorization';
    apiKey: string;
    csvUrl?: string;
    mapping?: Record<string, string>;
    batchValidation: boolean;
  };
}

export interface Event {
  id: number | string;
  locale?: string; // Langue du contenu (fr, en, ar)
  legacyId?: string; // ID unique pour toutes les versions linguistiques
  parentId?: number | string | null;
  slug?: string;
  title: string;
  type: string;
  category?: string;
  date: string;
  startDate?: string;
  endDate?: string;
  targetAudience?: string;
  location: string;
  shortDesc: string;
  fullContent?: string;
  image: string;
  agenda?: string[];
  isSariEvent?: boolean;
  registrationUrl?: string;
}

export interface Author {
  id: number | string;
  name: string;
  email?: string;
  bio?: string;
  photo?: string;
  role?: string;
  articlesCount?: number;
}

export interface News {
  id: number | string;
  locale?: string; // Langue du contenu (fr, en, ar)
  legacyId?: string; // ID unique pour toutes les versions linguistiques
  parentId?: number | string | null;
  slug?: string;
  title: string;
  category: string;
  date: string;
  publicationDate?: string;
  /** Nom affiché de l'auteur (fiche liée, ou nom libre pour les articles repris). */
  author?: string;
  /** Fiche auteur liée : sert à afficher la qualification et la présentation. */
  authorId?: number | string;
  shortDesc: string;
  fullContent?: string;
  image: string;
  readTime?: string;
  tags?: string[];
  sujet?: string;
  classification?: string;
}

/**
 * Fiche auteur d'une actualité. `role` est la qualification affichée sous le
 * nom sur la page article, `bio` la présentation courte qui la suit.
 */
export interface Author {
  id: number | string;
  locale?: string;
  legacyId?: string;
  parentId?: number | string | null;
  slug?: string;
  name: string;
  role?: string;
  bio?: string;
  photo?: string;
  email?: string;
  /** Auteur retenu lorsqu'un article n'en désigne aucun. */
  isFallback?: boolean;
  sortOrder?: number;
}

export interface Career {
  id: number | string;
  locale?: string;
  legacyId?: string;
  parentId?: number | string | null;
  slug?: string;
  status?: string;
  deletedAt?: string | null;
  title: string;
  type: string;
  location: string;
  salary: string;
  shortDesc: string;
  fullDesc?: string;
  image?: string;
  typeTravail?: string;
  mission?: string;
  objectifs?: string[];
  prerequis?: string[];
  experience?: string;
  workflow?: string[];
  benefits?: string[];
  contact?: string;
  applyAuth?: 'required' | 'optional' | 'inherit';
}

export interface Service {
  id: number | string;
  /** Langue de la fiche (fr, en, ar) */
  locale?: string;
  /** Identifiant partagé par toutes les versions linguistiques d'un même service */
  legacyId?: string;
  parentId?: number | string | null;
  slug?: string;
  title: string;
  icon: string;
  color?: string;
  image?: string;
  shortDesc: string;
  fullDesc?: string;
  features?: string[];
  faq?: Array<{ q: string; a: string }>;
}

export interface Testimonial {
  id: number | string;
  name: string;
  role: string;
  clinic: string;
  text: string;
  image: string;
  rating: number;
}

export interface Partner {
  id: number | string;
  name: string;
  logo: string;
  category?: string;
}

export interface LegalDoc {
  title: string;
  content: string;
  lastUpdate?: string;
}

export interface Legal {
  mentions: LegalDoc;
  privacy: LegalDoc;
  conditions: LegalDoc;
  about: LegalDoc;
  [key: string]: LegalDoc;
}

export interface GenericContent {
  id: number | string;
  /** Identifiant de reprise des données du site (`pag-1`), quand il existe. */
  legacyId?: string;
  /** Slug de la page — c'est par lui qu'une page construite est demandée. */
  slug?: string;
  /** Brouillon ou publié : la page construite n'est servie que publiée. */
  status?: string;
  title: string;
  subtitle?: string;
  category?: string;
  /**
   * `constructor` : la page est construite dans le constructeur de l'admin et
   * rendue sans bandeau de navigation ni pied de page, à partir de `content`.
   */
  type?: 'full' | 'simple' | 'about' | 'gallery' | 'flyer' | 'slide' | 'scroll' | 'constructor';
  content?: string;
  media?: string | string[];
  slides?: Array<{
    title: string;
    subtitle?: string;
    description?: string;
    media?: string;
    mediaType?: 'image' | 'video' | 'youtube';
    cta?: string;
    ctaLink?: string;
  }>;
  sections?: Array<{
    title: string;
    subtitle?: string;
    description?: string;
    media?: string;
    mediaType?: 'image' | 'video' | 'youtube';
    cta?: string;
    ctaLink?: string;
  }>;
}

/**
 * Une page « Constructeur » telle que la vitrine la consomme : le HTML et le CSS
 * sortie du constructeur de page, séparés, et de quoi titrer la page.
 */
export interface ConstructorPage {
  id: number | string;
  slug: string;
  locale: string;
  title: string;
  subtitle?: string;
  category?: string;
  status?: string;
  html: string;
  css: string;
  /** Visuel de partage (celui de la fiche, s'il y en a un). */
  media?: string;
  updatedAt?: string;
}

export interface VerificationCode {
  code: string;
  key: string;
  type: string;
  status: 'valid' | 'invalid' | 'revoked' | 'expired';
  issuer?: string;
  invalidReason?: string;
  revocationReason?: string;
}

export interface HeroSlide {
  id: number | string;
  title: string;
  eyebrow?: string;
  subtitle: string;
  description: string;
  image: string;
  cta: string;
  ctaLink: string;
}

export interface SolutionCategory {
  id: number | string;
  /** Langue de la fiche (fr, en, ar) */
  locale?: string;
  /** Identifiant partagé par toutes les versions linguistiques d'une même solution */
  legacyId?: string;
  parentId?: number | string | null;
  slug?: string;
  title: string;
  shortDesc: string;
  fullDesc?: string;
  icon: string;
  image: string;
  color: string;
  productIds: Array<number | string>;
  features?: string[];
  faq?: Array<{ q: string; a: string }>;
  sortOrder?: number;
}

export interface Navigation {
  id: string;
  label: string;
  href: string;
  icon?: string;
}