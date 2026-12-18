import { describe, expect, it } from 'vitest';
import { vehicleHebrewName, vehicleSearchMetadata } from '@/lib/vehicle-search-metadata';
import type { Vehicle } from '@/types';

const vehicle = {
  id: 'vehicle-fixture', make: 'BMW', model: 'X2', year: 2026,
  seats: 5, transmission: 'AUTOMATIC', pricePerDay: 1060,
  displayPricePerDay: 850, minimumDailyPrice: 950,
  imageUrls: ['/images/vehicle-gallery/bmw-x2-gray-2026-front-v1.webp'],
} as Vehicle;

describe('vehicle search metadata covers empty and generic inventory descriptions', () => {
  for (const locale of ['he', 'en']) {
    it.each([undefined, '', ' ', 'Luxury sedan'])(`uses factual model-specific copy in ${locale} for %j`, description => {
      const metadata = vehicleSearchMetadata({ ...vehicle, descriptionHe: description, descriptionEn: description }, locale);
      expect(metadata.description).toContain('BMW X2');
      expect(metadata.description).toContain('5');
      expect(metadata.description).toContain(locale === 'he' ? 'אוטומטי' : 'automatic');
      expect(metadata.description).toContain(locale === 'he' ? 'מסירה עד הבית' : 'delivered');
      expect(metadata.description).not.toMatch(/1060|950|850|2026|Luxury sedan/);
      expect(metadata.title).toEqual({ absolute: locale === 'he' ? 'BMW X2 להשכרה | SmartCar' : 'BMW X2 Rental in Israel | SmartCar' });
      expect(metadata.alternates?.canonical).toBe(`/${locale}/rental/vehicle-fixture`);
      expect(metadata.openGraph?.description).toBe(metadata.description);
      expect(metadata.twitter?.description).toBe(metadata.description);
    });
    it(`does not mutate price or vehicle data in ${locale}`, () => {
      const before = JSON.stringify(vehicle);
      vehicleSearchMetadata(vehicle, locale);
      expect(JSON.stringify(vehicle)).toBe(before);
    });
  }
  it('keeps manual transmission and missing photos honest', () => {
    const metadata = vehicleSearchMetadata({ ...vehicle, transmission: 'MANUAL', imageUrls: [] }, 'en');
    expect(metadata.description).toContain('manual transmission');
    expect(metadata.openGraph?.images).toBeUndefined();
  });
  it('does not invent specifications for incomplete records', () => {
    expect(vehicleSearchMetadata({ id: 'incomplete' } as Vehicle, 'he')).toEqual({});
    const result = vehicleSearchMetadata({ id: 'incomplete', make: 'BMW', model: 'X2' } as Vehicle, 'en');
    expect(result.description).not.toMatch(/undefined|manual|automatic|seats/);
  });
  it('names the vehicle type and hybrid drive in the title', () => {
    const hybrid = { ...vehicle, make: 'Toyota', model: 'Yaris', category: 'ECONOMY', fuelType: 'HYBRID' } as Vehicle;
    expect(vehicleSearchMetadata(hybrid, 'he').title).toEqual({ absolute: 'Toyota Yaris להשכרה – רכב קטן היברידי | SmartCar' });
    expect(vehicleSearchMetadata(hybrid, 'en').title).toEqual({ absolute: 'Toyota Yaris Rental in Israel – Hybrid Small Car | SmartCar' });
    const seven = { ...vehicle, make: 'Chevrolet', model: 'Traverse', category: 'VAN', seats: 7, fuelType: 'GASOLINE' } as Vehicle;
    expect(vehicleSearchMetadata(seven, 'he').title).toEqual({ absolute: 'Chevrolet Traverse להשכרה – רכב 7 מקומות | SmartCar' });
  });
  it('never exposes a model year, even when another listed page has the same model', () => {
    const a = { ...vehicle, id: 'a', make: 'Mazda', model: '2', year: 2025, isAvailable: true } as Vehicle;
    const b = { ...a, id: 'b', year: 2024 } as Vehicle;
    expect(vehicleSearchMetadata(a, 'he', 'a', [a, b]).title).toEqual({ absolute: 'Mazda 2 להשכרה | SmartCar' });
    expect(vehicleSearchMetadata(a, 'he', 'a', [a]).title).toEqual({ absolute: 'Mazda 2 להשכרה | SmartCar' });
  });
});

