/** Rental days are 24-hour billing periods in Israel local calendar time.
 * A fraction of a period is billed as another day. Compute against civil
 * dates/times so the browser's timezone and daylight-saving transitions
 * cannot change a quote (same pickup/return clock time = whole days).
 */
export const DEFAULT_RENTAL_TIME = '09:00';
export const RENTAL_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function civilMinutes(date: string, time: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !RENTAL_TIME_PATTERN.test(time)) return null;
  const parsed = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return parsed.getTime() / 60_000 + hours * 60 + minutes;
}

/** Returns zero for an invalid or non-positive interval. */
export function rentalBillableDays(
  pickupDate: string, returnDate: string,
  pickupTime = DEFAULT_RENTAL_TIME, returnTime = DEFAULT_RENTAL_TIME,
): number {
  const start = civilMinutes(pickupDate, pickupTime);
  const end = civilMinutes(returnDate, returnTime);
  if (start === null || end === null || end <= start) return 0;
  return Math.ceil((end - start) / 1440);
}
