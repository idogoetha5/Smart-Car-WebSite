import { Resend } from 'resend';
import { OFFICE_EMAIL } from '@/lib/constants';

/**
 * "Please review and sign" email to the customer after a pickup/return
 * inspection: a link to the walk-around video plus a link to the signing
 * form. Sent via Resend (same verified sender as the office email) so it
 * doesn't depend on a separate EmailJS template being configured. The
 * caller falls back to the EmailJS outbox if this fails.
 */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface InspectionCustomerEmailParams {
  locale?: 'he' | 'en';
  inspectionId: string;
  toEmail: string;
  customerName: string;
  vehicleName: string;
  typeLabel: string;
  signLink: string;
  /** Null when the inspection was documented with the damage diagram instead of a video. */
  videoLink: string | null;
  damageCount: number;
  logoUrl: string;
}

export async function sendInspectionCustomerEmail(
  params: InspectionCustomerEmailParams
): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: 'Resend is not configured' };

  const en = params.locale === 'en';
  const name = escapeHtml(params.customerName || '');
  const vehicle = escapeHtml(params.vehicleName || '');
  const typeLabel = escapeHtml(params.typeLabel);

  const damageText =
    params.damageCount > 0 ? en ? `The diagram shows ${params.damageCount} existing damage entries with notes and photos.` : `סומנו ${params.damageCount} נזקים קיימים על שרטוט הרכב, עם הערות ותמונות.` : '';
  const intro = params.videoLink
    ? en ? `The video shows the exterior and interior, including the odometer and fuel gauge. ${damageText}` : `צילמנו סרטון סיור סביב הרכב ובתוכו, כולל קילומטראז' ומד הדלק. ${damageText}`
    : damageText || (en ? 'We photographed the car from all sides.' : 'תיעדנו את מצב הרכב בתמונות מכל הצדדים.');

  const html = `
  <div lang="${en ? 'en' : 'he'}" dir="${en ? 'ltr' : 'rtl'}" style="font-family:Arial,Tahoma,sans-serif;color:#0D2B2B;max-width:560px;margin:0 auto;">
    <div style="text-align:center;padding:16px 0;"><img src="${escapeHtml(params.logoUrl)}" alt="SmartCar" style="height:48px;"></div>
    <h2 style="margin:0 0 12px;">${en ? `Hello ${name},` : `שלום ${name},`}</h2>
    <p style="font-size:16px;line-height:1.6;">
      ${en ? `We completed the ${typeLabel} inspection for <strong>${vehicle}</strong>.` : `בוצעה בדיקת ${typeLabel} עבור הרכב <strong>${vehicle}</strong>.`}
      ${intro}
    </p>
    <p style="font-size:16px;line-height:1.6;">${en ? `Please review the details and sign the inspection form.` : `אנא עברו על הפרטים ואשרו בחתימה על טופס הבדיקה:`}</p>
    <p style="text-align:center;margin:24px 0;">
      <a href="${escapeHtml(params.signLink)}" style="display:inline-block;background:#E8743B;color:#fff;text-decoration:none;font-weight:700;font-size:17px;padding:14px 28px;border-radius:10px;">${params.videoLink ? (en ? 'Watch video and sign' : 'צפייה בסרטון וחתימה על הטופס') : (en ? 'Review and sign' : 'צפייה בפרטי הבדיקה וחתימה')}</a>
    </p>
    ${params.videoLink ? `<p style="text-align:center;margin:0 0 24px;"><a href="${escapeHtml(params.videoLink)}" style="color:#2D5F5F;font-weight:700;">${en ? `Watch the video` : `קישור ישיר לסרטון`}</a></p>` : ''}
    <p style="font-size:13px;color:#666;">${en ? `These personal links are valid for 30 days. Please reply with any questions.` : `הקישורים אישיים ותקפים ל-30 יום. לשאלות ניתן להשיב למייל זה.`}</p>
    <p style="font-size:13px;color:#666;">${en ? 'SmartCar — Car rental' : 'SmartCar — השכרת רכב'}</p>
  </div>`;

  const text = en
    ? `Hello ${params.customerName},\nWe completed the ${params.typeLabel} inspection for ${params.vehicleName}. ${intro}\nReview and sign: ${params.signLink}${params.videoLink ? `\nVideo: ${params.videoLink}` : ''}\nThese personal links are valid for 30 days.\nSmartCar`
    : `שלום ${params.customerName},\nבוצעה בדיקת ${params.typeLabel} עבור הרכב ${params.vehicleName}.\nצפייה בפרטי הבדיקה וחתימה: ${params.signLink}${params.videoLink ? `\nקישור ישיר לסרטון: ${params.videoLink}` : ''}\nSmartCar`;

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send(
      {
        from: `SmartCar <${OFFICE_EMAIL}>`,
        to: params.toEmail,
        replyTo: OFFICE_EMAIL,
        subject: en ? `SmartCar — ${params.typeLabel} inspection for signature` : `SmartCar — בדיקת ${params.typeLabel}: אישור וחתימה`,
        html,
        text,
        tags: [{ name: 'category', value: 'vehicle-inspection-customer' }],
      },
      { idempotencyKey: `vehicle-inspection-customer-${params.inspectionId}` }
    );
    if (error) {
      const message = `${error.name}: ${error.message}`;
      console.error('[inspection-customer-email] send failed for %s: %s', params.inspectionId, message);
      return { ok: false, error: message };
    }
    return { ok: true };
  } catch (err) {
    const message = (err as Error)?.message ?? String(err);
    console.error('[inspection-customer-email] send threw for %s: %s', params.inspectionId, message);
    return { ok: false, error: message };
  }
}

