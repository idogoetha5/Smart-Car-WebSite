import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { verifyAdminToken, verifyInboxToken } from './admin-auth';

export async function requireOffice(locale: string) {
  const token = (await cookies()).get('admin_auth')?.value || '';
  if (!(await verifyAdminToken(token))) redirect('/' + locale + '/admin/login');
}

// The shared layout also wraps the separate, limited inbox pages.
// Proxy overwrites the route hint. A hint alone never grants access.
export async function requireOfficeLayout(locale: string) {
  const jar = await cookies();
  if (await verifyAdminToken(jar.get('admin_auth')?.value ?? '')) return;
  if ((await headers()).get('x-office-view') === 'inbox' &&
      await verifyInboxToken(jar.get('inbox_auth')?.value ?? '')) return;
  redirect('/' + locale + '/admin/login');
}
