import { cookies } from 'next/headers';
import { officeSession } from '@/lib/admin-auth';
import { pulse } from '@/lib/office-security';
export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const jar = await cookies();
    const entry =
      (await officeSession(jar.get('admin_auth')?.value ?? '', 'admin')) ??
      (await officeSession(jar.get('inbox_auth')?.value ?? '', 'inbox'));
    if (!entry) return Response.json({ ok: false }, { status: 401, headers });
    const alerts = await pulse(entry);
    return Response.json({ role: entry.role, alerts }, { headers });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
