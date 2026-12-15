import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Locale } from '@/lib/i18n';
import { adminIdentity } from '@/lib/admin-auth';
import AdminGuide from '@/components/admin/AdminGuide';

/**
 * Server-side gate: only the authenticated admin identity may receive the guide
 * page. The parent admin shell repeats the client-side session check for UX.
 */
export default async function AdminGuidePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  const cookieStore = await cookies();
  const accessToken = cookieStore.get('sari_admin_access')?.value;
  try {
    await adminIdentity(accessToken);
  } catch {
    redirect(`/${locale}/admin`);
  }
  return <AdminGuide />;
}
