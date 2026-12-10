import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyAdminToken, verifyInboxToken } from '@/lib/admin-auth';
import { listInboxTemplates, sendInboxTemplate, validTemplateValues } from '@/lib/whatsapp-inbox-templates';
import { renderInboxTemplate } from '@/lib/whatsapp-new-chat';
import { logWhatsAppMessage } from '@/lib/whatsapp-conversations';
import { reportBotIncident } from '@/lib/whatsapp-incidents';

export const maxDuration = 60;
const noStore = { 'Cache-Control': 'private, no-store' };
async function auth() {
  const jar = await cookies();
  return await verifyAdminToken(jar.get('admin_auth')?.value ?? '') || await verifyInboxToken(jar.get('inbox_auth')?.value ?? '');
}
export async function GET(_request: Request, { params }: { params: Promise<{ phone: string }> }) {
  if (!(await auth())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { phone } = await params;
  if (!/^[1-9]\d{9,14}$/.test(phone)) return NextResponse.json({ error: 'מספר לא תקין' }, { status: 400 });
  try { return NextResponse.json({ data: await listInboxTemplates() }, { headers: noStore }); }
  catch { return NextResponse.json({ error: 'לא ניתן לטעון תבניות מאושרות כרגע.' }, { status: 503, headers: noStore }); }
}
export async function POST(request: Request, { params }: { params: Promise<{ phone: string }> }) {
  if (!(await auth())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { phone } = await params;
  const body = await request.json().catch(() => null);
  if (!/^[1-9]\d{9,14}$/.test(phone) || body?.permission !== true || typeof body?.name !== 'string' || typeof body?.language !== 'string') return NextResponse.json({ error: 'יש לבחור תבנית ולאשר שללקוח יש הסכמה לקבל את הפנייה.' }, { status: 400 });
  let templates;
  try { templates = await listInboxTemplates(); } catch { return NextResponse.json({ error: 'לא ניתן לאמת את התבנית. לא נשלחה הודעה.' }, { status: 503 }); }
  const template = templates.find(t => t.name === body.name && t.language === body.language);
  if (!template || !validTemplateValues(template, body.values)) return NextResponse.json({ error: 'התבנית או הערכים אינם תקינים. לא נשלחה הודעה.' }, { status: 400 });
  const result = await sendInboxTemplate(phone, template, body.values);
  if (!result.ok) return NextResponse.json({ error: 'השליחה לא אושרה. בדקו את מצב השיחה לפני ניסיון נוסף.', code: result.outcome === 'uncertain' ? 'delivery_uncertain' : 'delivery_failed' }, { status: result.outcome === 'uncertain' ? 409 : 502 });
  let historySynced = true;
  try { await logWhatsAppMessage({ phone, source: 'human_reply', body: renderInboxTemplate(template, body.values), waMessageId: result.waMessageId }); }
  catch { historySynced = false; await reportBotIncident('processing_failed').catch(() => false); }
  return NextResponse.json({ data: { ok:true, historySynced, messageId:result.waMessageId } }, { headers:noStore });
}
