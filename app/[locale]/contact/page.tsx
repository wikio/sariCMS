// app/[locale]/contact/page.tsx
'use client';

import { useState, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { 
  Phone, Mail, MapPin, Clock, CheckCircle, 
  Send, Loader, Shield, Users
} from 'lucide-react';
import { getConfig, getMenu } from '@/lib/data';
import { frontToken } from '@/contexts/AuthContext';
import { subjectLabels } from '@/lib/contact-subjects';
import { isSubject, SUBJECTS } from '@/backend/src/modules/contact/contact-contract';
import type { Config, Menu } from '@/types';
import SocialLinks from '@/components/shared/SocialLinks';
import ServerCaptcha from '@/components/ServerCaptcha';
import PageVisibilityGuard from '@/components/shared/PageVisibilityGuard';
import { maskPhone } from '@/lib/masks';
import { useVisibility } from '@/lib/site-visibility';
import { useSiteData } from '@/components/layout/SiteDataContext';

export default function ContactPage() {
  const visibility = useVisibility();
  const visitorAccessEnabled = visibility['auth.visitorAccess'] !== false;
  // Le layout serveur a déjà lu `getConfig()` et `getMenu()` : le contexte les
  // fournit sans seconde vague d'appels au CMS. Isolée (test unitaire, rendu
  // sans coque), la page garde son chargement autonome.
  const site = useSiteData();
  // Chargement autonome (page rendue sans coque) : l'état n'est posé qu'après
  // l'arrivée des données, jamais par un `setState` synchrone d'effet.
  const [loaded, setLoaded] = useState<{ config: Config; menu: Menu } | null>(null);
  const config = site?.config ?? loaded?.config ?? null;
  const menu = site?.menu ?? loaded?.menu ?? null;
  const [formData, setFormData] = useState(() => {
    // La page de connexion peut présélectionner « client ». Le formulaire ne s'affiche qu'après le chargement des coordonnées.
    const wanted = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('subject');
    return {
      subject: isSubject(wanted) ? wanted : 'devis',
      name: '',
      email: '',
      phone: '',
      company: '',
      message: '',
      newsletter: false,
      acceptTerms: false
    };
  });
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [captchaRound, setCaptchaRound] = useState(0);
  const [captchaOk, setCaptchaOk] = useState(false);
  // Le captcha est vérifié par /api/contact, pas par le navigateur : `autoVerify`
  // est désactivé pour que le code ne soit pas consommé avant l'envoi du formulaire.
  const [captcha, setCaptcha] = useState<{ id: string; value: string }>({ id: '', value: '' });
  const [formError, setFormError] = useState<{ code: string; message: string } | null>(null);

  const locale = useLocale();
  const t = useTranslations('pages.contact');

  useEffect(() => {
    if (site) return;
    let alive = true;
    const loadData = async () => {
      const [configData, menuData] = await Promise.all([
        getConfig(locale),
        getMenu(locale)
      ]);
      if (alive) setLoaded({ config: configData, menu: menuData });
    };
    loadData();
    return () => { alive = false; };
  }, [locale, site]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setFormError(null);
    if (captcha.value.trim().length < 5) {
      setFormError({ code: 'captcha', message: t('captchaError') });
      return;
    }

    setIsSubmitting(true);
    const token = frontToken();
    const website = new FormData(e.currentTarget as HTMLFormElement).get('website');
    const res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify({
        website,
        newsletter: formData.newsletter,
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        company: formData.company,
        subject: formData.subject,
        message: formData.message,
        locale,
        captchaId: captcha.id,
        captchaAnswer: captcha.value,
      }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as { ok?: boolean; code?: string } | null;

    if (!res?.ok || json?.ok !== true) {
      // Le formulaire est conservé : le visiteur ne retape pas son message.
      setIsSubmitting(false);
      setCaptcha({ id: '', value: '' });
      setCaptchaOk(false);
      setCaptchaRound((n) => n + 1);
      const code = json?.code === 'captcha' ? 'captcha' : json?.code === 'fields' ? 'fields' : json?.code === 'rate' ? 'rate' : 'unavailable';
      const messageKey = code === 'captcha' ? 'captchaError' : code === 'fields' ? 'fieldsError' : code === 'rate' ? 'captchaBlocked' : 'unavailable';
      setFormError({ code, message: t(messageKey) });
      return;
    }

    setIsSubmitting(false);
    setSubmitted(true);
    setCaptchaRound((n) => n + 1);
    setFormData({
      subject: 'devis',
      name: '',
      email: '',
      phone: '',
      company: '',
      message: '',
      newsletter: false,
      acceptTerms: false
    });
    setCaptchaOk(false);
    setCaptcha({ id: '', value: '' });
    setTimeout(() => setSubmitted(false), 5000);
  };

  if (!config || !menu) {
    return <div className="min-h-screen flex items-center justify-center">{t("loading", { defaultMessage: "Chargement..." })}</div>;
  }

  return (
    <PageVisibilityGuard visibilityKey="module.contact">
    <div className="pt-32 pb-24 min-h-screen page-enter">
      {/* Header parallaxe */}
      <div
        className="parallax-bg py-24 flex items-center justify-center text-center text-white relative"
        style={{backgroundImage: 'url(https://images.unsplash.com/photo-1423666639041-f56000c27a9a?w=1920)'}}
      >
        <div className="absolute inset-0 bg-sari-dark/80"></div>
        <div className="absolute inset-0 grid-pattern-bg opacity-10"></div>
        <div className="relative z-10 container mx-auto px-6">
          <span className="inline-block px-4 py-2 bg-sari-lime/20 border border-sari-lime/30 text-sari-lime font-semibold text-sm uppercase tracking-wider mb-6">
            {t('heroTag')}
          </span>
          <h1 className="text-5xl md:text-6xl font-bold mb-4">
            {t('heroTitle')}
          </h1>
          <p className="text-xl text-gray-300 max-w-2xl mx-auto">
            {t('heroSubtitle')}
          </p>
        </div>
      </div>

      <div className="container mx-auto px-6 py-16">
        {/* Bandeau d'urgence */}
        <div className="bg-sari-blue/10 dark:bg-sari-blue/20 border-l-4 border-sari-blue p-6 mb-12 max-w-4xl mx-auto">
          <div className="flex items-start gap-4">
            <Phone className="w-8 h-8 text-sari-blue flex-shrink-0" />
            <div>
              <h3 className="font-bold text-sari-dark dark:text-white text-lg mb-1">
                {t('emergencyTitle')}
              </h3>
              <p className="text-gray-600 dark:text-gray-400">
                {t('emergencyDesc')} <strong>{config.meta?.phone || '+33 1 23 45 67 89'}</strong>
              </p>
            </div>
          </div>
        </div>

        <div className="grid lg:grid-cols-3 gap-12 max-w-7xl mx-auto">
          {/* Colonne gauche : Coordonnées */}
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-white dark:bg-[#1a1a1a] p-8 border border-gray-200 dark:border-gray-800 shadow-xl">
              <h2 className="text-2xl font-bold text-sari-dark dark:text-white mb-6">
                {t('contactInfo')}
              </h2>
              <div className="space-y-6">
                {/* Adresse */}
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-sari-blue/10 flex items-center justify-center flex-shrink-0">
                    <MapPin className="w-6 h-6 text-sari-blue" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sari-dark dark:text-white mb-1">
                      {t('address')}
                    </h3>
                    <p className="text-gray-600 dark:text-gray-400 text-sm">
                      {config.meta?.address || '123 Avenue de la Santé'}<br/>
                      69000 Lyon, France
                    </p>
                  </div>
                </div>

                {/* Téléphone */}
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-sari-blue/10 flex items-center justify-center flex-shrink-0">
                    <Phone className="w-6 h-6 text-sari-blue" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sari-dark dark:text-white mb-1">
                      {t('phone')}
                    </h3>
                    <a href={`tel:${config.meta?.phone || '+33123456789'}`} className="text-sari-blue hover:underline text-sm block">
                      {config.meta?.phone || '+33 1 23 45 67 89'}
                    </a>
                    <p className="text-gray-500 dark:text-gray-400 text-xs mt-1">
                      Lun-Ven: 8h00 - 18h00
                    </p>
                  </div>
                </div>

                {/* Email */}
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-sari-blue/10 flex items-center justify-center flex-shrink-0">
                    <Mail className="w-6 h-6 text-sari-blue" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sari-dark dark:text-white mb-1">
                      {t('email')}
                    </h3>
                    <a href={`mailto:${config.meta?.email || 'contact@sarisysteme.com'}`} className="text-sari-blue hover:underline text-sm block">
                      {config.meta?.email || 'contact@sarisysteme.com'}
                    </a>
                    <p className="text-gray-500 dark:text-gray-400 text-xs mt-1">
                      {t('responseTime')}
                    </p>
                  </div>
                </div>

                {/* Horaires */}
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-sari-blue/10 flex items-center justify-center flex-shrink-0">
                    <Clock className="w-6 h-6 text-sari-blue" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sari-dark dark:text-white mb-1">
                      {t('hours')}
                    </h3>
                    <div className="text-sm text-gray-600 dark:text-gray-400 space-y-1">
                      <div className="flex justify-between">
                        <span>{t('weekdays')}</span>
                        <span className="font-semibold">8h00 - 18h00</span>
                      </div>
                      <div className="flex justify-between">
                        <span>{t('saturday')}</span>
                        <span className="font-semibold">9h00 - 12h00</span>
                      </div>
                      <div className="flex justify-between">
                        <span>{t('sunday')}</span>
                        <span className="font-semibold text-red-500">{t('closed')}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Réseaux sociaux */}
              <div className="mt-8 pt-6 border-t border-gray-200 dark:border-gray-800">
                <h3 className="font-bold text-sari-dark dark:text-white mb-4">
                  {t('followUs')}
                </h3>
                <SocialLinks 
                  links={menu.socialLinks || {
                    linkedin: 'https://linkedin.com/company/sari-systeme',
                    facebook: 'https://facebook.com/sarisysteme',
                    twitter: 'https://twitter.com/sarisysteme',
                    youtube: 'https://youtube.com/sarisysteme'
                  }}
                  variant="light"
                  size="medium"
                  align="left"
                />
              </div>
            </div>

            {/* Carte Google Maps */}
            <div className="bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-800 shadow-xl overflow-hidden">
              <iframe 
                src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2783.1234567890123!2d4.835659315678901!3d45.764042978901234!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zNDXCsDQ1JzUwLjYiTiA0wrA1MCcwOC40IkU!5e0!3m2!1sfr!2sfr!4v1234567890123!5m2!1sfr!2sfr"
                width="100%"
                height="300"
                style={{ border: 0 }}
                allowFullScreen
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                title={t('mapTitle')}
                className="w-full"
              ></iframe>
            </div>
          </div>

          {/* Colonne droite : Formulaire */}
          <div className="lg:col-span-2">
            <div className="bg-white dark:bg-[#1a1a1a] p-8 md:p-12 border border-gray-200 dark:border-gray-800 shadow-xl">
              <div className="mb-8">
                <span className="text-sari-blue font-bold uppercase tracking-wider text-sm">
                  {t('formTag')}
                </span>
                <h2 className="text-3xl font-bold text-sari-dark dark:text-white mt-2">
                  {t('formTitle')}
                </h2>
                <p className="text-gray-600 dark:text-gray-400 mt-4">
                  {t('formDesc')}
                </p>
              </div>

              {/* Message de succès */}
              {submitted && (
                <div className="bg-green-50 dark:bg-green-900/20 border-2 border-green-300 dark:border-green-700 p-6 mb-8 flex items-start gap-4 animate-fade-in-up">
                  <div className="w-12 h-12 bg-green-100 dark:bg-green-900/30 flex items-center justify-center flex-shrink-0">
                    <CheckCircle className="w-6 h-6 text-green-500" />
                  </div>
                  <div>
                    <h3 className="font-bold text-green-700 dark:text-green-400 text-lg">
                      {t('successTitle')}
                    </h3>
                    <p className="text-gray-600 dark:text-gray-400 mt-1">
                      {t('successDesc')}
                    </p>
                  </div>
                </div>
              )}

              {/* Échec d'envoi — captcha refusé par le serveur, champ manquant,
                  ou backend indisponible. Le formulaire est conservé tel quel. */}
              {formError && (
                <div className="bg-red-50 dark:bg-red-900/20 border-2 border-red-500 p-6 mb-8 flex items-start gap-4 animate-fade-in-up" role="alert">
                  <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 flex items-center justify-center flex-shrink-0">
                    <Send className="w-6 h-6 text-red-500" />
                  </div>
                  <div>
                    <h3 className="font-bold text-red-700 dark:text-red-400 text-lg">
                      {t(formError.code === 'rate' ? 'captchaBlocked' : 'errorTitle')}
                    </h3>
                    {formError.message !== t(formError.code === 'rate' ? 'captchaBlocked' : 'errorTitle') && (
                      <p className="text-gray-600 dark:text-gray-400 mt-1">{formError.message}</p>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Sélection du sujet */}
                <div>
                  <label className="block text-sm font-bold text-sari-dark dark:text-white mb-3">
                    {t('subjectLabel')} <span className="text-red-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {SUBJECTS.map((subject) => (
                      <button
                        key={subject}
                        type="button"
                        onClick={() => setFormData({...formData, subject})}
                        className={`p-4 border-2 text-left transition-all ${
                          formData.subject === subject
                            ? 'border-sari-blue bg-sari-blue/5 text-sari-blue'
                            : 'border-gray-200 dark:border-gray-700 hover:border-sari-blue/50'
                        }`}
                      >
                        <div className="text-sm font-semibold">{t(subjectLabels[subject])}</div>
                      </button>
                    ))}
                  </div>

                  {/* CTA dashboard pour une demande de devis détaillée */}
                  {formData.subject === 'devis' && visitorAccessEnabled && (visibility['button.login'] !== false || visibility['button.register'] !== false) && (
                    <div className="mt-3 bg-sari-blue/5 border border-sari-blue/30 rounded-lg p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        {t('quoteCtaText', { defaultMessage: 'Pour une demande de devis plus détaillée (plusieurs produits, suivi de votre demande), créez un compte client et connectez-vous à votre dashboard.' })}
                      </p>
                      <div className="flex gap-2 shrink-0">
                        {visibility['button.login'] !== false && <Link href={`/${locale}/connexion?source=produit`} className="btn-primary text-white px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap">
                          {t('quoteCtaLogin', { defaultMessage: 'Se connecter' })}
                        </Link>}
                        {visibility['button.register'] !== false && <Link href={`/${locale}/inscription?source=produit`} className="border border-sari-blue text-sari-blue px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap">
                          {t('quoteCtaRegister', { defaultMessage: 'Créer un compte' })}
                        </Link>}
                      </div>
                    </div>
                  )}
                </div>

                {/* Nom et Email */}
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">
                      {t('fullName')} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2} maxLength={120}
                      value={formData.name}
                      onChange={(e) => setFormData({...formData, name: e.target.value})}
                      className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white focus:border-sari-blue outline-none"
                      placeholder="Jean Dupont"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">
                      {t('email')} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({...formData, email: e.target.value})}
                      className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white focus:border-sari-blue outline-none"
                      placeholder="jean@entreprise.com"
                    />
                  </div>
                </div>

                {/* Téléphone et Entreprise */}
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">
                      {t('phone')}
                    </label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({...formData, phone: maskPhone(e.target.value)})}
                      className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white focus:border-sari-blue outline-none"
                      placeholder="+33 1 23 45 67 89"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">
                      {t('company')}
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={formData.company}
                      onChange={(e) => setFormData({...formData, company: e.target.value})}
                      className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white focus:border-sari-blue outline-none"
                      placeholder={t('companyPlaceholder')}
                    />
                  </div>
                </div>

                {/* Message */}
                <div>
                  <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">
                    {t('message')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    minLength={10} maxLength={4000}
                    required
                    rows={6}
                    value={formData.message}
                    onChange={(e) => setFormData({...formData, message: e.target.value})}
                    className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white focus:border-sari-blue outline-none resize-none"
                    placeholder={t('messagePlaceholder')}
                  ></textarea>
                </div>

                <p className="text-sm text-gray-600 dark:text-gray-400">{t('triageNotice')}</p>
                <input type="text" name="website" aria-hidden="true" tabIndex={-1} autoComplete="off" className="hidden" />

                {/* Newsletter */}
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    id="newsletter"
                    checked={formData.newsletter}
                    onChange={(e) => setFormData({...formData, newsletter: e.target.checked})}
                    className="w-5 h-5 mt-1 text-sari-blue border-gray-300"
                  />
                  <label htmlFor="newsletter" className="text-sm text-gray-600 dark:text-gray-400">
                    {t('newsletter')}
                  </label>
                </div>

                {/* Acceptation des conditions */}
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    id="acceptTerms"
                    required
                    checked={formData.acceptTerms}
                    onChange={(e) => setFormData({...formData, acceptTerms: e.target.checked})}
                    className="w-5 h-5 mt-1 text-sari-blue border-gray-300"
                  />
                  <label htmlFor="acceptTerms" className="text-sm text-gray-600 dark:text-gray-400">
                    {t('acceptTerms')}{' '}
                    <Link href={`/${locale}/legal/privacy`} className="text-sari-blue hover:underline">
                      {t('privacyPolicy')}
                    </Link>{' '}
                    <span className="text-red-500">*</span>
                  </label>
                </div>

                {/* CAPTCHA ANTI-ROBOT */}
                <div className="bg-gray-100 dark:bg-[#111111] border-2 border-sari-blue p-6">
                  <label className="block text-sm font-bold text-sari-dark dark:text-white mb-3 uppercase tracking-wider flex items-center gap-2">
                    <Shield className="w-4 h-4 text-sari-blue" />
                    {t('captchaLabel')} <span className="text-red-500">*</span>
                  </label>
                  <ServerCaptcha key={captchaRound} onChange={setCaptchaOk} onCaptchaData={setCaptcha} autoVerify={false} locale={locale} />
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                    {t('captchaHelp')}
                  </p>
                </div>

                {/* Bouton submit */}
                <button
                  type="submit"
                  disabled={isSubmitting || !captchaOk}
                  className="w-full btn-primary text-white py-4 font-semibold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <Loader className="w-5 h-5 animate-spin" />
                      {t('sending')}
                    </>
                  ) : (
                    <>
                      <Send className="w-5 h-5" />
                      {t('sendMessage')}
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Informations supplémentaires */}
            <div className="grid md:grid-cols-3 gap-6 mt-8">
              <div className="bg-white dark:bg-[#1a1a1a] p-6 border border-gray-200 dark:border-gray-800 text-center">
                <div className="w-16 h-16 bg-sari-blue/10 flex items-center justify-center mx-auto mb-4">
                  <Clock className="w-8 h-8 text-sari-blue" />
                </div>
                <h3 className="font-bold text-sari-dark dark:text-white mb-2">
                  {t('fastResponse')}
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {t('fastResponseDesc')}
                </p>
              </div>
              <div className="bg-white dark:bg-[#1a1a1a] p-6 border border-gray-200 dark:border-gray-800 text-center">
                <div className="w-16 h-16 bg-sari-blue/10 flex items-center justify-center mx-auto mb-4">
                  <Shield className="w-8 h-8 text-sari-blue" />
                </div>
                <h3 className="font-bold text-sari-dark dark:text-white mb-2">
                  {t('dataProtected')}
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {t('dataProtectedDesc')}
                </p>
              </div>
              <div className="bg-white dark:bg-[#1a1a1a] p-6 border border-gray-200 dark:border-gray-800 text-center">
                <div className="w-16 h-16 bg-sari-blue/10 flex items-center justify-center mx-auto mb-4">
                  <Users className="w-8 h-8 text-sari-blue" />
                </div>
                <h3 className="font-bold text-sari-dark dark:text-white mb-2">
                  {t('expertTeam')}
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {t('expertTeamDesc')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </PageVisibilityGuard>
  );
}