import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatLocationForCustomer } from '@/lib/location-display';
import {
  calculateRentalDays,
  calculateRentalQuoteTotals,
  generateRentalQuoteHTML,
  isoToday,
  normalizeWhatsAppPhone,
  rentalQuoteNumber,
  rentalVehicleImageUrl,
  rentalQuoteWhatsAppMessage,
  type RentalQuoteData,
} from '@/lib/rental-quote';
import { validRentalQuoteData } from '@/lib/rental-quote-validation';

const quote: RentalQuoteData = {
  quoteNumber: 'R123456',
  date: '2026-07-29',
  validUntil: '2026-08-05',
  locale: 'he',
  documentMode: 'quote',
  customerName: 'עידו גויטע',
  customerPhone: '050-123-4567',
  customerEmail: '',
  pickupDate: '2026-08-01',
  returnDate: '2026-08-04',
  pickupTime: '09:00',
  returnTime: '09:00',
  pickupLocation: 'הרצליה',
  returnLocation: 'תל אביב',
  vehicles: [
    {
      name: 'Toyota Aygo X',
      year: '2026',
      category: 'Mini',
      imageUrl: 'https://example.com/car.png',
      dailyPrice: 200,
      quantity: 2,
    },
  ],
  extras: [
    {
      id: 'driver',
      labelHe: 'נהג נוסף',
      labelEn: 'Additional driver',
      price: 25,
      billing: 'day',
      quantity: 1,
      selected: true,
    },
    {
      id: 'delivery',
      labelHe: 'מסירה',
      labelEn: 'Delivery',
      price: 100,
      billing: 'flat',
      quantity: 1,
      selected: true,
    },
  ],
  deliveryFee: 50,
  discount: 25,
  vatMode: 'excluded',
  mileageAllowance: '200 ק״מ ליום',
  insuranceCoverage: 'כיסוי ביטוחי מורחב',
  deposit: '₪2,000',
  deductible: '₪1,500',
  fuelPolicy: 'מלא־מלא',
  notes: 'נשמח לעמוד לרשותכם.',
};

describe('rental document vehicle image', () => {
  it('drops an image URL from a host other than the trusted Supabase bucket', () => {
    const html = generateRentalQuoteHTML(quote);
    expect(html).not.toContain('example.com');
    expect(html).toContain('car-fallback');
  });

  it('keeps an image from the trusted Supabase storage host', () => {
    const html = generateRentalQuoteHTML({
      ...quote,
      vehicles: [
        {
          ...quote.vehicles[0],
          imageUrl: 'https://iovpoxmdsgsstaduggvb.supabase.co/storage/v1/object/public/vehicles/car.png',
        },
      ],
    });
    expect(html).toContain('src="https://iovpoxmdsgsstaduggvb.supabase.co/storage/v1/object/public/vehicles/car.png"');
  });

  it('renders a published catalog gallery image in both preview and PDF HTML', () => {
    const path = '/images/vehicle-gallery/kia-picanto-2025-front-v2.webp';
    const absolute = 'https://www.smartcar.co.il' + path;
    expect(rentalVehicleImageUrl(path)).toBe(absolute);
    expect(rentalVehicleImageUrl(absolute)).toBe(absolute);
    expect(generateRentalQuoteHTML({ ...quote, vehicles: [{ ...quote.vehicles[0], imageUrl: path }] })).toContain(`src="${absolute}"`);
    for (const unsafe of ['https://example.com' + path, 'https://www.smartcar.co.il.evil.test' + path, '/images/vehicle-gallery/../private.png', 'https://www.smartcar.co.il/api/private', path + '?redirect=evil']) {
      expect(rentalVehicleImageUrl(unsafe)).toBe('');
    }
  });

  it('drops a non-image data URI and other unsafe schemes', () => {
    const html = generateRentalQuoteHTML({
      ...quote,
      vehicles: [{ ...quote.vehicles[0], imageUrl: 'javascript:alert(1)' }],
    });
    expect(html).not.toContain('javascript:');
    expect(html).toContain('car-fallback');
  });

  it('keeps a data:image URI as-is', () => {
    const dataUri = 'data:image/png;base64,iVBORw0KGgo=';
    const html = generateRentalQuoteHTML({
      ...quote,
      vehicles: [{ ...quote.vehicles[0], imageUrl: dataUri }],
    });
    expect(html).toContain(`src="${dataUri}"`);
  });
});

