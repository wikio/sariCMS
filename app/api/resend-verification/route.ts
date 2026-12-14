import { NextRequest, NextResponse } from 'next/server';
import { cmsFetch } from '@/lib/cms';
import { forwardedIp } from '@/lib/server/cms-or';
import { internalPost } from '@/lib/server/internal-api';
import { rateLimited } from '@/lib/contact-captcha';
import { sendRegistrationVerificationMail } from '@/lib/server/registration-verification-mail';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { email?: unknown; website?: unknown } | null;
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Corps JSON attendu.' }, { status: 400 });
  }
  const ip = forwardedIp(req);
  if (rateLimited(`verify-resend:${ip}`, 3, 60 * 60 * 1000)) {
    return NextResponse.json({ ok: false, error: 'Trop de demandes. Réessayez plus tard.' }, { status: 429 });
  }
  if (String(body.website || '').trim()) return NextResponse.json({ ok: true });
  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 180) {
    return NextResponse.json({ ok: false, error: 'Adresse courriel invalide.' }, { status: 400 });
  }

  try {
    const policy = await cmsFetch<{
      registrationEmailVerification: boolean;
      registrationVerificationHours: number;
      registrationVerificationPath: string;
    }>('/settings/public-security', { timeoutMs: 5000 });
    if (policy.registrationEmailVerification) {
      const issued = await internalPost<{
        found: boolean;
        token?: string;
        email?: string;
        name?: string;
        locale?: string;
      }>('/auth/resend-verification', { email });
      if (issued.ok && issued.data?.found && issued.data.token && issued.data.email) {
        await sendRegistrationVerificationMail(req, {
          token: issued.data.token,
          email: issued.data.email,
          name: issued.data.name || issued.data.email,
          locale: issued.data.locale || 'fr',
        }, policy.registrationVerificationHours || 24, policy.registrationVerificationPath);
      }
    }
    // Réponse identique si l'adresse n'existe pas, est déjà confirmée ou si le
    // message est désactivé dans le centre de courrier.
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
