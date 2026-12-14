import { NextRequest, NextResponse } from 'next/server';
import { cmsFetch, CmsError } from '@/lib/cms';
import { companyVars, requestOrigin, sendMailCenterEvent } from '@/lib/mail-center-send';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = String(body?.token || '').trim();
  if (!token || token.length > 100) {
    return NextResponse.json({ ok: false, error: 'Lien de confirmation invalide ou expiré.' }, { status: 400 });
  }

  try {
    const result = await cmsFetch<{ verified: true; email: string; name: string; locale: string }>(
      '/auth/verify-email', { method: 'POST', json: { token }, timeoutMs: 8000 },
    );
    const locale = ['fr', 'en', 'ar'].includes(result.locale) ? result.locale : 'fr';
    const origin = requestOrigin(req);
    const vars: Record<string, string> = {
      ...(await companyVars(locale, origin)),
      nom_client: result.name,
      email_client: result.email,
      lien_espace_client: origin ? `${origin}/${locale}/dashboard` : '',
    };
    void sendMailCenterEvent({
      event: 'user_welcome',
      to: result.email,
      toName: result.name,
      dedupeKey: `user-${result.email}-user_welcome`,
      vars,
    }).catch(() => undefined);
    return NextResponse.json({ ok: true, verified: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = error instanceof CmsError && (error.status === 400 || error.status === 401)
      ? 400 : 503;
    return NextResponse.json(
      { ok: false, error: status === 400 ? 'Lien de confirmation invalide ou expiré.' : 'Confirmation temporairement indisponible.' },
      { status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
