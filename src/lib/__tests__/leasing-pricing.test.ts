import { describe, expect, it } from 'vitest';
import { calcLeasingPrice, calcMinLeasingPrice, LEASING_DURATION_DISCOUNT, LEASING_MILEAGE_MULTIPLIER, RENTAL_DAMAGE_WAIVER_DAILY_PRICE, BASE_PRICES } from '@/lib/pricing';
import { RENTAL_EXTRA_PRESETS } from '@/lib/rental-quote';

describe('December leasing rates', () => {
  const startingPrices = {
    MINI: 3000, ECONOMY: 3200, COMPACT: 3400, SEDAN: 3700,
    CROSSOVER: 4600, SUV: 5600, LUXURY: 7400, VAN: 4600,
    COMMERCIAL: 3900, ELECTRIC: 3700,
  };
  it.each(Object.entries(startingPrices))('%s starts at %i in cards and the calculator', (category, expected) => {
    expect(calcMinLeasingPrice(category)).toBe(expected);
    expect(calcLeasingPrice(category, '10000', 60)).toBe(expected);
    for (const mileage of Object.keys(LEASING_MILEAGE_MULTIPLIER)) {
      for (const duration of Object.keys(LEASING_DURATION_DISCOUNT)) {
        expect(calcLeasingPrice(category, mileage, Number(duration))).toBeGreaterThanOrEqual(expected);
      }
    }
  });
  it('preserves ordinary rental rates and applies the 70 ILS waiver to new office quotes', () => {
    expect(BASE_PRICES).toMatchObject({ MINI: 260, ECONOMY: 290, COMPACT: 370, SEDAN: 370, CROSSOVER: 460, SUV: 530, LUXURY: 530, VAN: 530, COMMERCIAL: 420, ELECTRIC: 370 });
    expect(RENTAL_DAMAGE_WAIVER_DAILY_PRICE).toBe(70);
    expect(RENTAL_EXTRA_PRESETS.find(extra => extra.id === 'insurance')?.price).toBe(70);
    expect(RENTAL_EXTRA_PRESETS.map(extra => extra.id)).not.toContain('highway6');
  });
});
