import type { Metadata } from 'next';
import type { Locale } from '@/lib/i18n';
import FrontendGuide from '@/components/guide/FrontendGuide';

const meta: Record<Locale, { title: string; description: string }> = {
  fr: {
    title: 'Guide d’utilisation du site',
    description: 'Guide détaillé des pages et modules publics, des parcours, des règles du site et des questions fréquentes.',
  },
  en: {
    title: 'Website user guide',
    description: 'A practical guide to public pages, modules, user journeys, site rules and frequently asked questions.',
  },
  ar: {
    title: 'دليل استخدام الموقع',
    description: 'دليل عملي للصفحات والوحدات العامة ومسارات الاستخدام وقواعد الموقع والأسئلة الشائعة.',
  },
};

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  return meta[locale] || meta.fr;
}

export default async function FrontendGuidePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  return <FrontendGuide locale={locale} />;
}
