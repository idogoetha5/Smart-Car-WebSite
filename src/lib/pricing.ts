// ─── Leasing calculator constants ──────────────────────────────────────────
// Shared by the advertised prices and the leasing inquiry calculator.
// December 2026: increase every advertised starting tier by ₪300.

export const LEASING_BASE_PRICE: Record<string, number> = {
  MINI:       3333,
  ECONOMY:    3556,
  COMPACT:    3778,
  SEDAN:      4111,
  CROSSOVER:  5111,
  SUV:        6222,
  LUXURY:     8222,
  VAN:        5111,
  COMMERCIAL: 4333,
  ELECTRIC:   4111,
};

export const LEASING_MILEAGE_MULTIPLIER: Record<string, number> = {
  '10000':   1.0,
  '15000':   1.08,
  '20000':   1.16,
  unlimited: 1.25,
};

export const LEASING_DURATION_DISCOUNT: Record<number, number> = {
  12: 1.15, 18: 1.1, 24: 1.05, 30: 1.02, 36: 1.0,
  42: 0.97, 48: 0.95, 54: 0.92, 60: 0.9,
};

export function calcLeasingPrice(category: string, mileage: string, duration: number): number {
  return Math.round(
    (LEASING_BASE_PRICE[category] ?? 3889) *
    (LEASING_MILEAGE_MULTIPLIER[mileage] ?? 1) *
    (LEASING_DURATION_DISCOUNT[duration] ?? 1)
  );
}

export const RENTAL_DAMAGE_WAIVER_DAILY_PRICE = 70;

/**
 * Returns the cheapest possible monthly leasing price for a vehicle category,
 * rounded UP to the nearest ₪100.
 * Cheapest config = lowest km (10,000) × longest contract (60 months).
 */
export function calcMinLeasingPrice(category: string): number {
  const base = LEASING_BASE_PRICE[category] ?? 3889;
  const minKmMultiplier = Math.min(...Object.values(LEASING_MILEAGE_MULTIPLIER));
  const maxDurationDiscount = Math.min(...Object.values(LEASING_DURATION_DISCOUNT));
  const raw = Math.round(base * minKmMultiplier * maxDurationDiscount);
  return Math.ceil(raw / 100) * 100;
}

// ─── Base price maps ───────────────────────────────────────────────────────

export type PricingCategoryKey =
  | 'MINI'
  | 'ECONOMY'
  | 'COMPACT'
  | 'SEDAN'
  | 'CROSSOVER'
  | 'SUV'
  | 'LUXURY'
  | 'VAN'
  | 'COMMERCIAL'
  | 'ELECTRIC';

export const BASE_PRICES: Record<PricingCategoryKey, number> = {
  MINI:       260,
  ECONOMY:    290,
  COMPACT:    370,
  SEDAN:      370,
  CROSSOVER:  460,
  SUV:        530,
  LUXURY:     530,
  VAN:        530,
  COMMERCIAL: 420,
  ELECTRIC:   370,
};

export const LEASING_PRICES: Record<PricingCategoryKey, number> = {
  MINI:       2940,
  ECONOMY:    3150,
  COMPACT:    3680,
  SEDAN:      3680,
  CROSSOVER:  4730,
  SUV:        7880,
  LUXURY:     7880,
  VAN:        7880,
  COMMERCIAL: 3990,
  ELECTRIC:   3680,
};

// ─── Seasonal surcharges ───────────────────────────────────────────────────

export const SEASONAL_SURCHARGES = {
  summer:  0.30, // July + August
  holiday: 0.20, // Jewish holidays
};

export const JEWISH_HOLIDAYS_2025_2029 = [
  { start: '2025-09-22', end: '2025-09-24' }, // Rosh Hashana
  { start: '2025-10-01', end: '2025-10-02' }, // Yom Kippur
  { start: '2025-10-06', end: '2025-10-13' }, // Sukkot
  { start: '2026-04-01', end: '2026-04-08' }, // Pesach
  { start: '2026-05-21', end: '2026-05-23' }, // Shavuot
  { start: '2027-04-21', end: '2027-04-28' }, // Passover
  { start: '2027-06-10', end: '2027-06-11' }, // Shavuot
  { start: '2027-10-01', end: '2027-10-21' }, // Rosh Hashana through Sukkot
  { start: '2028-04-10', end: '2028-04-17' }, // Passover
  { start: '2028-05-30', end: '2028-05-31' }, // Shavuot
  { start: '2028-09-20', end: '2028-10-11' }, // Rosh Hashana through Sukkot
  { start: '2029-03-30', end: '2029-04-06' }, // Passover
  { start: '2029-05-19', end: '2029-05-20' }, // Shavuot
  { start: '2029-09-09', end: '2029-09-30' }, // Rosh Hashana through Sukkot
];

