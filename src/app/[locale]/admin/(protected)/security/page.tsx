import { requireOffice } from '@/lib/office-access';
import SecurityCenter from '@/components/admin/SecurityCenter';

export const dynamic = 'force-dynamic';
export default async function SecurityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireOffice(locale);
  return <SecurityCenter />;
}
