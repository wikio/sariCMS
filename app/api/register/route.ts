/**
 * /api/register — l'inscription, côté serveur.
 *
 * `contexts/AuthContext.tsx` appelait `POST /users` directement depuis le
 * navigateur, et la page d'inscription ne protégeait le formulaire qu'avec un
 * captcha **généré dans le navigateur** (`components/ImageCaptcha.tsx` tire son
 * code au hasard côté client) : rien n'empêchait un robot de créer des comptes,
 * et surtout le serveur ne voyait jamais passer l'inscription — aucun message de
 * bienvenue ne pouvait partir.
 *
 * Cette route reprend l'appel :
 *
 * 1. piège à pourriels (champ caché `website`), délai minimal et limite par IP ;
 * 2. CAPTCHA local obligatoire côté serveur quand il est activé dans les réglages ;
 * 3. création via `POST /auth/register` avec la clé interne : le backend refuse
 *    tout appel direct sans passer par cette route; le type reste forcé à `client` ;
 * 4. `user_welcome`, piloté par le centre de courrier et donc désactivable dans
 *    Paramètres → Emails.
 *
 * L'inscription ne délivre pas de jeton : la vitrine doit ensuite se connecter.
 * Si la création échoue, aucun compte local ni email de bienvenue n'est produit.
 */
import { NextRequest, NextResponse } from 'next/server';
import { cmsFetch } from '@/lib/cms';
import { forwardedIp } from '@/lib/server/cms-or';
import { captchaMatured, rateLimited, verifyCaptcha } from '@/lib/contact-captcha';
import { internalPost } from '@/lib/server/internal-api';
import { linkClientByEmail } from '@/lib/event-registrations';
import { companyVars, requestOrigin, sendMailCenterEvent } from '@/lib/mail-center-send';
import { sendRegistrationVerificationMail } from '@/lib/server/registration-verification-mail';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^@\s@]+@[^@\s@]+\.[a-z]{2,}$/i;
const MIN_PASSWORD = 10;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Corps JSON attendu.' }, { status: 400 });
  }

  let policy: { siteCaptcha: boolean; registrationMaxAttempts: number; registrationWindowMinutes: number; registrationHoneypot: boolean; registrationEmailVerification: boolean; registrationVerificationHours: number; registrationVerificationPath: string };
  try {
    policy = await cmsFetch<{ siteCaptcha: boolean; registrationMaxAttempts: number; registrationWindowMinutes: number; registrationHoneypot: boolean; registrationEmailVerification: boolean; registrationVerificationHours: number; registrationVerificationPath: string }>('/settings/public-security', { timeoutMs: 5000 });
  } catch {
    // Sans politique serveur fiable, ne pas accepter une inscription en mode permissif.
    return NextResponse.json({ ok: false, error: 'Service d’inscription temporairement indisponible.' }, { status: 503 });
  }

  // Piège anti-robot configurable : l'interface le cache, le backend n'accepte
  // pas les valeurs qu'il reçoit comme preuve de CAPTCHA.
  if (policy.registrationHoneypot && String(body.website || '').trim()) {
    return NextResponse.json({ ok: true, silenced: true });
  }

  const ip = forwardedIp(req);
  const attempts = Math.max(1, Math.min(5, Number(policy.registrationMaxAttempts) || 5));
  const windowMs = Math.max(60_000, Math.min(86_400_000, (Number(policy.registrationWindowMinutes) || 5) * 60_000));
  if (rateLimited(`register:${ip}`, attempts, windowMs)) {
    return NextResponse.json(
      { ok: false, error: 'Trop de tentatives. Réessayez dans quelques minutes.' },
      { status: 429 },
    );
  }

  const name = String(body.name || '').trim().slice(0, 200);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const phone = String(body.phone || '').trim().slice(0, 40);
  const company = String(body.company || '').trim().slice(0, 200);
  const locale = String(body.locale || 'fr');

  if (name.length < 2 || !EMAIL_RE.test(email) || password.length < MIN_PASSWORD) {
    return NextResponse.json(
      { ok: false, error: 'Nom, adresse e-mail et mot de passe (10 caractères minimum) sont requis.' },
      { status: 400 },
    );
  }

  // CAPTCHA obligatoire côté serveur quand il est activé : identifiant omis,
  // réponse absente, code trop récent ou code incorrect refusent tous l'inscription.
  const captchaId = String(body.captchaId || '').trim();
  const captchaAnswer = String(body.captchaAnswer ?? '').trim();
  const captchaValid = !policy.siteCaptcha || (
    !!captchaId && !!captchaAnswer && captchaMatured(captchaId, 2200) && verifyCaptcha(captchaId, captchaAnswer)
  );
  if (!captchaValid) {
    return NextResponse.json(
      { ok: false, error: 'Vérification anti-spam manquante ou incorrecte.' },
      { status: 400 },
    );
  }
  if (!policy.siteCaptcha) {
    // Sans CAPTCHA activé, conserver un signal de délai (moins fort, car la
    // date vient du navigateur) et le piège invisible.
    const startedAt = Number(body.formStartedAt);
    const elapsed = Date.now() - startedAt;
    if (!Number.isFinite(startedAt) || elapsed < 2200 || elapsed > 24 * 60 * 60 * 1000) {
      return NextResponse.json({ ok: false, error: 'Veuillez patienter avant de soumettre le formulaire.' }, { status: 400 });
    }
  }

  const [firstName = '', ...rest] = name.split(' ');
  const payload = {
    email,
    password,
    firstName,
    lastName: rest.join(' '),
    phone: phone || undefined,
    company: company || undefined,
    locale,
  };

  const creation = await internalPost('/auth/register', payload);
  if (!creation.ok) {
    return NextResponse.json(
      { ok: false, error: creation.error || 'Inscription impossible pour le moment.' },
      { status: creation.status >= 400 && creation.status < 600 ? creation.status : 502 },
    );
  }
  const created = creation.data as {
    user?: { id?: string | number };
    id?: string | number;
    verification?: { token?: string; email?: string; name?: string; locale?: string };
  } | null;
  const createdId = created?.user?.id ?? created?.id;
  if (createdId !== undefined && createdId !== null) {
    await linkClientByEmail(email, String(createdId)).catch(() => 0);
  }

  const origin = requestOrigin(req);
  const vars: Record<string, string> = {
    ...(await companyVars(locale, origin)),
    nom_client: name,
    email_client: email,
    societe_client: company,
    lien_espace_client: origin ? `${origin}/${locale}/dashboard` : '',
  };

  if (policy.registrationEmailVerification) {
    const proof = created?.verification;
    if (!proof?.token || !origin) {
      return NextResponse.json({ ok: false, error: 'Inscription créée, mais la confirmation par courriel n’a pas pu être préparée.' }, { status: 503 });
    }
    const emailSent = await sendRegistrationVerificationMail(req, {
      token: proof.token,
      email: proof.email || email,
      name: proof.name || name,
      locale: proof.locale || locale,
    }, policy.registrationVerificationHours || 24, policy.registrationVerificationPath);
    return NextResponse.json({
      ok: true,
      result: { created: true },
      requiresEmailVerification: true,
      emailSent,
      email: email.replace(/^(.).+(@.+)$/, '$1•••$2'),
    });
  }

  void sendMailCenterEvent({
    event: 'user_welcome',
    to: email,
    toName: name,
    dedupeKey: `user-${email}-user_welcome`,
    vars,
  }).catch(() => undefined);

  return NextResponse.json({ ok: true, result: created });
}