// ─── Calculation functions ─────────────────────────────────────────────────

export function calculateDailyPrice(category: string, date: Date): number {
  const base = BASE_PRICES[category as PricingCategoryKey] ?? 350;
  const month = date.getMonth() + 1;

  if (month === 7 || month === 8) {
    return Math.round(base * (1 + SEASONAL_SURCHARGES.summer));
  }

  const dateStr = date.toISOString().split('T')[0];
  const isHoliday = JEWISH_HOLIDAYS_2025_2029.some(
    (h) => dateStr >= h.start && dateStr <= h.end
  );
  if (isHoliday) {
    return Math.round(base * (1 + SEASONAL_SURCHARGES.holiday));
  }

  return base;
}

export function calculateRentalTotal(
  category: string,
  startDate: Date,
  endDate: Date
): {
  pricePerDay: number;
  totalDays: number;
  discountPct: number;
  discount: number;
  subtotal: number;
  total: number;
  seasonal: string | null;
} {
  const totalDays = Math.max(
    1,
    Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
  );

  const pricePerDay = calculateDailyPrice(category, startDate);
  const subtotal = pricePerDay * totalDays;

  let discountPct = 0;
  if (totalDays >= 60) discountPct = 15;
  else if (totalDays >= 30) discountPct = 10;
  else if (totalDays >= 14) discountPct = 7;

  const discount = Math.round((subtotal * discountPct) / 100);
  const total = subtotal - discount;

  const month = startDate.getMonth() + 1;
  const seasonal = month === 7 || month === 8 ? 'קיץ +30%' : null;

  return { pricePerDay, totalDays, discountPct, discount, subtotal, total, seasonal };
}

/** Simplified calculator for the pricing page slider (no date → base price only). */
export function calculateByDays(
  category: string,
  days: number
): { gross: number; discountPct: number; discountAmount: number; net: number } {
  const pricePerDay = BASE_PRICES[category as PricingCategoryKey] ?? 350;
  const gross = pricePerDay * days;

  let discountPct = 0;
  if (days >= 60) discountPct = 15;
  else if (days >= 30) discountPct = 10;
  else if (days >= 14) discountPct = 7;

  const discountAmount = Math.round((gross * discountPct) / 100);
  const net = gross - discountAmount;
  return { gross, discountPct, discountAmount, net };
}

// ─── Pricing page display data ─────────────────────────────────────────────

export const CATEGORY_PRICING: Record<
  PricingCategoryKey,
  { pricePerDay: number; pricePerMonth: number; deposit: number }
> = {
  MINI:       { pricePerDay: 260, pricePerMonth: 2940, deposit: 800  },
  ECONOMY:    { pricePerDay: 290, pricePerMonth: 3150, deposit: 1000 },
  COMPACT:    { pricePerDay: 370, pricePerMonth: 3680, deposit: 1500 },
  SEDAN:      { pricePerDay: 370, pricePerMonth: 3680, deposit: 1500 },
  CROSSOVER:  { pricePerDay: 460, pricePerMonth: 4730, deposit: 1800 },
  SUV:        { pricePerDay: 530, pricePerMonth: 7880, deposit: 2000 },
  LUXURY:     { pricePerDay: 530, pricePerMonth: 7880, deposit: 3000 },
  VAN:        { pricePerDay: 530, pricePerMonth: 4730, deposit: 2500 },
  COMMERCIAL: { pricePerDay: 420,   pricePerMonth: 3990, deposit: 2000 },
  ELECTRIC:   { pricePerDay: 370, pricePerMonth: 3680, deposit: 2000 },
};

export interface DisplayCategory {
  key: PricingCategoryKey;
  labelHe: string;
  labelEn: string;
  examplesHe: string;
  examplesEn: string;
  seats: string;
}

