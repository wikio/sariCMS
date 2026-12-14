import { NextResponse } from 'next/server';
import { cmsFetch } from '@/lib/cms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type PublicSecurity = {
  siteCaptcha: boolean;
  registrationMaxAttempts: number;
  registrationWindowMinutes: number;
  registrationHoneypot: boolean;
  registrationEmailVerification: boolean;
  registrationVerificationHours: number;
  registrationVerificationPath: string;
};

/** Read-only, non-sensitive security switches used to render public forms. */
export async function GET() {
  try {
    const settings = await cmsFetch<PublicSecurity>('/settings/public-security', { timeoutMs: 5000 });
    return NextResponse.json(settings, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json(
      { error: 'Security settings unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
