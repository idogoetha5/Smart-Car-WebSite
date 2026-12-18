import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { Resend } from 'resend';
import { verifyAdminToken } from '@/lib/admin-auth';
import { OFFICE_EMAIL } from '@/lib/constants';
import { rentalDraftSchema } from '@/lib/quote-drafts';
import { validRentalQuoteData } from '@/lib/rental-quote-validation';
import { rentalQuoteValidityIsExpired } from '@/lib/quote-link';
import { renderRentalQuotePdf } from '@/lib/rental-quote-server';
import { logo_png } from '@/lib/quote-assets';
import { rentalQuoteEmailContent } from '@/lib/rental-quote-email';

export const runtime = 'nodejs';
export const maxDuration = 30;
const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  if (!await verifyAdminToken((await cookies()).get('admin_auth')?.value ?? '')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const parsed = rentalDraftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !validRentalQuoteData(parsed.data) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parsed.data.customerEmail.trim()) || parsed.data.customerEmail.length > 254 || (parsed.data.documentMode === 'quote' && rentalQuoteValidityIsExpired(parsed.data.validUntil))) return NextResponse.json({ error: 'יש לוודא את פרטי המסמך, כתובת המייל והתוקף לפני השליחה' }, { status: 400, headers });
  if (!process.env.RESEND_API_KEY) return NextResponse.json({ error: 'שירות המייל אינו זמין' }, { status: 503, headers });
  const data = parsed.data;
  try {
    const pdf = await renderRentalQuotePdf(data);
    const content = rentalQuoteEmailContent(data);
    const digest = createHash('sha256').update(JSON.stringify(data)).digest('hex');
    const { data: sent, error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: `SmartCar <${OFFICE_EMAIL}>`, to: data.customerEmail.trim(), replyTo: OFFICE_EMAIL,
      subject: content.subject, html: content.html, text: content.text,
      attachments: [{ content: Buffer.from(logo_png, 'base64'), filename: 'smartcar-logo.png', contentType: 'image/png', contentId: 'smartcar-logo' }, { content: pdf, filename: data.documentMode === 'confirmation' ? 'SmartCar_Booking_Confirmation.pdf' : 'SmartCar_Rental_Quote.pdf', contentType: 'application/pdf' }],
      tags: [{ name: 'category', value: 'rental-document' }],
    }, { idempotencyKey: `rental-document-${digest}` });
    if (error || !sent?.id) return NextResponse.json({ error: 'לא התקבל אישור שליחה מספק המייל' }, { status: 502, headers });
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return NextResponse.json({ error: 'יצירת המסמך או שליחת המייל נכשלה' }, { status: 500, headers });
  }
}
