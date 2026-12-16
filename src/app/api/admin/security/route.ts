import { cookies } from 'next/headers';
import { z } from 'zod';
import { officeSession } from '@/lib/admin-auth';
import { closeSessions, dismiss, lookup, overview, record } from '@/lib/office-security';

const admin = async () => officeSession((await cookies()).get('admin_auth')?.value ?? '', 'admin');
const reply = (status: number, data: unknown = { ok: false }) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function GET() {
  try {
    const me = await admin();
    if (!me) return reply(401);
    return reply(200, await overview(me));
  } catch {
    return reply(503);
  }
}

const edit = z.discriminatedUnion('action', [
  z.object({ action: z.literal('revoke'), id: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ action: z.literal('read'), ids: z.array(z.uuid()).min(1).max(60) }).strict(),
]);
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return reply(403);
    if (!request.headers.get('content-type')?.startsWith('application/json')) return reply(415);
    const me = await admin();
    if (!me) return reply(401);
    const parsed = edit.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply(400);
    const data = parsed.data;
    if (data.action === 'read') {
      await dismiss(data.ids);
    } else {
      if (data.id === me.id) return reply(409);
      const target = await lookup(data.id);
      if (target) {
        await closeSessions([target]);
        await record(me, 'ניתוק מרחוק', target.id.slice(0, 5).toUpperCase());
      }
    }
    return reply(200, { ok: true });
  } catch {
    return reply(503);
  }
}
