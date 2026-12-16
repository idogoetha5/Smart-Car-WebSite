import { describe, expect, it } from 'vitest';
import { rentalBillableDays } from '@/lib/rental-duration';
import { getSeasonalPriceRange } from '@/lib/seasonal';

describe('billable rental duration, including collection and return times', () => {
  it.each([
    ['2026-12-29','2026-12-31','08:00','18:00',3],
    ['2026-12-29','2026-12-31','08:00','08:00',2],
    ['2026-12-29','2026-12-31','08:00','07:59',2],
    ['2026-12-29','2026-12-31','08:00','08:01',3],
    ['2026-12-29','2026-12-29','08:00','18:00',1],
    ['2026-12-29','2026-12-30','08:00','08:01',2],
    ['2026-12-31','2027-01-01','08:00','08:00',1],
    ['2026-03-26','2026-03-28','09:00','09:00',2],
    ['2026-10-24','2026-10-26','09:00','09:00',2],
    ['2026-12-29','2026-12-29','08:00','08:00',0],
    ['2026-12-29','2026-12-29','18:00','08:00',0],
    ['2026-12-29','2026-12-31','25:00','08:00',0],
    ['2026-02-30','2026-03-02','08:00','08:00',0],
  ] as const)('%s to %s (%s–%s) = %i days', (start, end, pickup, returned, days) => {
    expect(rentalBillableDays(start, end, pickup, returned)).toBe(days);
  });
  it('includes the additional billable day in the appropriate season', () => {
    const vehicle = { id: 'test', pricePerDay: 200, minimumDailyPrice: 100 };
    const config = { seasons: [{ id: 'last-day', nameHe: 'בדיקה', nameEn: 'Test', startDate:'2026-12-31',endDate:'2026-12-31',recursAnnually:false,adjustmentPercent:0,fixedPrice:350,priority:1,isActive:true }],overrides:[] };
    const result = getSeasonalPriceRange(vehicle,config,new Date('2026-12-29'),new Date('2026-12-31'),{pickupTime:'08:00',returnTime:'18:00'});
    expect(result).toEqual({subtotal:750, days:3, avgPricePerDay:250, sameSeasonThroughout:false});
  });
});
