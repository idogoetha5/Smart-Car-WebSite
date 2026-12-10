import type { Vehicle } from '@/types';
import { getSeasonalPriceRange, rentalDurationDiscount, type PricingConfig } from '@/lib/seasonal';

export const GUIDE_DURATIONS = [1, 7, 30] as const;

export function guideReturnDate(pickup: string, days: number): string {
  const date = new Date(pickup);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The same rental-period price and duration discount as the booking endpoint,
 * not a catalogue starting price or a monthly leasing payment. */
export function guideRentalTotal(vehicle: Vehicle, config: PricingConfig, pickup: string, days: number): number {
  const { subtotal } = getSeasonalPriceRange(vehicle, config, new Date(pickup), new Date(guideReturnDate(pickup, days)));
  const discountPercent = days >= 60 ? 15 : days >= 30 ? 10 : days >= 14 ? 7 : 0;
  return subtotal - rentalDurationDiscount(vehicle, subtotal, days, discountPercent);
}

const GROUPS = [
  { id: 'small', he: 'רכב קטן', en: 'Small car', match: (v: Vehicle) => ['MINI', 'ECONOMY', 'COMPACT', 'ECONOMY_COMPACT'].includes(v.category) },
  { id: 'family', he: 'משפחתי', en: 'Family car', match: (v: Vehicle) => v.category === 'SEDAN' && v.seats === 5 },
  { id: 'large', he: '7–8+ מקומות', en: '7–8+ seats', match: (v: Vehicle) => v.seats >= 7 && v.category !== 'COMMERCIAL' },
  { id: 'commercial', he: 'מסחרי', en: 'Commercial', match: (v: Vehicle) => v.category === 'COMMERCIAL' },
] as const;

export function guidePriceExamples(fleet: readonly Vehicle[], config: PricingConfig, pickup: string) {
  return GROUPS.flatMap(group => {
    const candidates = fleet.filter(v => v.isAvailable && v.make && v.model && Number.isFinite(v.pricePerDay) && v.pricePerDay > 0 && group.match(v))
      .map(vehicle => ({ vehicle, totals: GUIDE_DURATIONS.map(days => guideRentalTotal(vehicle, config, pickup, days)) }))
      .filter(row => row.totals.every(total => Number.isFinite(total) && total > 0))
      .sort((a, b) => a.totals[0] - b.totals[0] || a.vehicle.id.localeCompare(b.vehicle.id));
    return candidates[0] ? [{ id: group.id, he: group.he, en: group.en, ...candidates[0] }] : [];
  });
}
