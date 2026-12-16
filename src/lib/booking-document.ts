import { numericOrderReference } from '@/lib/order-reference';
import { BRANCHES } from '@/lib/branches';
import { addIsoDays, calculateRentalDays, isoToday, RENTAL_EXTRA_PRESETS, rentalQuoteNumber, rentalVehicleImageUrl, type RentalQuoteData, type RentalDocumentMode, type RentalQuoteExtra } from '@/lib/rental-quote';

export type BookingDocumentSource = {
  id: string; vehicle_id?: string | null; customer_name?: string | null; customer_email?: string | null; customer_phone?: string | null;
  pickup_date?: string | null; dropoff_date?: string | null; pickup_time?: string | null; return_time?: string | null;
  pickup_location?: string | null; dropoff_location?: string | null; total_price?: number | string | null;
  price_per_day?: number | string | null; total_days?: number | null; extras?: string[] | null; consent_locale?: string | null;
  vehicle?: { make?: string | null; model?: string | null; year?: number | null; category?: string | null; image_urls?: string[] | null } | null;
};

const amount = (value: number | string | null | undefined) => value == null || value === '' ? null : Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
const date = (value?: string | null) => /^\d{4}-\d{2}-\d{2}/.test(value ?? '') ? value!.slice(0, 10) : '';
const time = (value?: string | null) => /^\d{2}:\d{2}/.test(value ?? '') ? value!.slice(0, 5) : '';

/** Use only saved booking data, never today's vehicle price or today's historical addon prices. */
export function bookingDocumentData(b: BookingDocumentSource, mode: RentalDocumentMode, today = isoToday()): RentalQuoteData {
  const he = b.consent_locale !== 'en';
  const locale = he ? 'he' : 'en';
  const location = (value?: string | null) => {
    const raw = value?.trim() ?? '';
    const branch = BRANCHES.find(x => x.id === raw.toLowerCase());
    return branch ? (he ? branch.nameHe : branch.nameEn) : raw;
  };
  const pickupDate = date(b.pickup_date), returnDate = date(b.dropoff_date);
  const days = calculateRentalDays(pickupDate, returnDate, time(b.pickup_time), time(b.return_time));
  const total = amount(b.total_price), base = amount(b.price_per_day);
  const selected = [...new Set(Array.isArray(b.extras) ? b.extras : [])];
  // The site's rental terms include basic cover, and the booking form stores
  // the optional damage participation reduction/waiver as 'insurance'.
  // Never infer an exact excess amount or promise a complete waiver.
  const insuranceCoverage = selected.includes('insurance')
    ? (he ? 'כיסוי ביטוחי בסיסי ותוספת הפחתה או ביטול השתתפות בנזק, בהתאם לתנאי ההשכרה ולחריגים' : 'Basic cover plus damage participation reduction or waiver, subject to rental terms and exclusions')
    : (he ? 'כיסוי ביטוחי בסיסי בהתאם לתנאי ההשכרה' : 'Basic insurance coverage subject to the rental terms');
  const presets: RentalQuoteExtra[] = RENTAL_EXTRA_PRESETS.map(x => ({ ...x, selected: selected.includes(x.id) }));
  for (const id of selected.filter(x => !presets.some(e => e.id === x))) {
    presets.push({ id, labelHe: id === 'highway6' ? 'חבילת כביש 6 ומנהרות (מההזמנה)' : 'תוספת מההזמנה – לבדיקה', labelEn: id === 'highway6' ? 'Highway 6 and tunnels (from booking)' : 'Booking extra – review required', price: 0, billing: 'flat', quantity: 1, selected: true });
  }
  const exact = total !== null && base !== null && (!b.total_days || b.total_days === days) && selected.every(id => RENTAL_EXTRA_PRESETS.some(p => p.id === id)) && Math.abs(total - (base + presets.filter(e => e.selected).reduce((n,e) => n + e.price,0)) * days) < 0.01;
  // Historical add-on charges or duration discounts may differ. A saved total is
  // authoritative; if the breakdown is unknown show an inclusive rate, not fictitious extras.
  const bundled = total !== null && !exact && selected.length > 0;
  const dailyPrice = exact ? base! : total !== null ? total / days : base ?? 0;
  const extras = presets.map(e => bundled && e.selected ? { ...e, price: 0, billing: 'flat' as const, labelHe: `${e.labelHe} (כלול בסכום השמור)`, labelEn: `${e.labelEn} (included in saved total)` } : e);
  const sourceNote = he ? `מסמך עבור בקשת השכרה #${numericOrderReference(b.id)}.` : `Document for rental request #${numericOrderReference(b.id)}.`;
  const notes = [sourceNote, bundled ? (he ? 'מחיר יומי ממוצע משקף את הסכום הכולל שנשמר, כולל התוספות המסומנות.' : 'Average daily price reflects the saved total, including selected extras.') : '', b.total_days && b.total_days !== days ? (he ? 'משך ההשכרה מחושב לפי שעות האיסוף וההחזרה; הסכום הכולל השמור לא השתנה.' : 'Duration reflects the pickup and return times; the saved total remains unchanged.') : '', total === null ? (he ? 'לא נשמר סכום כולל; יש לאמת את המחיר לפני שליחה.' : 'No saved total; verify the price before sending.') : ''].filter(Boolean).join('\n');
  return {
    quoteNumber: rentalQuoteNumber(), date: today, validUntil: addIsoDays(today, 30), locale, documentMode: mode,
    customerName: b.customer_name ?? '', customerPhone: b.customer_phone ?? '', customerEmail: b.customer_email ?? '',
    pickupDate, returnDate, pickupTime: time(b.pickup_time), returnTime: time(b.return_time), pickupLocation: location(b.pickup_location), returnLocation: location(b.dropoff_location),
    vehicles: [{ name: [b.vehicle?.make, b.vehicle?.model].filter(Boolean).join(' '), year: '', category: b.vehicle?.category ?? '', imageUrl: (b.vehicle?.image_urls ?? []).map(rentalVehicleImageUrl).find(Boolean) ?? '', dailyPrice, quantity: 1 }],
    extras, deliveryFee: 0, discount: 0, vatMode: 'included',
    mileageAllowance: he ? 'לפי תקופת ההשכרה ותנאי ההצעה' : 'Based on the rental period and quotation terms', insuranceCoverage, deposit: he ? 'לפי קבוצת הרכב ותנאי ההשכרה' : 'Based on the vehicle group and rental terms', deductible: '', fuelPolicy: he ? 'החזרה עם אותה כמות דלק שהתקבלה' : 'Return with the same fuel level as received', notes,
  };
}
