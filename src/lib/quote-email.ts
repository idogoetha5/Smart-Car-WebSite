interface QuoteEmailContentInput {
  language?: 'he' | 'en';
  customerName: string;
  quoteNumber: string;
  validUntil: string;
  officePhone: string;
  officeEmail: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

export function buildQuoteEmailContent(input: QuoteEmailContentInput) {
  const customerName = input.customerName.trim();
  const quoteNumber = input.quoteNumber.trim();
  const validUntil = input.validUntil.trim();
  const officePhone = input.officePhone.trim();
  const officeEmail = input.officeEmail.trim();
  const en = input.language === 'en';
  const title = en ? 'Quote no.' : 'הצעת מחיר מס׳';
  const hello = en ? 'Hello' : 'שלום';
  const thanks = en ? 'Thank you for contacting SmartCar.' : 'תודה שפנית ל־SmartCar.';
  const intro = en ? 'Your personalised quote is attached. It includes the vehicle details, payments and applicable terms.' : 'מצורפת הצעת המחיר שהכנו עבורך בהתאם לפרטים שסוכמו. בקובץ המצורף מופיעים פרטי הרכב, התשלומים והתנאים הרלוונטיים.';
  const valid = en ? 'This quote is valid until' : 'ההצעה בתוקף עד';
  const help = en ? 'Please reply if you have any questions or would like to proceed.' : 'נשמח לעמוד לרשותך בכל שאלה ולסייע בהמשך התהליך.';
  const regards = en ? 'Kind regards,' : 'בברכה,';
  const team = en ? 'The SmartCar team' : 'צוות SmartCar';
  const subject = `SmartCar | ${title} ${quoteNumber}`;

  const text = [
    `${hello} ${customerName},`,
    '',
    thanks,
    '',
    intro,
    `${valid} ${validUntil}.`,
    '',
    help,
    '',
    regards,
    team,
    officePhone,
    officeEmail,
    en ? 'www.smartcar.co.il/en' : 'www.smartcar.co.il/he',
  ].join('\n');

  const safeCustomerName = escapeHtml(customerName);
  const safeQuoteNumber = escapeHtml(quoteNumber);
  const safeValidUntil = escapeHtml(validUntil);
  const safeOfficePhone = escapeHtml(officePhone);
  const safeOfficeEmail = escapeHtml(officeEmail);

  const html = `
<!doctype html>
<html lang="${en ? 'en' : 'he'}" dir="${en ? 'ltr' : 'rtl'}">
  <body style="margin:0;background:#f4f7f6;font-family:Arial,'Helvetica Neue',sans-serif;color:#17312d;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7f6;padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#ffffff;border:1px solid #dde7e5;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#2d5f5f;padding:24px 30px;color:#ffffff;">
                <img src="cid:smartcar-logo" alt="SmartCar" width="132" style="display:block;width:132px;height:auto;border:0;">
                <div style="margin-top:7px;font-size:14px;color:#dcebea;">${title} ${safeQuoteNumber}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:30px;font-size:16px;line-height:1.75;">
                <p style="margin:0 0 18px;">${hello} ${safeCustomerName},</p>
                <p style="margin:0 0 18px;">${thanks}</p>
                <p style="margin:0 0 18px;">${intro}</p>
                <p style="margin:0 0 18px;"><strong>${valid} ${safeValidUntil}.</strong></p>
                <p style="margin:0 0 24px;">${help}</p>
                <p style="margin:0;">${regards}<br><strong>${team}</strong></p>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 30px;background:#eef5f4;font-size:14px;line-height:1.8;color:#385853;">
                <span dir="ltr">${safeOfficePhone}</span>
                &nbsp;|&nbsp;
                <a href="mailto:${safeOfficeEmail}" style="color:#2d5f5f;text-decoration:none;">${safeOfficeEmail}</a>
                &nbsp;|&nbsp;
                <a href="https://www.smartcar.co.il/${en ? 'en' : 'he'}" style="color:#2d5f5f;text-decoration:none;">smartcar.co.il</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();

  return { subject, text, html };
}
