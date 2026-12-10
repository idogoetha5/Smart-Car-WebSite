import type { RentalQuoteData } from '@/lib/rental-quote';
import { OFFICE_EMAIL, OFFICE_PHONE } from '@/lib/constants';
const escape = (s: string) => s.replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]!));
export function rentalQuoteEmailContent(data: RentalQuoteData) {
  const he = data.locale === 'he', confirmation = data.documentMode === 'confirmation';
  const title = he ? (confirmation ? 'אישור הזמנה וסיכום עסקה' : 'הצעת מחיר להשכרת רכב') : (confirmation ? 'Booking confirmation and deal summary' : 'Car rental quotation');
  const subject = `SmartCar | ${title} #${data.quoteNumber.replace(/[\r\n]/g, '')}`;
  const greeting = he ? `שלום ${data.customerName},` : `Hello ${data.customerName},`;
  const intro = he ? `מצורף ${confirmation ? 'אישור ההזמנה וסיכום העסקה' : 'מסמך הצעת המחיר'} שהכנו עבורך. פרטי הרכב, המחיר והתנאים מופיעים בקובץ המצורף.` : `Please find your ${confirmation ? 'booking confirmation and deal summary' : 'rental quotation'} attached. The document contains the vehicle, price and terms.`;
  const footer = he ? 'נשמח לעמוד לרשותכם, צוות SmartCar' : 'We are happy to assist, SmartCar team';
  const text = [greeting, intro, footer, OFFICE_PHONE, OFFICE_EMAIL].join('\n\n');
  const html = `<html lang="${data.locale}" dir="${he ? 'rtl' : 'ltr'}"><body style="margin:0;background:#f4f7f6;color:#17312d;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:20px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#fff;border:1px solid #dde7e5;border-radius:16px;overflow:hidden"><tr><td style="background:#2d5f5f;color:white;padding:24px"><img src="cid:smartcar-logo" width="132" alt="SmartCar" style="display:block;height:auto;margin-bottom:12px"><strong style="font-size:20px">${escape(title)}</strong><div>#${escape(data.quoteNumber)}</div></td></tr><tr><td style="padding:24px;font-size:16px;line-height:1.7"><p>${escape(greeting)}</p><p>${escape(intro)}</p><p>${escape(footer)}</p><p dir="ltr">${escape(OFFICE_PHONE)} · ${escape(OFFICE_EMAIL)}</p></td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}