describe('rental quotation calculations', () => {
  it('counts rental days and never returns less than one day', () => {
    expect(calculateRentalDays('2026-08-01', '2026-08-04')).toBe(3);
    expect(calculateRentalDays('2026-08-01', '2026-08-01')).toBe(1);
  });

  it('includes a partial final day in the quote and daily extras', () => {
    const timed = { ...quote, pickupDate:'2026-12-29', returnDate:'2026-12-31', pickupTime:'08:00', returnTime:'18:00' };
    expect(calculateRentalQuoteTotals(timed)).toEqual(calculateRentalQuoteTotals(quote));
    expect(calculateRentalDays('2026-12-29','2026-12-31','08:00','08:00')).toBe(2);
    expect(validRentalQuoteData({ ...timed, returnDate:timed.pickupDate, returnTime:'07:00' })).toBe(false);
  });

  it('calculates vehicles, daily extras, flat extras, discount and VAT', () => {
    expect(calculateRentalQuoteTotals(quote)).toEqual({
      days: 3,
      vehicles: 1_200,
      extras: 175,
      subtotal: 1_400,
      vat: 252,
      total: 1_652,
    });
  });

  it('does not add VAT when the price already includes it', () => {
    const totals = calculateRentalQuoteTotals({
      ...quote,
      vatMode: 'included',
    });
    expect(totals.vat).toBe(0);
    expect(totals.total).toBe(1_400);
  });
});

