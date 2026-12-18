import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Vehicle } from '@/types';
import { rentalSearchCriteria } from '@/lib/rental-search';

const state = vi.hoisted(() => ({ locale: 'he', fetchFleet: vi.fn(), swr: vi.fn() }));
vi.mock('@/lib/rental-page-data', () => ({ getRentalPageVehicles: state.fetchFleet }));
vi.mock('next-intl/server', () => ({ setRequestLocale: vi.fn(), getTranslations: async () => () => 'השכרת רכב' }));
vi.mock('next-intl', () => ({ useLocale: () => state.locale, useTranslations: () => (key: string) => key }));
vi.mock('@/hooks/usePricingConfig', () => ({ usePricingConfig: () => ({ config: { seasons: [], overrides: [] }, isLoading: false }) }));
vi.mock('swr', () => ({ default: state.swr }));

import CatalogResults from '@/app/[locale]/catalog/CatalogResults';
import RentalPage from '@/app/[locale]/rental/page';
import { useVehicles } from '@/hooks/useVehicles';
import VehicleCard from '@/components/catalog/VehicleCard';

const car = (id: string, model: string, category: Vehicle['category']): Vehicle => ({
  id, make: 'Toyota', model, year: 2026, category, seats: 5, doors: 4,
  transmission: 'AUTOMATIC', fuelType: 'GASOLINE', pricePerDay: 300,
  pricePerMonth: 4000, depositAmount: 1000, imageUrls: [], features: [],
  isAvailable: true, isFeatured: false, totalUnits: 1, createdAt: '', updatedAt: '',
});
const fleet = [car('corolla-white', 'Corolla Touring', 'SEDAN'), car('corolla-gray', 'Corolla Touring', 'SEDAN'), car('van', 'Proace', 'VAN')];

beforeEach(() => {
  state.locale = 'he';
  state.fetchFleet.mockReset().mockResolvedValue(fleet);
  state.swr.mockReset().mockImplementation((_key, _fetcher, options) => ({ data: options?.fallbackData, isLoading: true, mutate: vi.fn() }));
});

