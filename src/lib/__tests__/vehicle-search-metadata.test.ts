import { describe, expect, it } from 'vitest';
import { vehicleSearchMetadata } from '@/lib/vehicle-search-metadata';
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
    expect(vehicleSearchMetadata(hybrid, 'en').title).toEqual({ absolute: 'Toyota Yaris Rental – Hybrid Small Car | SmartCar' });
    const seven = { ...vehicle, make: 'Chevrolet', model: 'Traverse', category: 'VAN', seats: 7, fuelType: 'GASOLINE' } as Vehicle;
    expect(vehicleSearchMetadata(seven, 'he').title).toEqual({ absolute: 'Chevrolet Traverse להשכרה – רכב 7 מקומות | SmartCar' });
  });
  it('adds the year only when another listed page has the same model in a different year', () => {
    const a = { ...vehicle, id: 'a', make: 'Mazda', model: '2', year: 2025, isAvailable: true } as Vehicle;
    const b = { ...a, id: 'b', year: 2024 } as Vehicle;
    expect(vehicleSearchMetadata(a, 'he', 'a', [a, b]).title).toEqual({ absolute: 'Mazda 2 2025 להשכרה | SmartCar' });
    expect(vehicleSearchMetadata(a, 'he', 'a', [a]).title).toEqual({ absolute: 'Mazda 2 להשכרה | SmartCar' });
  });
});

describe('commercial search intent and fuel identity', () => {
  it('uses actual hybrid fuel rather than an electric category label', () => {
    const hybrid = { ...vehicle, make: 'Hyundai', model: 'Ioniq', category: 'ELECTRIC', fuelType: 'HYBRID' } as Vehicle;
    expect(vehicleSearchMetadata(hybrid, 'he').title).toEqual({ absolute: 'Hyundai Ioniq להשכרה – רכב היברידי | SmartCar' });
    expect(vehicleSearchMetadata(hybrid, 'en').title).toEqual({ absolute: 'Hyundai Ioniq Rental – Hybrid Car | SmartCar' });
  });
  it('adds Hebrew name for Sienna and preserves the English name in description', () => {
    const sienna = { ...vehicle, make: 'Toyota', model: 'Sienna', seats: 8, category: 'VAN' } as Vehicle;
    expect(vehicleSearchMetadata(sienna, 'he').title).toEqual({ absolute: 'טויוטה סיינה להשכרה – רכב 8 מקומות | SmartCar' });
    expect(vehicleSearchMetadata(sienna, 'he').description).toContain('Toyota Sienna');
    expect(vehicleSearchMetadata(sienna, 'en').title).toEqual({ absolute: 'Toyota Sienna Rental – 8-Seater | SmartCar' });
  });
});
