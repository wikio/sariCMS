export const REPOSITORY_FACTORY = Symbol('REPOSITORY_FACTORY');

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
export const ROLE_REPOSITORY = Symbol('ROLE_REPOSITORY');
export const PERMISSION_REPOSITORY = Symbol('PERMISSION_REPOSITORY');
export const REFRESH_TOKEN_REPOSITORY = Symbol('REFRESH_TOKEN_REPOSITORY');
export const PASSWORD_RESET_TOKEN_REPOSITORY = Symbol('PASSWORD_RESET_TOKEN_REPOSITORY');
export const EMAIL_VERIFICATION_TOKEN_REPOSITORY = Symbol('EMAIL_VERIFICATION_TOKEN_REPOSITORY');
export const PAGE_REPOSITORY = Symbol('PAGE_REPOSITORY');
export const FAQ_REPOSITORY = Symbol('FAQ_REPOSITORY');
export const TESTIMONIAL_REPOSITORY = Symbol('TESTIMONIAL_REPOSITORY');
export const MENU_REPOSITORY = Symbol('MENU_REPOSITORY');
export const CONTACT_INFO_REPOSITORY = Symbol('CONTACT_INFO_REPOSITORY');
export const CONTACT_PENALTY_REPOSITORY = Symbol('CONTACT_PENALTY_REPOSITORY');
export const CONTACT_MESSAGE_REPOSITORY = Symbol('CONTACT_MESSAGE_REPOSITORY');
export const TRANSLATION_REPOSITORY = Symbol('TRANSLATION_REPOSITORY');
export const AUDIT_LOG_REPOSITORY = Symbol('AUDIT_LOG_REPOSITORY');
export const SETTING_REPOSITORY = Symbol('SETTING_REPOSITORY');
export const NEWS_REPOSITORY = Symbol('NEWS_REPOSITORY');
export const EVENT_REPOSITORY = Symbol('EVENT_REPOSITORY');
export const PRODUCT_REPOSITORY = Symbol('PRODUCT_REPOSITORY');
export const SERVICE_REPOSITORY = Symbol('SERVICE_REPOSITORY');
export const PARTNER_REPOSITORY = Symbol('PARTNER_REPOSITORY');
export const CAREER_REPOSITORY = Symbol('CAREER_REPOSITORY');
export const SOLUTION_REPOSITORY = Symbol('SOLUTION_REPOSITORY');
export const HERO_REPOSITORY = Symbol('HERO_REPOSITORY');
export const ORDER_REPOSITORY = Symbol('ORDER_REPOSITORY');
export const QUOTE_REPOSITORY = Symbol('QUOTE_REPOSITORY');
export const APPLICATION_REPOSITORY = Symbol('APPLICATION_REPOSITORY');
export const AUTHOR_REPOSITORY = Symbol('AUTHOR_REPOSITORY');
export const HOME_REPOSITORY = Symbol('HOME_REPOSITORY');
export const NEWSLETTER_REPOSITORY = Symbol('NEWSLETTER_REPOSITORY');
export const COUPON_REPOSITORY = Symbol('COUPON_REPOSITORY');
export const TAX_RULE_REPOSITORY = Symbol('TAX_RULE_REPOSITORY');
export const PAYMENT_RECORD_REPOSITORY = Symbol('PAYMENT_RECORD_REPOSITORY');
export const API_KEY_REPOSITORY = Symbol('API_KEY_REPOSITORY');

export const COLLECTIONS = {
  users: 'users',
  roles: 'roles',
  permissions: 'permissions',
  refreshTokens: 'refresh_tokens',
  passwordResetTokens: 'password_reset_tokens',
  emailVerificationTokens: 'email_verification_tokens',
  pages: 'pages',
  faqs: 'faqs',
  testimonials: 'testimonials',
  menus: 'menus',
  contactInfo: 'contact_info',
  contactMessages: 'contact_messages',
  contactPenalties: 'contact_penalties',
  translations: 'translations',
  auditLogs: 'audit_logs',
  settings: 'settings',
  news: 'news_articles',
  events: 'events',
  products: 'products',
  services: 'services',
  partners: 'partners',
  careers: 'careers',
  solutions: 'solutions',
  hero: 'hero_slides',
  orders: 'orders',
  quotes: 'quotes',
  applications: 'job_applications',
  authors: 'authors',
  homeSections: 'home_sections',
  newsletter: 'newsletter_subscribers',
  coupons: 'coupons',
  taxRules: 'tax_rules',
  paymentRecords: 'payment_records',
  apiKeys: 'api_keys',
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

export const PRISMA_MODEL_BY_COLLECTION: Record<string, string> = {
  users: 'user',
  roles: 'role',
  permissions: 'permission',
  refresh_tokens: 'refreshToken',
  password_reset_tokens: 'passwordResetToken',
  email_verification_tokens: 'emailVerificationToken',
  pages: 'page',
  faqs: 'faq',
  testimonials: 'testimonial',
  menus: 'menu',
  contact_info: 'contactInfo',
  contact_messages: 'contactMessage',
  contact_penalties: 'contactPenalty',
  translations: 'translation',
  audit_logs: 'auditLog',
  settings: 'setting',
  news_articles: 'newsArticle',
  events: 'eventItem',
  products: 'product',
  services: 'serviceItem',
  partners: 'partner',
  careers: 'career',
  solutions: 'solutionCategory',
  hero_slides: 'heroSlide',
  orders: 'order',
  quotes: 'quote',
  job_applications: 'jobApplication',
  authors: 'author',
  home_sections: 'homeSection',
  newsletter_subscribers: 'newsletterSubscriber',
  coupons: 'coupon',
  tax_rules: 'taxRule',
  payment_records: 'paymentRecord',
  api_keys: 'apiKey',
};
