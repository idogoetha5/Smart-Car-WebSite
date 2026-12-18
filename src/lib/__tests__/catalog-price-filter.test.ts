import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Vehicle } from '@/types';

vi.mock('next-intl', () => ({ useLocale: () => 'he', useTranslations: () => (key: string) => key }));
vi.mock('@/hooks/usePricingConfig', () => ({ usePricingConfig: () => ({ config: { seasons: [], overrides: [] }, isLoading: false }) }));

import CatalogResults, { catalogPriceRange, filterCatalogVehicles } from '@/app/[locale]/catalog/CatalogResults';
import VehicleFiltersPanel from '@/components/catalog/VehicleFilters';

const car = (fields: Partial<Vehicle>): Vehicle => ({
  id: 'base', make: 'Toyota', model: 'Aygo X', year: 2026, category: 'MINI',
  seats: 5, doors: 4, transmission: 'AUTOMATIC', fuelType: 'GASOLINE',
  pricePerDay: 285, displayPricePerDay: null, pricePerMonth: 4000,
  depositAmount: 1000, imageUrls: [], features: [], isAvailable: true,
  isFeatured: false, totalUnits: 1, createdAt: '', updatedAt: '', ...fields,
});

const fleet = [
  car({ id: 'premium', make: 'BMW', model: 'X2', category: 'LUXURY', pricePerDay: 1060, displayPricePerDay: 850, minimumDailyPrice: 1000 }),
  car({ id: 'luxury', make: 'Mercedes', model: 'C180', category: 'LUXURY', pricePerDay: 800, displayPricePerDay: 1100 }),
  car({ id: 'aygo' }),
  car({ id: 'picanto', make: 'Kia', model: 'Picanto', pricePerDay: 270, displayPricePerDay: 255 }),
  car({ id: 'sienna', make: 'Toyota', model: 'Sienna', category: 'VAN', seats: 7, pricePerDay: 870 }),
];

describe('catalogue daily price filter uses the advertised price', () => {
  it('includes a vehicle whose booking base exceeds the cap but advertised price fits it', () => {
    const results = filterCatalogVehicles(fleet, { maxPricePerDay: 850 }, '');
    expect(results.map(v => v.id)).toEqual(['aygo', 'picanto', 'premium']);
  });

  it('excludes a vehicle whose base fits but advertised price exceeds the cap', () => {
    const results = filterCatalogVehicles(fleet, { maxPricePerDay: 1000 }, '');
    expect(results.map(v => v.id)).not.toContain('luxury');
    expect(results.map(v => v.id)).toContain('premium');
  });

  it('includes all results by default and at the advertised maximum', () => {
    expect(filterCatalogVehicles(fleet, {}, '')).toHaveLength(5);
    expect(filterCatalogVehicles(fleet, { maxPricePerDay: 1100 }, '')).toHaveLength(5);
  });

  it('uses the base price only when the advertised value is null or undefined', () => {
    const withUndefined = car({ id: 'rio', make: 'Kia', model: 'Rio', pricePerDay: 285, displayPricePerDay: undefined });
    expect(filterCatalogVehicles([fleet[2], withUndefined], { maxPricePerDay: 280 }, '')).toHaveLength(0);
    expect(filterCatalogVehicles([fleet[2], withUndefined], { maxPricePerDay: 285 }, '')).toHaveLength(2);
  });

  it('derives range from advertised fleet, rounds upwards and remains usable on empty/cheap fleets', () => {
    expect(catalogPriceRange(fleet)).toEqual({ min: 100, max: 1100, step: 5 });
    expect(catalogPriceRange([car({ pricePerDay: 2000, displayPricePerDay: 1352 })])).toEqual({ min: 100, max: 1355, step: 5 });
    expect(catalogPriceRange([])).toEqual({ min: 100, max: 1000, step: 5 });
    expect(catalogPriceRange([car({ displayPricePerDay: 80 })])).toEqual({ min: 80, max: 85, step: 5 });
    expect(catalogPriceRange([car({ displayPricePerDay: Number.NaN })])).toEqual({ min: 100, max: 1000, step: 5 });
  });

  it('renders the correct slider ceiling and current selection', () => {
    const props = { filters: {}, priceRange: catalogPriceRange(fleet), onChange: vi.fn() };
    const html = renderToStaticMarkup(createElement(VehicleFiltersPanel, props));
    expect(html).toContain('max="1100"');
    expect(html).toContain('step="5"');
    expect(html).toContain('value="1100"');
    expect(html).toContain('filter_price: ₪1100');
    const selected = renderToStaticMarkup(createElement(VehicleFiltersPanel, { ...props, filters: { maxPricePerDay: 850 } }));
    expect(selected).toContain('value="850"');
    expect(selected).toContain('filter_price: ₪850');
  });

  it('keeps initial model links and visual order from cheapest to most expensive', () => {
    const html = renderToStaticMarkup(createElement(CatalogResults, { initialVehicles: fleet }));
    const indexes = ['kia-picanto-2', 'toyota-aygo-x-2', 'bmw-x2-2', 'toyota-sienna-2', 'mercedes-c180-2'].map(id => html.indexOf(`href="/he/rental/${id}"`));
    expect(indexes.every(i => i >= 0)).toBe(true);
    expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
    expect(html).toContain('max="1100"');
  });

  it('preserves other filters and model deduplication', () => {
    const variants = [...fleet, { ...fleet[3], id: 'picanto-other' }];
    expect(filterCatalogVehicles(variants, {}, '')).toHaveLength(5);
    expect(filterCatalogVehicles(variants, { seats: 7, maxPricePerDay: 870 }, '').map(v => v.id)).toEqual(['sienna']);
    expect(filterCatalogVehicles(variants, { category: 'MINI', maxPricePerDay: 255 }, '').map(v => v.id)).toEqual(['picanto']);
  });
});

describe('catalogue search in Hebrew and English', () => {
  it.each(['טויוטה סיינה', 'סיינה', '  טויוטה  סיינה  ', 'טויוטה-סיינה', 'Toyota SIENNA', 'Sienna 2026'])('finds a known model by %s', query => {
    expect(filterCatalogVehicles(fleet, {}, query).map(v => v.id)).toEqual(['sienna']);
  });
  it('supports verified Hebrew model names in combination with price and seat filters', () => {
    expect(filterCatalogVehicles(fleet, { maxPricePerDay: 255 }, 'קיה פיקנטו').map(v => v.id)).toEqual(['picanto']);
    expect(filterCatalogVehicles(fleet, { maxPricePerDay: 250 }, 'פיקנטו')).toHaveLength(0);
    expect(filterCatalogVehicles(fleet, { seats: 5 }, 'טויוטה סיינה')).toHaveLength(0);
  });
  it('retains English search for an unknown model without inventing Hebrew names', () => {
    const unknown = car({ make: 'Example', model: 'NewModel' });
    expect(filterCatalogVehicles([unknown], {}, 'newmodel')).toEqual([unknown]);
    expect(filterCatalogVehicles([unknown], {}, 'טויוטה')).toHaveLength(0);
  });
});
