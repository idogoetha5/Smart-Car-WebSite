import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateAccidentReportHTML } from '@/lib/accident-report/pdf';
import type { StoredReport } from '@/lib/accident-report/schema';
import { T } from '@/components/accident-report/strings';
import { customerFormError, vehicleLabel } from '@/lib/customer-labels';
import { arrivedMessage, onTheWayMessage, returnReminderMessage, signedCopyMessage } from '@/lib/driver-on-the-way';
import { sendInspectionCustomerEmail, sendInspectionSignedCustomerEmail } from '@/lib/inspection-customer-email';
import { INSPECTION_DECLARATION } from '@/lib/inspection-declaration';
import { inspectionLocale, inspectionTypeLabel } from '@/lib/inspection-locale';
import { generateInspectionPdfHTML } from '@/lib/inspection-pdf';
import { buildQuoteEmailContent } from '@/lib/quote-email';

const send = vi.hoisted(() => vi.fn(async (mail: { html: string; text: string; subject: string }) => ({ error: null, mail })));
vi.mock('resend', () => ({ Resend: class { emails = { send }; } }));
afterEach(() => { vi.unstubAllEnvs(); send.mockClear(); });

describe('customer language', () => {
  it('defaults missing booking language to Hebrew and uses explicit English', () => {
    expect(inspectionLocale(null)).toBe('he');
    expect(inspectionLocale({ consent_locale: 'other' })).toBe('he');
    expect(inspectionLocale([{ consent_locale: 'en' }])).toBe('en');
    expect(inspectionLocale({ consent_locale: 'en' })).toBe('en');
  });

  it('translates known equipment and errors without exposing raw server errors', () => {
    expect(vehicleLabel('גג פנורמי', 'en')).toBe('Panoramic roof');
    expect(vehicleLabel('דלת הזזה', 'en')).toBe('Sliding door');
    expect(vehicleLabel('White', 'he')).toBe('לבן');
    expect(vehicleLabel('GASOLINE', 'he')).toBe('בנזין');
    expect(vehicleLabel('Bluetooth', 'he')).toBe('Bluetooth');
    expect(customerFormError(429, '', true)).toContain('יותר מדי');
    expect(customerFormError(400, 'מספר טלפון לא תקין', false)).toContain('phone');
    expect(customerFormError(500, 'DB failure', false)).not.toContain('DB');
  });

  for (const locale of ['en', 'he'] as const) {
    const en = locale === 'en';
    const lang = en ? 'lang="en" dir="ltr"' : 'lang="he" dir="rtl"';
    const check = (text: string) => expect(/[א-ת]/.test(text)).toBe(!en);
    it('matches quote email to PDF language ' + locale, () => {
      const mail = buildQuoteEmailContent({ language: locale, customerName: 'A & B', quoteNumber: 'T1',
        validUntil: '01.01.2027', officeEmail: 'test@example.com', officePhone: '' });
      expect(mail.html).toContain(lang);
      expect(mail.html).toContain('A &amp; B');
      expect(mail.text).toContain('01.01.2027');
      [mail.html, mail.subject, mail.text].forEach(check);
    });

    it('uses the form declaration and labels for accident reports ' + locale, () => {
      const report = { locale, submittedAt: '2026-12-01T23:00Z', photos: [], car: { plate: '1234567' },
        driver: { idType: 'passport', licenseExpiry: { d: '1', m: '1', y: '2030' } },
        accident: { date: '2026-12-01', roadType: 'straight' }, damage: { zones: ['front'] }, other: { involved: false },
      } as unknown as StoredReport;
      const html = generateAccidentReportHTML('T1', report, { photos: [], signature: '' });
      expect(html).toContain(lang);
      expect(html).toContain(T[locale].declaration);
      check(html);
    });

    for (const type of ['pickup', 'return'] as const) {
      const params = { locale, customerName: 'Alex Example', type, vehicleName: 'Test', pdfUrl: 'https://example.com/doc' };
      it('uses the requested language for driver messages ' + locale + type, () => {
        [arrivedMessage(params), onTheWayMessage(params), signedCopyMessage(params),
          returnReminderMessage({ ...params, dateLabel: '02/01' })].forEach(check);
        expect(signedCopyMessage(params)).toContain(params.pdfUrl);
      });
      it('localizes the signed inspection and checklist ' + locale + type, () => {
        const html = generateInspectionPdfHTML({ ...params, inspectionId: 'X', bookingId: 'X', bookingNumber: 'X',
          signedAt: '2026-12-01T23:00Z', signerIp: '', signatureDataUrl: '', videoSha256: '',
          fuelEighths: 4, licensePlate: '', odometerKm: 350, handoverOdometerKm: 300,
          declarationText: INSPECTION_DECLARATION[type][locale],
          damageMarks: [{ n: 1, view: 'front', kind: 'scratch', note: '<test>', x: 1, y: 1 }],
          checklist: [{ id: 'lights', value: 'ok' }] });
        expect(html).toContain(lang);
        expect(html).toContain(en ? 'Lights working' : 'פנסים ואורות תקינים');
        expect(html).toContain('&lt;test&gt;');
        check(html);
      });
      it('renders the request and signed receipt without sending mail ' + locale + type, async () => {
        vi.stubEnv('RESEND_API_KEY', 'fixture');
        const input = { ...params, inspectionId: 'X', toEmail: 'test@example.com', logoUrl: '',
          typeLabel: inspectionTypeLabel(type, locale), videoLink: type === 'pickup' ? 'https://example.com/video' : null };
        await sendInspectionCustomerEmail({ ...input, signLink: 'https://example.com/' + locale, damageCount: 1 });
        await sendInspectionSignedCustomerEmail({ ...input, pdfLink: params.pdfUrl, pdfBuffer: type === 'pickup' ? Buffer.from('test') : null });
        expect(send).toHaveBeenCalledTimes(2);
        for (const [mail] of send.mock.calls) {
          expect(mail.html).toContain(lang);
          [mail.html, mail.subject, mail.text].forEach(check);
        }
      });
    }
  }
});
