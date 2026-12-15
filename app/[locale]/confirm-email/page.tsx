'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, LoaderCircle, MailCheck, RefreshCw, XCircle } from 'lucide-react';

export default function ConfirmEmailPage() {
  const locale = useLocale();
  const t = useTranslations('pages.emailVerification');
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [emailSent, setEmailSent] = useState(true);
  const [checking, setChecking] = useState(false);
  const [verified, setVerified] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [resending, setResending] = useState(false);
  const [sent, setSent] = useState(searchParams.get('sent') === '1');
  const [message, setMessage] = useState('');

  useEffect(() => {
    try {
      setEmail(sessionStorage.getItem('sari_pending_verification_email') || '');
      setEmailSent(sessionStorage.getItem('sari_pending_verification_email_sent') !== 'false');
    } catch { /* */ }
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
    if (!token) return;
    // Le jeton est dans le fragment et ne part pas dans les requêtes/referrers.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setChecking(true);
    void fetch('/api/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ token }),
    }).then(async (response) => {
      const body = await response.json().catch(() => null);
      if (response.ok && body?.verified) {
        setVerified(true);
        setSent(false);
        try {
          sessionStorage.removeItem('sari_pending_verification_email');
          sessionStorage.removeItem('sari_pending_verification_email_sent');
        } catch { /* */ }
      } else {
        setInvalid(true);
      }
    }).catch(() => setInvalid(true)).finally(() => setChecking(false));
  }, []);

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResending(true);
    setMessage('');
    try {
      const response = await fetch('/api/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ email }),
      });
      setMessage(response.ok ? t('resendSent') : t('resendFailed'));
    } catch {
      setMessage(t('resendFailed'));
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="min-h-screen pt-36 pb-20 px-5 bg-gray-50 dark:bg-[#111111] flex items-center justify-center">
      <section className="w-full max-w-xl p-8 rounded-2xl bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-800 shadow-xl text-center">
        {checking ? (
          <>
            <LoaderCircle className="w-12 h-12 mx-auto mb-5 text-sari-blue animate-spin" />
            <h1 className="text-2xl font-bold dark:text-white">{t('checking')}</h1>
          </>
        ) : verified ? (
          <>
            <CheckCircle2 className="w-12 h-12 mx-auto mb-5 text-green-600" />
            <h1 className="text-2xl font-bold mb-3 dark:text-white">{t('successTitle')}</h1>
            <p className="text-gray-600 dark:text-gray-300 mb-6">{t('successMessage')}</p>
            <Link className="inline-flex px-5 py-3 rounded-lg bg-sari-blue text-white font-semibold" href={`/${locale}/connexion`}>
              {t('signIn')}
            </Link>
          </>
        ) : (
          <>
            {invalid ? <XCircle className="w-12 h-12 mx-auto mb-5 text-red-600" /> : <MailCheck className="w-12 h-12 mx-auto mb-5 text-sari-blue" />}
            <h1 className="text-2xl font-bold mb-3 dark:text-white">{invalid ? t('invalidTitle') : t('title')}</h1>
            <p className="text-gray-600 dark:text-gray-300 mb-6">{invalid ? t('invalidMessage') : emailSent ? t('sentMessage') : t('resendFailed')}</p>
            {(sent || invalid) && (
              <form onSubmit={resend} className="space-y-4 text-left">
                <label className="block text-sm font-semibold dark:text-gray-200" htmlFor="verification-email">{t('emailLabel')}</label>
                <input id="verification-email" type="email" required maxLength={180} value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white"
                  autoComplete="email" />
                <button disabled={resending} className="w-full inline-flex justify-center items-center gap-2 px-5 py-3 rounded-lg bg-sari-blue text-white font-semibold disabled:opacity-60">
                  {resending ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  {t('resend')}
                </button>
                {message && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{message}</p>}
              </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}