describe('server-seeded rental discovery without changing dated pricing', () => {
  it.each(['he', 'en'])('keeps a single full-card rental link separate from gallery controls in %s', locale => {
    state.locale = locale;
    const vehicle = { ...fleet[0], imageUrls: ['/a.jpg', '/b.jpg'] };
    const html = renderToStaticMarkup(createElement(VehicleCard, { vehicle }));
    expect(html).toContain('group relative isolate');
    expect(html.match(/<a /g)).toHaveLength(1);
    const link = html.match(/<a [^>]*>[\s\S]*?<\/a>/)?.[0] ?? '';
    expect(link).toContain(`href="/${locale}/rental/toyota-corolla-touring"`);
    expect(link).toContain('aria-label="book_now – Toyota Corolla Touring"');
    expect(link).toContain('absolute inset-0 z-[1]');
    expect(link).not.toContain('<button');
    expect(html.match(/<button /g)).toHaveLength(4);
    expect(html.match(/pointer-events-auto w-6/g)).toHaveLength(2);
  });
  it.each(['he', 'en'])('keeps canonical model links after card grouping in %s', async locale => {
    state.locale = locale;
    const newest = { ...fleet[0], id: 'newer', createdAt: '2026-10-24' };
    const oldest = { ...fleet[0], id: 'older', createdAt: '2026-01-01' };
    const listings = [newest, oldest];
    state.fetchFleet.mockResolvedValue(listings);
    const rental = await RentalPage({ params: Promise.resolve({ locale }) });
    const catalog = createElement(CatalogResults, { initialVehicles: listings });
    for (const page of [rental, catalog]) {
      const html = renderToStaticMarkup(page);
      expect(html).toContain(`href="/${locale}/rental/toyota-corolla-touring"`);
      expect(html).not.toContain(`href="/${locale}/rental/toyota-corolla-touring-2"`);
    }
  });
  it('aligns undated discovery with the canonical but keeps dated booking IDs and both locations', () => {
    const newer = { ...fleet[0], id: 'newer', createdAt: '2026-10-24' };
    const older = { ...fleet[0], id: 'older', createdAt: '2026-01-01' };
    const props = { vehicle: newer, variants: [newer, older] };
    const discovery = renderToStaticMarkup(createElement(VehicleCard, props));
    expect(discovery).toContain('/he/rental/toyota-corolla-touring');
    const dated = renderToStaticMarkup(createElement(VehicleCard, {
      ...props, pickupDate: '2026-12-20', returnDate: '2026-12-23',
      pickupLocation: 'airport', returnLocation: 'telaviv',
    }));
    expect(dated).toContain('/he/rental/toyota-corolla-touring-2?pickup=2026-12-20');
    expect(dated).toContain('return=2026-12-23');
    expect(dated).toContain('pickupLocation=airport');
    expect(dated).toContain('returnLocation=telaviv');
  });
  it('renders model links in initial undated HTML, deduplicated as before', async () => {
    const html = renderToStaticMarkup(await RentalPage({ params: Promise.resolve({ locale: 'he' }), searchParams: Promise.resolve({}) }));
    expect(html).toContain('/he/rental/toyota-corolla-touring');
    expect(html).toContain('/he/rental/toyota-proace');
    expect(html).not.toContain('/he/rental/toyota-corolla-touring-2');
    expect(html).toContain('2');
    expect(state.fetchFleet).toHaveBeenCalledOnce();
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain('<h1 class="text-4xl font-black text-gray-900 mb-3">השכרת רכב בישראל</h1>');
    expect(html).toContain('שלחו בקשת השכרה');
  });
  it('honours a seats deep link without choosing a different capacity', async () => {
    state.fetchFleet.mockResolvedValue([{...fleet[0],seats:5},{...fleet[2],seats:8}]);
    const html = renderToStaticMarkup(await RentalPage({ params: Promise.resolve({ locale: 'he' }), searchParams: Promise.resolve({ seats: '8' }) }));
    expect(html).toContain('/he/rental/toyota-proace');
    expect(html).not.toContain('/he/rental/toyota-corolla-touring');
    expect(rentalSearchCriteria({ seats:'999' }).seats).toBe('');
  });
  it('honours the existing commercial category link in server-rendered cards', async () => {
    const html = renderToStaticMarkup(await RentalPage({ params: Promise.resolve({ locale: 'he' }), searchParams: Promise.resolve({ category: 'VAN' }) }));
    expect(html).toContain('/he/rental/toyota-proace');
    expect(html).not.toContain('/he/rental/toyota-corolla-touring');
    expect(html).toContain('min-h-12');
    expect(html).toContain('aria-pressed="true"');
  });
  it('leaves dated results on the existing client fetch path, not an assumed seasonal quote', async () => {
    const html = renderToStaticMarkup(await RentalPage({ params: Promise.resolve({ locale: 'he' }), searchParams: Promise.resolve({ pickup: '2026-12-20', return: '2026-12-23', pickupLocation: 'airport', returnLocation: 'telaviv' }) }));
    expect(state.fetchFleet).not.toHaveBeenCalled();
    expect(html).not.toContain('/he/rental/toyota-corolla-touring');
    expect(html).not.toContain('/he/rental/toyota-proace');
  });
  it('keeps browser recovery available if the server fleet read fails', async () => {
    state.fetchFleet.mockRejectedValue(new Error('fixture failure'));
    const html = renderToStaticMarkup(await RentalPage({ params: Promise.resolve({ locale: 'he' }) }));
    expect(html).toContain('<h1');
    expect(html).not.toContain('/he/rental/toyota-corolla-touring');
    expect(state.swr).toHaveBeenCalledWith('/api/vehicles?available=true', expect.any(Function), undefined);
  });
  it('does not show a loading skeleton over valid seed data, while SWR still revalidates', () => {
    let result: ReturnType<typeof useVehicles> | undefined;
    function Probe() { result = useVehicles({ isAvailable: true }, fleet); return null; }
    renderToStaticMarkup(createElement(Probe));
    expect(result?.vehicles).toEqual(fleet);
    expect(result?.isLoading).toBe(false);
    const options = state.swr.mock.calls[0][2];
    expect(options).toEqual({ fallbackData: fleet });
    expect(options).not.toHaveProperty('revalidateOnMount', false);
  });
  it('preserves unseeded hook behaviour for other pages', () => {
    let result: ReturnType<typeof useVehicles> | undefined;
    function Probe() { result = useVehicles({ isAvailable: true }); return null; }
    renderToStaticMarkup(createElement(Probe));
    expect(result?.isLoading).toBe(true);
    expect(state.swr.mock.calls[0][2]).toBeUndefined();
  });
});

describe('rental URL criteria preserve existing locations and validate category', () => {
  it('preserves dates and both distinct locations', () => {
    expect(rentalSearchCriteria({ pickup: '2026-12-20', return: '2026-12-23', location: 'legacy', pickupLocation: 'airport', returnLocation: 'telaviv', category: 'VAN' })).toEqual({ pickupDate: '2026-12-20', returnDate: '2026-12-23', location: 'legacy', pickupLocation: 'airport', returnLocation: 'telaviv', category: 'VAN', seats: '' });
  });
  it('preserves the old single-location fallback and first query value', () => {
    expect(rentalSearchCriteria({ location: ['כתובת אחרת', 'ignored'] })).toMatchObject({ location: 'כתובת אחרת', pickupLocation: 'כתובת אחרת', returnLocation: 'כתובת אחרת' });
  });
  it.each(['ALL', 'UNKNOWN', '<script>', 'van'])('ignores unsupported category %s', category => {
    expect(rentalSearchCriteria({ category }).category).toBe('');
  });
  it.each(['VAN', 'COMMERCIAL', 'ECONOMY_COMPACT', 'LUXURY'])('retains supported category %s', category => {
    expect(rentalSearchCriteria({ category }).category).toBe(category);
  });
});
