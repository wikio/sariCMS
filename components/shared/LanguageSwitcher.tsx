// components/shared/LanguageSwitcher.tsx
'use client';

import { useState, useRef, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, usePathname } from 'next/navigation';
import { Globe, Check, ChevronDown } from 'lucide-react';
import { translateSlug } from '@/lib/fiche-i18n';
import { entityRouteKey, findByRouteKey, matchTranslation, routeId } from '@/lib/entity-url';
import { getEntityTranslations, getRoutableList } from '@/lib/data';

/**
 * Ressources dont le segment d'URL est un couple `id-slug` traduisible.
 * La valeur est le nom de la ressource CMS utilisée pour retrouver la
 * traduction du slug (clé `resource:id` du store fiche-i18n).
 */
const TRANSLATABLE_RESOURCES: Record<string, string> = {
  solutions: 'solutions',
  services: 'services',
  products: 'products',
  news: 'news',
  events: 'events',
  jobs: 'careers',
  careers: 'careers',
  partners: 'partners',
  content: 'pages',
  // `legal` est volontairement absent : /legal/{type} porte un type fixe
  // (mentions-legales, cgv…) identique dans toutes les langues, pas un id de
  // fiche. Le traduire produirait une URL inexistante.
};

export default function LanguageSwitcher() {
  const [isOpen, setIsOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations('components.shared.LanguageSwitcher');

  const languages = [
    { code: 'fr', label: t('french') || 'Français', flag: '🇫🇷' },
    { code: 'ar', label: t('arabic') || 'العربية', flag: '🇩🇿' },
    { code: 'en', label: t('english') || 'English', flag: '🇬🇧' }
  ];

  const currentLang = languages.find(l => l.code === locale) || languages[0];

  // Fermer le menu si on clique en dehors
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  /**
   * Traduit le segment `id-slug` d'une fiche vers la langue cible.
   *
   * Chaque langue possède sa propre ligne et son propre id primaire. Le segment
   * public conserve l'id de la fiche par défaut : le parentId de la traduction.
   * La fiche sœur est retrouvée via legacyId, puis entityRouteKey construit cette
   * URL canonique quel que soit le module.
   *
   * 1. Endpoint `/translations` : fiches sœurs reliées par `legacyId` (CMS).
   * 2. Comparaison des listes des deux langues (legacyId, puis parentId/id).
   * 3. À défaut, traduction du slug stockée dans la fiche i18n.
   * 4. En dernier recours on garde l'ID : la page sait toujours le résoudre.
   */
  const translateEntitySegment = async (
    resource: string,
    segment: string,
    targetLocale: string,
  ): Promise<string> => {
    const id = routeId(segment);
    const tag = `[i18n-switch] ${resource} « ${segment} » ${locale} → ${targetLocale}`;

    // 1) Source de vérité : les versions linguistiques déclarées par l'API.
    try {
      const byLocale = await getEntityTranslations(resource, segment);
      const langs = Object.keys(byLocale);
      const sibling = byLocale[targetLocale];
      if (sibling) {
        const out = entityRouteKey(sibling);
        console.info(
          `${tag}\n  ✅ étape 1 — endpoint /translations : langues ${JSON.stringify(langs)}` +
            `\n     id ligne ${sibling.id}, parentId ${sibling.parentId ?? '(racine)'} → segment « ${out} »`,
        );
        return out;
      }
      console.warn(
        `${tag}\n  ⚠️ étape 1 — /translations ne connaît pas « ${targetLocale} »` +
          ` (langues trouvées : ${langs.length ? JSON.stringify(langs) : 'aucune'})`,
      );
    } catch (err) {
      console.warn(`${tag}\n  ⚠️ étape 1 — endpoint injoignable :`, err);
    }

    // 2) Repli : rapprochement des listes des deux langues.
    try {
      const [current, target] = await Promise.all([
        getRoutableList(resource, locale),
        getRoutableList(resource, targetLocale),
      ]);
      if (target.length) {
        const source = findByRouteKey(current, segment);
        const match =
          matchTranslation(source, target) ||
          target.find((item) => String(item.parentId ?? item.id) === id) ||
          target.find((item) => String(item.id) === id);
        if (match) {
          const out = entityRouteKey(match);
          const how = source?.legacyId && match.legacyId === source.legacyId ? 'legacyId' : 'id';
          console.info(
            `${tag}\n  ✅ étape 2 — rapprochement des listes par ${how}` +
              ` (${current.length} ${locale} / ${target.length} ${targetLocale})` +
              `\n     id ${id} → ${match.id}, segment « ${out} »`,
          );
          return out;
        }
        console.warn(
          `${tag}\n  ⚠️ étape 2 — aucune correspondance dans les ${target.length} fiches ${targetLocale}.` +
            `\n     Fiche source : ${source ? `id=${source.id} legacyId=${source.legacyId ?? '(aucun)'}` : 'introuvable'}` +
            `\n     👉 les fiches ne partagent probablement pas de legacyId.`,
        );
      } else {
        console.warn(`${tag}\n  ⚠️ étape 2 — aucune fiche ${targetLocale} chargée.`);
      }
    } catch (err) {
      console.warn(`${tag}\n  ⚠️ étape 2 — chargement des listes impossible :`, err);
    }

    // 3) Slug traduit enregistré dans la fiche i18n
    const translated = translateSlug(resource, segment, locale, targetLocale, id);
    if (translated && translated !== segment) {
      const out = /^\d+$/.test(id) ? `${id}-${translated}` : translated;
      console.info(`${tag}\n  ✅ étape 3 — slug traduit (fiche i18n locale) : « ${out} »`);
      return out;
    }

    // 4) Fallback : ID seul (toujours résoluble), sinon segment inchangé
    const out = /^\d+$/.test(id) ? id : segment;
    console.warn(
      `${tag}\n  ❌ étape 4 — aucune traduction trouvée, repli sur « ${out} ».` +
        `\n     La page cible affichera la fiche ${id} — c'est le symptôme` +
        ` « l'id ne suit pas la langue ».`,
    );
    return out;
  };

  const handleLanguageChange = async (newLocale: string) => {
    if (newLocale === locale) {
      setIsOpen(false);
      return;
    }

    setSwitching(true);
    try {
      let newPathname = pathname;

      if (pathname === '/' || pathname === `/${locale}`) {
        newPathname = `/${newLocale}`;
      } else if (pathname.startsWith(`/${locale}/`)) {
        const pathWithoutLocale = pathname.slice(`/${locale}/`.length);
        const pathParts = pathWithoutLocale.split('/');
        const resource = TRANSLATABLE_RESOURCES[pathParts[0]];

        if (resource && pathParts.length >= 2 && pathParts[1]) {
          pathParts[1] = await translateEntitySegment(resource, pathParts[1], newLocale);
        }

        newPathname = `/${newLocale}/${pathParts.join('/')}`;
      } else {
        newPathname = `/${newLocale}${pathname}`;
      }

      router.push(newPathname);
    } finally {
      setSwitching(false);
      setIsOpen(false);
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-2 py-1.5 text-gray-300 hover:text-sari-lime transition-colors bg-transparent border-0 cursor-pointer"
        aria-label={t('changeLanguage') || 'Changer de langue'}
        aria-expanded={isOpen}
        disabled={switching}
      >
        <Globe className="w-4 h-4 text-sari-lime" />
        <span className="text-sm font-semibold uppercase">{currentLang.code}</span>
        <ChevronDown className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <>
          {/* Overlay pour fermer en cliquant à l'extérieur */}
          <div className="fixed inset-0 z-[55]" onClick={() => setIsOpen(false)}></div>

          {/* Menu déroulant */}
          <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-800 shadow-2xl z-[100] overflow-hidden rounded-lg">
            {languages.map(l => (
              <button
                key={l.code}
                type="button"
                onClick={() => handleLanguageChange(l.code)}
                className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                  locale === l.code
                    ? 'bg-sari-blue/10 text-sari-blue font-semibold'
                    : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
                }`}
              >
                <span className="text-xl">{l.flag}</span>
                <span>{l.label}</span>
                {locale === l.code && <Check className="w-4 h-4 ml-auto text-sari-blue" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
