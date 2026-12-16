import { cookies } from 'next/headers';
import { digest, lookup, record } from './office-security';
import { numericOrderReference } from './order-reference';

// Called only after an authorized mutation succeeds. Never persist a request body or raw identifier.
export async function audit(action: string, id?: string) {
  try {
    const token = (await cookies()).get('admin_auth')?.value;
    if (!token || !token.startsWith('admin:')) return;
    const actor = await lookup(await digest(token));
    if (actor?.role === 'admin') await record(actor, action, id ? numericOrderReference(id) : undefined);
  } catch {
    // An audit outage must not turn a committed operation into a second submission.
    console.error('[office] activity log unavailable');
  }
}