describe('commercial search intent and fuel identity', () => {
  it('uses actual hybrid fuel rather than an electric category label', () => {
    const hybrid = { ...vehicle, make: 'Hyundai', model: 'Ioniq', category: 'ELECTRIC', fuelType: 'HYBRID' } as Vehicle;
    expect(vehicleSearchMetadata(hybrid, 'he').title).toEqual({ absolute: 'Hyundai Ioniq להשכרה – רכב היברידי | SmartCar' });
    expect(vehicleSearchMetadata(hybrid, 'en').title).toEqual({ absolute: 'Hyundai Ioniq Rental in Israel – Hybrid Car | SmartCar' });
  });
  it('adds Hebrew name for Sienna and preserves the English name in description', () => {
    const sienna = { ...vehicle, make: 'Toyota', model: 'Sienna', seats: 8, category: 'VAN' } as Vehicle;
    expect(vehicleSearchMetadata(sienna, 'he').title).toEqual({ absolute: 'טויוטה סיינה להשכרה – רכב 8 מקומות | SmartCar' });
    expect(vehicleSearchMetadata(sienna, 'he').description).toContain('Toyota Sienna');
    expect(vehicleSearchMetadata(sienna, 'en').title).toEqual({ absolute: 'Toyota Sienna Rental in Israel – 8-Seater | SmartCar' });
  });
});

