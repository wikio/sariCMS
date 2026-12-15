// components/layout/Footer.tsx
'use client';

import { locales } from '@/lib/i18n';
import { externalLinkAttrs, menuHref } from '@/lib/link-kind.mjs';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Mail, Phone, MapPin, Compass, Shield, Send, Heart, Clock3, BookOpen } from 'lucide-react';
import type { Config, Menu as MenuType } from '@/types';
import { useVisibility } from '@/lib/site-visibility';

// ✅ Icônes SVG inline pour éviter les bugs Turbopack
const FacebookIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
);
const LinkedinIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect width="4" height="12" x="2" y="9"/><circle cx="4" cy="4" r="2"/></svg>
);
const TwitterIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z"/></svg>
);
const YoutubeIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17"/><path d="m10 15 5-3-5-3z"/></svg>
);

export default function Footer({ config, menu }: { config: Config; menu: MenuType }) {
  const locale = useLocale();
  const t = useTranslations('components.layout.Footer');
  const tNav = useTranslations('common.nav');
  const tLegal = useTranslations('pages.legal');
  const guideLabel = ({ fr: 'Guide d’utilisation', en: 'User guide', ar: 'دليل الاستخدام' } as const)[locale as 'fr' | 'en' | 'ar'] || 'User guide';

  const visibility = useVisibility();

  // ✅ Mapping : id de lien → clé de visibilité page/module correspondante.
  // Si la page ou le module cible est masqué, le lien du footer l'est aussi.
  const PAGE_MODULE_KEYS: Record<string, string> = {
    home: '',
    about: 'page.about',
    solutions: 'module.solutions',
    services: 'module.services',
    products: 'module.products',
    events: 'module.events',
    news: 'module.news',
    careers: 'module.careers',
    contact: 'module.contact',
  };
  const LEGAL_PAGE_KEYS: Record<string, string> = {
    mentions: 'page.mentions',
    privacy: 'page.privacy',
    conditions: 'page.conditions',
  };

  const navigation = (menu.footerMenu?.navigation || []).filter((item) => {
    const id = (item as { id?: string }).id;
    if (!id) return true;
    // 1) Vérifier la visibilité du lien footer lui-même
    if (visibility[`footer.${id}`] === false) return false;
    // 2) Vérifier si la page/module cible est masquée → masquer le lien aussi
    const targetKey = PAGE_MODULE_KEYS[id];
    if (targetKey && visibility[targetKey] === false) return false;
    return true;
  });
  const legal = (menu.footerMenu?.legal || []).filter((item) => {
    const id = (item as { id?: string }).id;
    if (!id) return true;
    // 1) Vérifier la visibilité du lien footer lui-même
    if (visibility[`footer.${id}`] === false) return false;
    // 2) Vérifier si la page légale cible est masquée → masquer le lien aussi
    const targetKey = LEGAL_PAGE_KEYS[id];
    if (targetKey && visibility[targetKey] === false) return false;
    return true;
  });

  // Le logo et son apparence sont configurés dans « Configuration du site ».
  const logo = config.meta?.footerLogo ?? config.meta?.logo ?? '';
  const footerLogoWidth = Math.max(0, Math.min(600, Number(config.meta?.footerLogoWidth ?? 0) || 0));
  const footerLogoHeightValue = Number(config.meta?.footerLogoHeight ?? 48);
  const footerLogoHeight = Number.isFinite(footerLogoHeightValue) ? Math.max(16, Math.min(240, footerLogoHeightValue)) : 48;
  const footerLogoEffect = ['original', 'white', 'black', 'grayscale'].includes(config.meta?.footerLogoEffect || '')
    ? config.meta.footerLogoEffect
    : 'white';
  const footerLogoFilter = footerLogoEffect === 'black' ? 'brightness(0)' : footerLogoEffect === 'grayscale' ? 'grayscale(1)' : undefined;

  // Même règle que le bandeau : un lien externe du pied de page doit sortir du site,
  // pas devenir un chemin préfixé par la langue.
  const getLinkHref = (href: string) => menuHref(href, locale, locales);

  /*
    Libellé d'une entrée de menu.

    Les menus sont enregistrés par langue en base (contrainte d'unicité
    location + locale) : le libellé reçu est donc déjà celui de la langue
    courante et fait autorité. Les clés de traduction ne servent que de
    repli historique pour les entrées du menu statique d'origine
    (`home`, `products`…), qui n'ont pas de libellé saisi.

    Deux règles en découlent :

      1. Un libellé non vide l'emporte. Sans cela, renommer une entrée dans
         l'admin restait sans effet dès que son id correspondait encore à une
         ancienne clé : la traduction écrasait le nouveau titre.

      2. On ne demande une clé que si elle existe. Les entrées créées dans
         l'admin portent un identifiant aléatoire (UUID) ; l'interroger
         faisait journaliser une erreur MISSING_MESSAGE à chaque rendu, pour
         chaque entrée et à chaque langue.
  */
  const translateId = (
    id: string,
    ...lookups: Array<{ has?: (key: string) => boolean; (key: never): string }>
  ) => {
    for (const lookup of lookups) {
      if (!lookup.has?.(id)) continue;
      try {
        const value = lookup(id as never);
        if (value && value !== id) return value;
      } catch {
        // Clé absente malgré la vérification : on passe au repli suivant.
      }
    }
    return null;
  };

  const getNavLabel = (item: { id?: string; label: string }) => {
    if (item.label?.trim()) return item.label;
    if (!item.id) return item.label;
    return translateId(item.id, tNav) ?? item.label;
  };

  const getLegalLabel = (item: { id?: string; label: string }) => {
    if (item.label?.trim()) return item.label;
    if (!item.id) return item.label;
    return translateId(item.id, tLegal, t) ?? item.label;
  };

  return (
    <footer className="bg-sari-dark text-white pt-20 pb-10 relative overflow-hidden">
      <div className="absolute inset-0 grid-pattern-bg opacity-5"></div>
      
      <div className="container mx-auto px-6 relative">
        <div className="grid md:grid-cols-4 gap-12 mb-16">
          
          {/* Colonne 1 : À propos */}
          <div>
            {logo ? (
              <img
                src={logo}
                alt={config.meta?.companyName || 'Logo'}
                className={`h-12 mb-6 ${footerLogoEffect === 'white' ? 'brightness-0 invert' : ''}`}
                style={{ height: `${footerLogoHeight}px`, width: footerLogoWidth > 0 ? `${footerLogoWidth}px` : 'auto', maxWidth: '100%', objectFit: 'contain', filter: footerLogoFilter }}
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            ) : null}
            <p className="text-gray-400 text-sm mb-6">
              {config.meta?.description || ''}
            </p>
            <div className="flex gap-4">
              {config.meta?.social?.facebook && (
                <a href={config.meta.social.facebook} target="_blank" rel="noopener noreferrer" className="text-gray-400 hover:text-sari-lime transition-colors">
                  <FacebookIcon />
                </a>
              )}
              {config.meta?.social?.linkedin && (
                <a href={config.meta.social.linkedin} target="_blank" rel="noopener noreferrer" className="text-gray-400 hover:text-sari-lime transition-colors">
                  <LinkedinIcon />
                </a>
              )}
              {config.meta?.social?.twitter && (
                <a href={config.meta.social.twitter} target="_blank" rel="noopener noreferrer" className="text-gray-400 hover:text-sari-lime transition-colors">
                  <TwitterIcon />
                </a>
              )}
              {config.meta?.social?.youtube && (
                <a href={config.meta.social.youtube} target="_blank" rel="noopener noreferrer" className="text-gray-400 hover:text-sari-lime transition-colors">
                  <YoutubeIcon />
                </a>
              )}
            </div>
          </div>

          {/* Colonne 2 : Navigation (masquée si tous les liens sont masqués) */}
          {navigation.length > 0 && (
          <div>
            <h4 className="text-lg font-bold mb-6 flex items-center gap-2">
              <Compass className="w-5 h-5 text-sari-blue" />
              {t('navigation')}
            </h4>
            <ul className="space-y-3 text-sm text-gray-400">
              {navigation.map((item, i) => (
                <li key={i}>
                  <Link 
                    href={getLinkHref(item.href)} {...externalLinkAttrs(item.href)}
                    className="hover:text-sari-lime transition-colors inline-flex items-center gap-2 group"
                  >
                    <span className="w-0 group-hover:w-2 h-0.5 bg-sari-lime transition-all"></span>
                    {getNavLabel(item)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          )}

          {/* Colonne 3 : Légal + Sécurité (masquée si tous les liens sont masqués) */}
          {legal.length > 0 && (
          <div>
            <h4 className="text-lg font-bold mb-6 flex items-center gap-2">
              <Shield className="w-5 h-5 text-sari-blue" />
              {t('legalSecurity')}
            </h4>
            <ul className="space-y-3 text-sm text-gray-400">
              {legal.map((item, i) => (
                <li key={i}>
                  <Link 
                    href={getLinkHref(item.href)} {...externalLinkAttrs(item.href)}
                    className="hover:text-sari-lime transition-colors inline-flex items-center gap-2 group"
                  >
                    <span className="w-0 group-hover:w-2 h-0.5 bg-sari-lime transition-all"></span>
                    {getLegalLabel(item)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          )}

          {/* Colonne 4 : Contact */}
          <div>
            <h4 className="text-lg font-bold mb-6 flex items-center gap-2">
              <Mail className="w-5 h-5 text-sari-blue" />
              {t('contact')}
            </h4>
            <ul className="space-y-3 text-sm text-gray-400">
              {config.meta?.address ? (
                <li className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-sari-blue flex-shrink-0 mt-0.5" />
                  <span>{config.meta.address}</span>
                </li>
              ) : null}
              {config.meta?.hours ? (
                <li className="flex items-start gap-2">
                  <Clock3 className="w-4 h-4 text-sari-blue flex-shrink-0 mt-0.5" />
                  <span>{t('hours')}: {config.meta.hours}</span>
                </li>
              ) : null}
              {config.meta?.phone ? (
                <li className="flex items-start gap-2">
                  <Phone className="w-4 h-4 text-sari-blue flex-shrink-0 mt-0.5" />
                  <a href={`tel:${config.meta.phone.replace(/\s/g, '')}`} className="hover:text-sari-lime transition-colors">
                    {config.meta.phone}
                  </a>
                </li>
              ) : null}
              {config.meta?.email ? (
                <li className="flex items-start gap-2">
                  <Mail className="w-4 h-4 text-sari-blue flex-shrink-0 mt-0.5" />
                  <a href={`mailto:${config.meta.email}`} className="hover:text-sari-lime transition-colors">
                    {config.meta.email}
                  </a>
                </li>
              ) : null}
            </ul>
            
            <Link 
              href={getLinkHref('#contact')}
              className="btn-primary text-white px-6 py-3 font-semibold inline-flex items-center gap-2 mt-4"
            >
              <Send className="w-4 h-4" />
              {t('contactUs')}
            </Link>
            <Link href={`/${locale}/guide`} className="mt-3 flex w-fit items-center gap-2 text-sm text-gray-300 transition-colors hover:text-sari-lime focus:outline-none focus:ring-2 focus:ring-sari-lime/60">
              <BookOpen className="h-4 w-4 text-sari-blue" />
              {guideLabel}
            </Link>
          </div>
        </div>

        {/* Séparateur */}
        <div className="border-t border-gray-700 my-8"></div>

        {/* Bas de page */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-gray-500">
          <p>
            © {new Date().getFullYear()} {config.meta?.companyName || 'SARI Système'}. {t('allRightsReserved')}.
          </p>
          <p className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-red-500" />
            {t('designedWith')}
          </p>
        </div>
      </div>
    </footer>
  );
}