export interface InspectionSignedCustomerEmailParams {
  locale?: 'he' | 'en';
  inspectionId: string;
  toEmail: string;
  customerName: string;
  vehicleName: string;
  typeLabel: string;
  /** Null when the PDF could not be generated; the link below still works later. */
  pdfBuffer: Buffer | null;
  pdfLink: string;
  videoLink: string | null;
  logoUrl: string;
}

/**
 * "Thank you — here is your signed copy" email to the customer right after
 * signing, with the signed PDF attached. Sent via Resend like the sign
 * request above; the caller falls back to the EmailJS template if it fails.
 */
export async function sendInspectionSignedCustomerEmail(
  params: InspectionSignedCustomerEmailParams
): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: 'Resend is not configured' };

  const en = params.locale === 'en';
  const name = escapeHtml(params.customerName || '');
  const vehicle = escapeHtml(params.vehicleName || '');
  const typeLabel = escapeHtml(params.typeLabel);
  const attached = Boolean(params.pdfBuffer);

  const html = `
  <div lang="${en ? 'en' : 'he'}" dir="${en ? 'ltr' : 'rtl'}" style="font-family:Arial,Tahoma,sans-serif;color:#0D2B2B;max-width:560px;margin:0 auto;">
    <div style="text-align:center;padding:16px 0;"><img src="${escapeHtml(params.logoUrl)}" alt="SmartCar" style="height:48px;"></div>
    <h2 style="margin:0 0 12px;">${en ? `Thank you, ${name}.` : `תודה ${name},`}</h2>
    <p style="font-size:16px;line-height:1.6;">
      ${en ? `We received your signature for the ${typeLabel} inspection of <strong>${vehicle}</strong>.` : `החתימה על בדיקת ${typeLabel} עבור הרכב <strong>${vehicle}</strong> התקבלה בהצלחה.`}
      ${attached ? (en ? 'Your signed PDF is attached.' : 'העותק החתום מצורף למייל זה כקובץ PDF.') : (en ? 'Use the link below to access your signed copy.' : 'העותק החתום זמין בקישור למטה.')}
    </p>
    <p style="text-align:center;margin:24px 0;">
      <a href="${escapeHtml(params.pdfLink)}" style="display:inline-block;background:#E8743B;color:#fff;text-decoration:none;font-weight:700;font-size:17px;padding:14px 28px;border-radius:10px;">${en ? `Download signed copy` : `הורדת המסמך החתום`}</a>
    </p>
    ${params.videoLink ? `<p style="text-align:center;margin:0 0 24px;"><a href="${escapeHtml(params.videoLink)}" style="color:#2D5F5F;font-weight:700;">${en ? `Watch the inspection video` : `צפייה בסרטון הבדיקה`}</a></p>` : ''}
    <p style="font-size:13px;color:#666;">${en ? `These links are personal. Please reply with any questions.` : `הקישורים אישיים. לשאלות ניתן להשיב למייל זה.`}</p>
    <p style="font-size:13px;color:#666;">${en ? 'SmartCar — Car rental' : 'SmartCar — השכרת רכב'}</p>
  </div>`;

  const text = en
    ? `Thank you, ${params.customerName}.\nWe received your signature for the ${params.typeLabel} inspection of ${params.vehicleName}.\nSigned copy: ${params.pdfLink}${params.videoLink ? `\nVideo: ${params.videoLink}` : ''}\nSmartCar`
    : `תודה ${params.customerName},\nהחתימה על בדיקת ${params.typeLabel} עבור הרכב ${params.vehicleName} התקבלה.\nהמסמך החתום: ${params.pdfLink}${params.videoLink ? `\nסרטון הבדיקה: ${params.videoLink}` : ''}\nSmartCar`;

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send(
      {
        from: `SmartCar <${OFFICE_EMAIL}>`,
        to: params.toEmail,
        replyTo: OFFICE_EMAIL,
        subject: en ? `SmartCar — signed ${params.typeLabel} inspection` : `SmartCar — העותק החתום של בדיקת ${params.typeLabel}`,
        html,
        text,
        attachments: params.pdfBuffer
          ? [{ content: params.pdfBuffer, filename: 'SmartCar_Inspection_Signed.pdf', contentType: 'application/pdf' }]
          : [],
        tags: [{ name: 'category', value: 'vehicle-inspection-signed-customer' }],
      },
      { idempotencyKey: `vehicle-inspection-signed-customer-${params.inspectionId}` }
    );
    if (error) {
      const message = `${error.name}: ${error.message}`;
      console.error('[inspection-customer-email] signed copy failed for %s: %s', params.inspectionId, message);
      return { ok: false, error: message };
    }
    return { ok: true };
  } catch (err) {
    const message = (err as Error)?.message ?? String(err);
    console.error('[inspection-customer-email] signed copy threw for %s: %s', params.inspectionId, message);
    return { ok: false, error: message };
  }
}