describe('verified Hebrew aliases retain established titles and official names', () => {
  const aliases = [
    ['Toyota', 'Sienna', 'טויוטה סיינה'], ['Kia', 'Carnival', 'קיה קרניבל'],
    ['Toyota', 'Aygo X', 'טויוטה אייגו X'], ['Mitsubishi', 'Space Star', 'מיצובישי ספייס סטאר'],
    ['Kia', 'Picanto', 'קיה פיקנטו'], ['Hyundai', 'i10', 'יונדאי i10'],
    ['Kia', 'Rio', 'קיה ריו'], ['Dacia', 'Sandero', "דאצ'יה סנדרו"],
    ['Hyundai', 'i20', 'יונדאי i20'], ['Mazda', '2', 'מאזדה 2'],
    ['Toyota', 'Yaris', 'טויוטה יאריס'], ['Seat', 'Arona', 'סיאט ארונה'],
    ['Hyundai', 'Kona', 'יונדאי קונה'], ['Kia', 'Stonic', 'קיה סטוניק'],
    ['Chery', 'FX', "צ'רי FX"], ['Hyundai', 'Ioniq', 'יונדאי איוניק'],
    ['Nissan', 'Sentra', 'ניסאן סנטרה'], ['Toyota', 'Yaris Cross', 'טויוטה יאריס קרוס'],
    ['Toyota', 'Corolla', 'טויוטה קורולה'], ['Chery', 'Arrizo', "צ'רי אריזו"],
    ['Hyundai', 'Elantra', 'יונדאי אלנטרה'], ['Nissan', 'Juke', "ניסאן ג'וק"],
    ['Kia', 'Seltos', 'קיה סלטוס'], ['Citroen', 'Berlingo', 'סיטרואן ברלינגו'],
    ['Mazda', '3', 'מאזדה 3'], ['Chery', 'Tiggo 4 Pro', "צ'רי טיגו 4 פרו"],
    ['Nissan', 'Qashqai', 'ניסאן קשקאי'], ['Hyundai', 'Bayon', 'יונדאי באיון'],
    ['Xpeng', 'G3', 'אקספנג G3'], ['Renault', 'Koleos', 'רנו קולאוס'],
    ['Subaru', 'Crosstrek', 'סובארו קרוסטרק'], ['Jaecoo', '7', "ג'אקו 7"],
    ['Chery', 'Tiggo 7', "צ'רי טיגו 7"], ['Fiat', 'Doblo', 'פיאט דובלו'],
    ['Kia', 'Sportage', "קיה ספורטאז'"], ['Mitsubishi', 'Eclipse Cross', 'מיצובישי אקליפס קרוס'],
    ['Kia', 'Sorento', 'קיה סורנטו'], ['Chery', 'Tiggo 8', "צ'רי טיגו 8"],
    ['Chevrolet', 'Traverse', 'שברולט טראוורס'], ['BMW', 'X1', 'ב.מ.וו X1'],
    ['Audi', 'A3 Sportback', 'אודי A3 ספורטבק'], ['Audi', 'Q5', 'אודי Q5'], ['BMW', 'Series 5', 'ב.מ.וו סדרה 5'],
    ['BMW', 'Series 1', 'ב.מ.וו סדרה 1'], ['BMW', 'X2', 'ב.מ.וו X2'],
    ['Mercedes', 'C180', 'מרצדס C180'],
  ];

  it.each(aliases)('supports %s %s with Hebrew alias %s', (make, model, alias) => {
    const record = { ...vehicle, make, model };
    expect(vehicleHebrewName(record)).toBe(alias);
    const metadata = vehicleSearchMetadata(record, 'he');
    expect(metadata.description).toContain(alias);
    expect(metadata.description).toContain(`${make} ${model}`);
    const englishMetadata = vehicleSearchMetadata(record, 'en');
    expect(englishMetadata.description).toContain(`${make} ${model}`);
    expect(englishMetadata.description).not.toContain(alias);
    const existingTitleAlias = aliases.slice(0, 6).some(entry => entry[0] === make && entry[1] === model);
    expect(metadata.title).toEqual({ absolute: `${existingTitleAlias ? alias : `${make} ${model}`} להשכרה | SmartCar` });
    expect(englishMetadata.title).toEqual({ absolute: `${make} ${model} Rental in Israel | SmartCar` });
  });

  it('normalizes casing and incidental whitespace without guessing unverified models', () => {
    expect(vehicleHebrewName({ ...vehicle, make: '  Nissan ', model: ' QASHQAI  ' })).toBe('ניסאן קשקאי');
    expect(vehicleHebrewName({ ...vehicle, make: 'Chery', model: 'Tiggo  4 Pro' })).toBe("צ'רי טיגו 4 פרו");
    expect(vehicleHebrewName({ ...vehicle, make: 'Toyota', model: 'Unknown' })).toBeUndefined();
    expect(vehicleHebrewName({ id: 'invalid' } as Vehicle)).toBeUndefined();
  });
});

describe('two separately bookable Mazda 2 pages', () => {
  it.each(['he', 'en'])('keeps each %s link and describes the city guide only where it appears', locale => {
    const model = { ...vehicle, make: 'Mazda', model: '2' };
    const main = vehicleSearchMetadata(model, locale, 'mazda-2');
    const city = vehicleSearchMetadata(model, locale, 'mazda-2-alt');
    expect(city.alternates?.canonical).toBe(`/${locale}/rental/mazda-2-alt`);
    expect(city.title).not.toEqual(main.title);
    expect(city.description).not.toBe(main.description);
    expect(city.description).toContain(locale === 'he' ? 'מזוודות' : 'luggage');
    expect(city.openGraph?.title).toEqual((city.title as { absolute: string }).absolute);
    expect(city.twitter?.description).toBe(city.description);
    expect(vehicleSearchMetadata(vehicle, locale, 'mazda-2-alt').title).toEqual(vehicleSearchMetadata(vehicle, locale).title);
  });
});
