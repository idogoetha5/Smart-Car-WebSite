import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyAdminToken, verifyInboxToken } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { makeUploadTicket, privateInboxBucket } from '@/lib/whatsapp-inbox-storage';
import { INBOX_MEDIA_BUCKET, validateInboxUpload } from '@/lib/whatsapp-upload-types';

export async function POST(request: Request, { params }: { params: Promise<{ phone: string }> }) {
  const jar = await cookies();
  if (!(await verifyAdminToken(jar.get('admin_auth')?.value ?? '')) && !(await verifyInboxToken(jar.get('inbox_auth')?.value ?? ''))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { phone } = await params;
  const input = await request.json().catch(() => null);
  const spec = validateInboxUpload(input?.type, input?.size, input?.filename);
  if (!spec || !/^\d{9,15}$/.test(phone)) return NextResponse.json({ error: 'סוג הקובץ או גודלו אינו נתמך.' }, { status: 400 });
  if (process.env.WHATSAPP_TRANSPORT !== 'ycloud') return NextResponse.json({ error: 'שליחת קבצים אינה זמינה בספק הנוכחי.' }, { status: 503 });
  const { data: inbound, error } = await createAdminClient().from('whatsapp_messages').select('created_at').eq('phone', phone).eq('source', 'customer_inbound').order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error || !inbound || !Number.isFinite(Date.parse(inbound.created_at)) || Date.now() - Date.parse(inbound.created_at) >= 86400000) return NextResponse.json({ error: 'חלון ההודעות של 24 שעות סגור או שאינו זמין.' }, { status: 409 });
  try {
    const { path, ticket } = makeUploadTicket(phone, spec);
    const bucket = await privateInboxBucket();
    const { data, error: uploadError } = await bucket.createSignedUploadUrl(path);
    if (uploadError || !data) throw new Error('Upload unavailable');
    return NextResponse.json({ bucket: INBOX_MEDIA_BUCKET, path, token: data.token, ticket }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'האחסון הפרטי כרגע אינו זמין. הקובץ לא נשלח.' }, { status: 503 }); }
}