export const DISPLAY_CATEGORIES: DisplayCategory[] = [
  {
    key: 'MINI',
    labelHe: 'מיני',
    labelEn: 'Mini',
    examplesHe: 'קיה פיקנטו, מיצובישי ספייסטאר, טויוטה אייגו',
    examplesEn: 'KIA Picanto, Mitsubishi Spacester, Toyota Aygo',
    seats: '4–5',
  },
  {
    key: 'ECONOMY',
    labelHe: 'כלכלה',
    labelEn: 'Economy',
    examplesHe: 'מאזדה 2, רנו קליאו, דאציה סנדרו, ניסאן מיקרה',
    examplesEn: 'Mazda 2, Renault Clio, Dacia Sandero, Nissan Micra',
    seats: '5',
  },
  {
    key: 'COMPACT',
    labelHe: 'קומפקטי',
    labelEn: 'Compact',
    examplesHe: 'טויוטה יאריס, ניסאן סנטרה, קיה ריו, הונדה סיטי',
    examplesEn: 'Toyota Yaris, Nissan Sentra, KIA Rio, Honda City',
    seats: '5',
  },
  {
    key: 'CROSSOVER',
    labelHe: 'קרוסאובר',
    labelEn: 'Crossover',
    examplesHe: "קיה ניירו, ניסאן ג'וק, צ'רי FX, MG ZS",
    examplesEn: "KIA Niro, Nissan Juke, Chery FX, MG ZS",
    seats: '5',
  },
  {
    key: 'SUV',
    labelHe: 'SUV',
    labelEn: 'SUV',
    examplesHe: "צ'רי טיגו 7, ניסאן קאשקאי, קיה ספורטאז'",
    examplesEn: 'Chery Tiggo 7, Nissan Qashqai, KIA Sportage',
    seats: '5–7',
  },
  {
    key: 'LUXURY',
    labelHe: 'יוקרה',
    labelEn: 'Luxury',
    examplesHe: 'BMW, מרצדס C 180, אאודי A3',
    examplesEn: 'BMW, Mercedes C 180, Audi A3',
    seats: '5',
  },
  {
    key: 'VAN',
    labelHe: 'ואן / מיניוואן',
    labelEn: 'Van / Minivan',
    examplesHe: "קיה קרנבל, שברולט טרברס, כרייזלר גרנד וויאז'ר",
    examplesEn: 'KIA Carnival, Chevrolet Traverse, Chrysler Grand Voyager',
    seats: '7–8',
  },
  {
    key: 'COMMERCIAL',
    labelHe: 'מסחרי',
    labelEn: 'Commercial',
    examplesHe: "סיטרואן ברלינגו, רנו קנגו, פיאט דובלו",
    examplesEn: 'Citroën Berlingo, Renault Kangoo, Fiat Doblo',
    seats: '2–5',
  },
];

export interface DurationDiscount {
  minDays: number;
  maxDays: number | null;
  discountPct: number;
  labelHe: string;
  labelEn: string;
}

export const DURATION_DISCOUNTS: DurationDiscount[] = [
  { minDays: 60, maxDays: null, discountPct: 15, labelHe: '60 ימים ומעלה', labelEn: '60+ days' },
  { minDays: 30, maxDays: 59,  discountPct: 10, labelHe: '30–59 ימים',    labelEn: '30–59 days' },
  { minDays: 14, maxDays: 29,  discountPct: 7,  labelHe: '14–29 ימים',    labelEn: '14–29 days' },
  { minDays: 1,  maxDays: 13,  discountPct: 0,  labelHe: '1–13 ימים',     labelEn: '1–13 days' },
];

export interface SeasonalRate {
  labelHe: string;
  labelEn: string;
  monthsHe: string;
  monthsEn: string;
  surcharge: number;
}

export const SEASONAL_RATES: SeasonalRate[] = [
  {
    labelHe: 'עונת קיץ',
    labelEn: 'Summer Season',
    monthsHe: 'יולי, אוגוסט',
    monthsEn: 'July, August',
    surcharge: 30,
  },
  {
    labelHe: 'חגים יהודיים',
    labelEn: 'Jewish Holidays',
    monthsHe: 'ראש השנה, יום כיפור, סוכות, פסח, שבועות',
    monthsEn: "Rosh Hashana, Yom Kippur, Sukkot, Pesach, Shavuot",
    surcharge: 20,
  },
  {
    labelHe: 'מחיר סטנדרטי',
    labelEn: 'Standard',
    monthsHe: 'שאר חודשי השנה',
    monthsEn: 'Rest of the year',
    surcharge: 0,
  },
];

/** @deprecated Use calculateByDays instead */
export function getDiscountPct(days: number): number {
  if (days >= 60) return 15;
  if (days >= 30) return 10;
  if (days >= 14) return 7;
  return 0;
}
