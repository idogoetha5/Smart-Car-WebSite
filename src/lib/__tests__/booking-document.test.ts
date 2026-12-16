import { describe, expect, it } from 'vitest';
import { bookingDocumentData, type BookingDocumentSource } from '@/lib/booking-document';
import { bookingDocumentHref } from '@/lib/admin-bookings';
import { calculateRentalQuoteTotals } from '@/lib/rental-quote';
import { rentalQuoteEmailContent } from '@/lib/rental-quote-email';

const booking: BookingDocumentSource = { id: 'test-booking', customer_name: 'Synthetic Customer', customer_phone: '0501234567', customer_email: 'synthetic@example.test', pickup_date: '2026-12-10', dropoff_date: '2026-12-13', pickup_time: '11:00:00', return_time: '11:00:00', pickup_location: 'herzliya', dropoff_location: 'airport', total_days: 3, total_price: 1455, price_per_day: 485, consent_locale: 'he', vehicle: { make: 'Jaecoo', model: '7', year: 2026, category: 'SUV' } };

describe('booking document from saved record', () => {
  it('prefills every saved field and exact total, without delivery or current inventory repricing', () => {
    const d = bookingDocumentData(booking, 'confirmation', '2026-12-10');
    expect(d).toMatchObject({ documentMode: 'confirmation', customerName: 'Synthetic Customer', customerPhone: '0501234567', customerEmail: 'synthetic@example.test', pickupDate: '2026-12-10', returnDate: '2026-12-13', pickupTime: '11:00', returnTime: '11:00', vehicles: [{ name: 'Jaecoo 7', year: '', dailyPrice: 485, quantity: 1 }], deliveryFee: 0, insuranceCoverage: 'כיסוי ביטוחי בסיסי בהתאם לתנאי ההשכרה' });
    expect(calculateRentalQuoteTotals(d).total).toBe(1455);
    expect(d.pickupLocation).not.toBe('herzliya');
    expect(d.returnLocation).not.toBe('airport');
  });
  it('counts an extra partial day but never silently increases the saved total for older bookings', () => {
    const legacy = bookingDocumentData({ ...booking, pickup_date:'2026-12-29', dropoff_date:'2026-12-31', pickup_time:'08:00:00', return_time:'18:00:00', total_days:2, total_price:970 }, 'confirmation');
    expect(calculateRentalQuoteTotals(legacy)).toMatchObject({ days:3 });
    expect(calculateRentalQuoteTotals(legacy).total).toBeCloseTo(970);
    expect(legacy.notes).toContain('הסכום הכולל השמור לא השתנה');
    const current = bookingDocumentData({ ...booking, pickup_date:'2026-12-29', dropoff_date:'2026-12-31', pickup_time:'08:00:00', return_time:'18:00:00', total_days:3, total_price:1455 }, 'confirmation');
    expect(calculateRentalQuoteTotals(current)).toMatchObject({ days:3, total:1455 });
    expect(current.vehicles[0].dailyPrice).toBe(485);
  });
  it('uses the original booked gallery image without changing the booked price', () => {
    const d = bookingDocumentData({ ...booking, vehicle_id: 'exact-variant', vehicle: { ...booking.vehicle, image_urls: ['', '/images/vehicle-gallery/jaecoo-7-2025-front-v2.webp'] } }, 'quote');
    expect(d.vehicles[0].imageUrl).toBe('https://www.smartcar.co.il/images/vehicle-gallery/jaecoo-7-2025-front-v2.webp');
    expect(calculateRentalQuoteTotals(d).total).toBe(1455);
  });
  it('prefills the recorded coverage in the document language without promising a full waiver or guessed deductible', () => {
    const basic = bookingDocumentData({...booking,consent_locale:'en'},'quote');
    expect(basic.insuranceCoverage).toBe('Basic insurance coverage subject to the rental terms');
    const added = bookingDocumentData({...booking,extras:['insurance'],total_price:1665},'confirmation');
    expect(added.insuranceCoverage).toContain('הפחתה או ביטול');
    expect(added.deductible).toBe('');
    expect(bookingDocumentData({...booking,consent_locale:'en',extras:['insurance']},'confirmation').insuranceCoverage).toContain('reduction or waiver');
    expect(calculateRentalQuoteTotals(added).total).toBe(1665);
  });
  it('reconciles matching extras; historical prices are not recalculated', () => {
    const current = bookingDocumentData({ ...booking, extras: ['insurance'], total_price: 1665 }, 'quote');
    expect(current.extras.find(e => e.id === 'insurance')?.price).toBe(70);
    expect(calculateRentalQuoteTotals(current).total).toBe(1665);
    const old = bookingDocumentData({ ...booking, extras: ['insurance', 'highway6'], total_price: 1600 }, 'quote');
    expect(calculateRentalQuoteTotals(old).total).toBeCloseTo(1600);
    expect(old.extras.filter(e => e.selected).map(e => e.price)).toEqual([0,0]);
    expect(old.notes).toContain('הסכום הכולל שנשמר');
  });
  it('never carries contact details in URL or chooses unrecorded times', () => {
    expect(bookingDocumentHref('he', booking.id, 'quote')).toBe('/he/admin/rental-quotes?bookingId=test-booking');
    expect(bookingDocumentHref('en', booking.id, 'confirmation')).toBe('/en/admin/booking-confirmations?bookingId=test-booking');
    const d = bookingDocumentData({ ...booking, pickup_time: null, total_price: null, consent_locale: 'en' }, 'quote');
    expect(d.pickupTime).toBe(''); expect(d.locale).toBe('en'); expect(d.notes).toContain('No saved total');
  });
  it('formats escaped localized email with the selected document type', () => {
    const d = bookingDocumentData({ ...booking, customer_name: '<test>', consent_locale: 'en' }, 'confirmation');
    const email = rentalQuoteEmailContent(d);
    expect(email.subject).toContain('Booking confirmation');
    expect(email.html).toContain('&lt;test&gt;'); expect(email.html).not.toContain('<test>');
    expect(rentalQuoteEmailContent({ ...d, locale: 'he', documentMode: 'quote' }).subject).toContain('הצעת מחיר');
  });
});
