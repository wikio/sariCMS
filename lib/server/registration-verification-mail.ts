import type { NextRequest } from 'next/server';
import { companyVars, sendMailCenterEvent } from '@/lib/mail-center-send';

export interface VerificationMailIssue {
  token: string;
  email: string;
  name: string;
  locale: string;
}

function trustedSiteOrigin(req: NextRequest): string {
  const configured = String(process.env.PUBLIC_SITE_ORIGIN || '').trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:' || process.env.NODE_ENV !== 'production') return url.origin;
    } catch { return ''; }
    return '';
  }
  // En production, never build a secret-bearing link from an untrusted Host header.
  if (process.env.NODE_ENV === 'production') return '';
  try { return new URL(req.url).origin; } catch { return ''; }
}

/** Envoi du message configurable du centre de courrier, avec un lien local au site. */
export async function sendRegistrationVerificationMail(
  req: NextRequest,
  issue: VerificationMailIssue,
  ttlHours: number,
  configuredPath = '/{locale}/confirm-email',
): Promise<boolean> {
  const origin = trustedSiteOrigin(req);
  if (!origin) return false;
  const locale = ['fr', 'en', 'ar'].includes(issue.locale) ? issue.locale : 'fr';
  const rawPath = String(configuredPath || '/{locale}/confirm-email').trim();
  const safePath = rawPath.startsWith('/') && !rawPath.startsWith('//') && !/[?#\\\\]/.test(rawPath) && rawPath.length <= 200
    ? rawPath.replaceAll('{locale}', locale)
    : `/${locale}/confirm-email`;
  const link = `${origin}${safePath}#token=${encodeURIComponent(issue.token)}`;
  const vars: Record<string, string> = {
    ...(await companyVars(locale, origin)),
    nom_client: issue.name,
    email_client: issue.email,
    lien_confirmation: link,
    duree_validite_heures: String(Math.max(1, Math.min(168, Math.floor(ttlHours || 24)))),
  };
  const result = await sendMailCenterEvent({
    event: 'user_email_verification',
    to: issue.email,
    toName: issue.name,
    // Distinct dedupe key per issued token; never put the secret token in logs.
    dedupeKey: `verify-${issue.email}-${Date.now()}`,
    vars,
  }).catch(() => null);
  return result?.sent === true;
}
