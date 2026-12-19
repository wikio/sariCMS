/**
 * /api/admin/auth/verify-captcha — vérification du captcha admin.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyCaptcha, rateLimited } from '@/lib/admin-captcha';
import { resolveForwardedIp } from '@/lib/client-ip';

const DEBUG = false;
const log = (...args: unknown[]) => DEBUG && console.log('[API admin/auth/verify-captcha]', ...args);
const logError = (...args: unknown[]) => DEBUG && console.error('[API admin/auth/verify-captcha ERROR]', ...args);

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function clientIp(req: NextRequest): string {
  // Dernière entrée de confiance (append du proxy) : la première est
  // préfixable par le client — la limite de brute-force captcha tournait.
  return resolveForwardedIp(req.headers.get('x-forwarded-for'))
    || req.headers.get('x-real-ip')
    || 'inconnu';
}

export async function POST(req: NextRequest) {
  log('Request received');
  if (rateLimited(`admin-verify:${clientIp(req)}`, 20, 5 * 60 * 1000)) {
    logError('Rate limited');
    return NextResponse.json(
      { ok: false, error: 'Trop de tentatives de vérification' },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ ok: false, error: 'JSON attendu' }, { status: 400 });

  const captchaId = String(body.captchaId || '');
  const captchaAnswer = String(body.captchaAnswer || '');

  if (!captchaId || !captchaAnswer) {
    return NextResponse.json({ ok: false, error: 'Champs manquants' }, { status: 400 });
  }

  const ok = verifyCaptcha(captchaId, captchaAnswer);
  log('Verify result:', ok);
  return NextResponse.json({ ok });
}