describe('rental quotation customer delivery', () => {
  it('normalizes Israeli WhatsApp numbers', () => {
    expect(normalizeWhatsAppPhone('050-123-4567')).toBe('972501234567');
    expect(normalizeWhatsAppPhone('+972 50 123 4567')).toBe('972501234567');
    expect(normalizeWhatsAppPhone('123')).toBeNull();
  });

  it('capitalizes branch IDs and free-form English city names', () => {
    expect(formatLocationForCustomer('herzliya')).toBe('Herzliya');
    expect(formatLocationForCustomer('tel aviv airport')).toBe(
      'Tel Aviv Airport'
    );
  });

  it('renders the requested vehicle, logo and safely escapes customer text', () => {
    const html = generateRentalQuoteHTML({
      ...quote,
      customerName: '<script>alert(1)</script>',
    });
    expect(html).toContain('Toyota Aygo X');
    expect(html).toContain('SmartCar');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  it('renders a complete matching English quotation', () => {
    const html = generateRentalQuoteHTML({ ...quote, locale: 'en' });
    expect(html).toContain('Car Rental Quotation');
    expect(html).toContain('Pick-up');
    expect(html).toContain('Thank you for choosing SmartCar');
  });
});

describe('rental quotation insurance coverage', () => {
  it('prints the exact coverage the representative chose, in both languages', () => {
    const hebrew = generateRentalQuoteHTML({
      ...quote,
      insuranceCoverage: 'ביטול השתתפות עצמית',
    });
    expect(hebrew).toContain('כיסוי ביטוחי');
    expect(hebrew).toContain('ביטול השתתפות עצמית');

    const english = generateRentalQuoteHTML({
      ...quote,
      locale: 'en',
      insuranceCoverage: 'Deductible waiver',
    });
    expect(english).toContain('Insurance coverage');
    expect(english).toContain('Deductible waiver');
  });

  it('keeps free-form coverage text and escapes it', () => {
    const html = generateRentalQuoteHTML({
      ...quote,
      insuranceCoverage: 'מורחב + <נהג צעיר>',
    });
    expect(html).toContain('מורחב + &lt;נהג צעיר&gt;');
  });

  it('shows a dash rather than a vague default when the deductible is empty', () => {
    const html = generateRentalQuoteHTML({ ...quote, deductible: '' });
    expect(html).toContain('השתתפות עצמית');
    expect(html).not.toContain('לפי הכיסוי הביטוחי שנבחר');
  });
});

describe('rental quotation vehicle year and manual entry', () => {
  it('omits the model year even from an existing saved quote', () => {
    const withYear = generateRentalQuoteHTML(quote);
    expect(withYear).not.toContain('2026 · Mini');
    expect(withYear).toContain('Toyota Aygo X');

    const withoutYear = generateRentalQuoteHTML({
      ...quote,
      vehicles: [{ ...quote.vehicles[0], year: '' }],
    });
    expect(withoutYear).toContain('Toyota Aygo X');
    expect(withoutYear).toContain('Mini');
    expect(withoutYear).not.toContain('2026 · Mini');
    expect(withoutYear).not.toContain('>2026<');
  });

  it('does not display a manually overridden year', () => {
    const html = generateRentalQuoteHTML({
      ...quote,
      vehicles: [{ ...quote.vehicles[0], year: '2019' }],
    });
    expect(html).not.toContain('2019 · Mini');
    expect(html).toContain('Mini');
  });

  it('renders a vehicle typed by hand, with no year, category or photo', () => {
    const html = generateRentalQuoteHTML({
      ...quote,
      vehicles: [
        {
          name: 'Mercedes V-Class',
          year: '',
          category: '',
          imageUrl: '',
          dailyPrice: 900,
          quantity: 1,
        },
      ],
    });
    expect(html).toContain('Mercedes V-Class');
    // Falls back to the brand line and the placeholder car, never a blank card.
    expect(html).toContain('car-fallback');
    expect(html).toContain('SmartCar');
  });
});

describe('rental quotation number', () => {
  it('is six digits, no letters, spaces or dashes', () => {
    for (let attempt = 0; attempt < 500; attempt += 1) {
      expect(rentalQuoteNumber()).toMatch(/^\d{6}$/);
    }
  });

  it('never starts with a zero, so it reads as six digits everywhere', () => {
    for (let attempt = 0; attempt < 500; attempt += 1) {
      expect(rentalQuoteNumber().startsWith('0')).toBe(false);
    }
  });

  it('spreads across the range rather than following the clock', () => {
    const seen = new Set<string>();
    for (let attempt = 0; attempt < 200; attempt += 1) {
      seen.add(rentalQuoteNumber());
    }
    // The old clock-derived form returned the same value for every call in a
    // tight loop; a random six-digit number does not.
    expect(seen.size).toBeGreaterThan(180);
  });

  it('renders a digits-only number in the document and its filename path', () => {
    const number = rentalQuoteNumber();
    const html = generateRentalQuoteHTML({ ...quote, quoteNumber: number });
    expect(html).toContain(number);
    expect(html).not.toContain(`R${number}`);
  });
});

describe('isoToday', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('stays on the Israel calendar date after UTC midnight but before Israel midnight', () => {
    // 22:30 UTC = 01:30 IDT (UTC+3) the next day.
    vi.setSystemTime(new Date('2026-07-30T22:30:00Z'));
    expect(isoToday()).toBe('2026-07-31');
  });

  it('matches plain UTC once both calendars agree', () => {
    vi.setSystemTime(new Date('2026-07-30T10:00:00Z'));
    expect(isoToday()).toBe('2026-07-30');
  });

  // src/app/api/bookings/route.ts rejects a pickup date with
  // `pickupDate < isoToday()` — this is the exact comparison, reproduced
  // here rather than standing up a full mocked POST test for one line of
  // logic that already delegates entirely to the helper above.
  it("a booking for Israel's current calendar date is never rejected as 'in the past', even right after UTC midnight", () => {
    // 22:30 UTC = 01:30 IDT the next day — the exact window that used to
    // read as "yesterday" before isoToday() went Asia/Jerusalem-aware.
    vi.setSystemTime(new Date('2026-07-30T22:30:00Z'));
    const pickupDate = '2026-07-31'; // the customer picks today, Israel time
    expect(pickupDate < isoToday()).toBe(false);
  });

  it('a genuinely past pickup date is still rejected at the same moment', () => {
    vi.setSystemTime(new Date('2026-07-30T22:30:00Z'));
    const pickupDate = '2026-07-30'; // yesterday in Israel, even though UTC clock says the 30th
    expect(pickupDate < isoToday()).toBe(true);
  });
});

describe('rental document validity date', () => {
  it('states the exact validity date in the PDF, in both languages', () => {
    const hebrew = generateRentalQuoteHTML({
      ...quote,
      validUntil: '2026-08-29',
    });
    // Once in the header strip, once in the legal note.
    expect(hebrew.match(/29\.08\.2026/g)?.length).toBeGreaterThanOrEqual(2);
    expect(hebrew).toContain('הצעה זו בתוקף עד 29.08.2026.');

    const english = generateRentalQuoteHTML({
      ...quote,
      locale: 'en',
      validUntil: '2026-08-29',
    });
    expect(english).toContain('This quotation is valid until 29/08/2026.');
  });

  it('states it as the terms validity on a booking confirmation', () => {
    const hebrew = generateRentalQuoteHTML({
      ...quote,
      documentMode: 'confirmation',
      validUntil: '2026-08-29',
    });
    expect(hebrew).toContain('התנאים במסמך זה בתוקף עד 29.08.2026.');
    expect(hebrew).not.toContain('הצעה זו בתוקף עד');

    expect(
      generateRentalQuoteHTML({
        ...quote,
        locale: 'en',
        documentMode: 'confirmation',
        validUntil: '2026-08-29',
      })
    ).toContain('The terms in this document are valid until 29/08/2026.');
  });
});

describe('rental quotation WhatsApp message', () => {
  const link = 'https://smartcar.co.il/q/R912214-q1kx7zab-3f9k2m1x8q7wz0ab';

  it('uses the approved Hebrew wording with the real validity date', () => {
    const message = rentalQuoteWhatsAppMessage(
      { ...quote, validUntil: '2026-08-29' },
      link
    );

    expect(message).toBe(
      [
        'שלום עידו גויטע,',
        '',
        'הכנו עבורך את הצעת המחיר מספר R123456 להשכרת רכב מ־SmartCar.',
        '',
        'לצפייה ולהורדת הצעת המחיר:',
        link,
        '',
        'ההצעה והקישור תקפים עד לתאריך 29.08.2026. נשמח לעמוד לרשותך לכל שאלה.',
      ].join('\n')
    );
    // The customer never sees storage internals, and never a fixed week.
    expect(message).not.toContain('supabase');
    expect(message).not.toContain('token');
    expect(message).not.toContain('7 ימים');
  });

  it('uses the matching English wording', () => {
    const message = rentalQuoteWhatsAppMessage(
      { ...quote, locale: 'en', validUntil: '2026-08-29' },
      link
    );

    expect(message).toBe(
      [
        'Hello עידו גויטע,',
        '',
        'We have prepared your car rental quotation number R123456 from SmartCar.',
        '',
        'To view and download the quotation:',
        link,
        '',
        'The quotation and the link are valid until 29/08/2026. We will be happy to help with any questions.',
      ].join('\n')
    );
    expect(message).not.toContain('7 days');
  });

  it('names a booking confirmation as such in both languages', () => {
    const hebrew = rentalQuoteWhatsAppMessage(
      { ...quote, documentMode: 'confirmation', validUntil: '2026-08-29' },
      link
    );
    expect(hebrew).toContain(
      'הכנו עבורך את אישור ההזמנה וסיכום העסקה מספר R123456 להשכרת רכב מ־SmartCar.'
    );
    expect(hebrew).toContain('לצפייה ולהורדת אישור ההזמנה:');
    expect(hebrew).toContain('המסמך והקישור תקפים עד לתאריך 29.08.2026.');

    const english = rentalQuoteWhatsAppMessage(
      {
        ...quote,
        locale: 'en',
        documentMode: 'confirmation',
        validUntil: '2026-08-29',
      },
      link
    );
    expect(english).toContain(
      'We have prepared your car rental booking confirmation and deal summary number R123456 from SmartCar.'
    );
    expect(english).toContain(
      'This document and the link are valid until 29/08/2026.'
    );
  });

  it('carries the branded link and nothing else clickable', () => {
    const message = rentalQuoteWhatsAppMessage(quote, link);
    const urls = message.match(/https?:\/\/\S+/g) ?? [];
    expect(urls).toEqual([link]);
  });
});

describe('rental quotation request validation', () => {
  it('accepts a complete quotation and a complete confirmation', () => {
    expect(validRentalQuoteData(quote)).toBe(true);
    expect(
      validRentalQuoteData({ ...quote, documentMode: 'confirmation' })
    ).toBe(true);
  });

  it('rejects a request with no insurance coverage', () => {
    expect(validRentalQuoteData({ ...quote, insuranceCoverage: '' })).toBe(false);
    expect(validRentalQuoteData({ ...quote, insuranceCoverage: '   ' })).toBe(false);
    expect(
      validRentalQuoteData({ ...quote, insuranceCoverage: 'x'.repeat(241) })
    ).toBe(false);
  });

  it('rejects an unknown document mode', () => {
    expect(validRentalQuoteData({ ...quote, documentMode: 'invoice' })).toBe(false);
    const withoutMode: Record<string, unknown> = { ...quote };
    delete withoutMode.documentMode;
    expect(validRentalQuoteData(withoutMode)).toBe(false);
  });
});

describe('rental document mode', () => {
  it('renders a quotation with the not-a-booking disclaimer', () => {
    const hebrew = generateRentalQuoteHTML({ ...quote, documentMode: 'quote' });
    expect(hebrew).toContain('הצעת מחיר להשכרת רכב');
    expect(hebrew).toContain('אינה מהווה אישור הזמנה');
    expect(hebrew).not.toContain('אישור הזמנה וסיכום עסקה');

    const english = generateRentalQuoteHTML({
      ...quote,
      locale: 'en',
      documentMode: 'quote',
    });
    expect(english).toContain('Car Rental Quotation');
    expect(english).toContain('not a booking confirmation');
  });

  it('renders a booking confirmation without any quotation disclaimer', () => {
    const hebrew = generateRentalQuoteHTML({
      ...quote,
      documentMode: 'confirmation',
    });
    expect(hebrew).toContain('אישור הזמנה וסיכום עסקה');
    expect(hebrew).toContain(
      'מסמך זה מסכם את פרטי ההזמנה שאושרו מול נציג SmartCar.'
    );
    expect(hebrew).not.toContain('אינה מהווה אישור הזמנה');
    expect(hebrew).not.toContain('הצעת מחיר להשכרת רכב');

    const english = generateRentalQuoteHTML({
      ...quote,
      locale: 'en',
      documentMode: 'confirmation',
    });
    expect(english).toContain('Booking Confirmation and Deal Summary');
    expect(english).toContain(
      'This document summarizes the booking details approved with a SmartCar representative.'
    );
    expect(english).not.toContain('not a booking confirmation');
    expect(english).not.toContain('Car Rental Quotation');
  });

  it('keeps the same prices and vehicles in both modes', () => {
    const asQuote = calculateRentalQuoteTotals({
      ...quote,
      documentMode: 'quote',
    });
    const asConfirmation = calculateRentalQuoteTotals({
      ...quote,
      documentMode: 'confirmation',
    });
    expect(asConfirmation).toEqual(asQuote);
    expect(
      generateRentalQuoteHTML({ ...quote, documentMode: 'confirmation' })
    ).toContain('Toyota Aygo X');
  });
});
