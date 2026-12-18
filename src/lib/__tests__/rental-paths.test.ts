import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Vehicle } from '@/types';
import { legacyRentalRedirect, legacyRentals, rentalPaths } from '@/lib/rental-paths';
import Detail, { generateMetadata } from '@/app/[locale]/rental/[id]/page';
import sitemap from '@/app/sitemap';

const mocks = vi.hoisted(() => ({ fleet: vi.fn(), lookup: vi.fn() }));
vi.mock('@/lib/db/vehicles', () => ({ getVehicleById: mocks.lookup }));
vi.mock('@/lib/rental-page-data', () => ({ getRentalPageVehicles: mocks.fleet }));
vi.mock('@/components/vehicle/VehicleGallery', () => ({ default: () => null }));
vi.mock('@/components/vehicle/BackToVehicles', () => ({ default: () => null }));
vi.mock('@/components/booking/BookingForm', () => ({
  default: ({ vehicle }: { vehicle: Vehicle }) => 'Booking for ' + vehicle.id,
}));

const car = (id: string, model: string, createdAt = '2026-01-01') => ({
  id, make: 'BMW', model, createdAt, updatedAt: createdAt, isAvailable: true,
  seats: 5, doors: 4, category: 'LUXURY', transmission: 'AUTOMATIC',
  fuelType: 'GASOLINE', pricePerDay: 1200, features: [], imageUrls: [],
} as unknown as Vehicle);

describe('model rental links', () => {
  it.each(['he', 'en'])('moves every listed %s URL in one hop without changing the query or vehicle', locale => {
    expect(legacyRentals.size).toBe(47);
    expect(new Set(legacyRentals.values()).size).toBe(47);
    const routes = rentalPaths([...legacyRentals].map(([id]) => car(id, 'Renamed')));
    for (const [id, name] of legacyRentals) {
      const old = new URL(`https://www.smartcar.co.il/${locale}/rental/${id}?pickup=2027-01-10&return=2027-01-14&pickupLocation=airport&returnLocation=telaviv&utm_content=a%20b&x=1&x=2`);
      const target = legacyRentalRedirect(old, 'GET')!;
      expect(target.pathname).toBe(`/${locale}/rental/${name}`);
      expect(target.origin).toBe(old.origin);
      expect(target.search).toBe(old.search);
      expect(legacyRentalRedirect(old, 'HEAD')?.href).toBe(target.href);
      expect(legacyRentalRedirect(old, 'POST')).toBeUndefined();
      expect(legacyRentalRedirect(target, 'GET')).toBeUndefined();
      expect(routes.idFor(name)).toBe(id);
      expect(routes.pathFor(id)).toBe(name);
    }
  });
  it('keeps real model names separate from suffixes and handles missing or unlisted IDs', () => {
    const fleet = [car('first', 'A & B'), car('second', 'A/B', '2026-02-01'), car('third', 'A-B 2')];
    for (const order of [fleet, [...fleet].reverse()]) {
      const routes = rentalPaths(order);
      expect(routes.pathFor('first')).toBe('bmw-a-b');
      expect(routes.pathFor('second')).toBe('bmw-a-b-3');
      expect(routes.pathFor('third')).toBe('bmw-a-b-2');
      for (const v of fleet) expect(routes.idFor(routes.pathFor(v.id))).toBe(v.id);
      expect(routes.idFor('unknown')).toBe('unknown');
      expect(routes.idFor('first')).toBe('first');
    }
  });
  it.each(['he', 'en'])('aligns %s HTML, metadata, schema, alternate languages, sitemap and booking', async locale => {
    const vehicle = car('cde287c1ebed64c0d9995bf7c1898c6ae', 'Series 1');
    mocks.fleet.mockResolvedValue([vehicle]);
    mocks.lookup.mockResolvedValue(vehicle);
    const params = Promise.resolve({ locale, id: 'bmw-series-1' });
    const path = `/${locale}/rental/bmw-series-1`;
    const metadata = await generateMetadata({ params });
    expect(metadata.alternates).toEqual({ canonical: path, languages: {
      he: '/he/rental/bmw-series-1', en: '/en/rental/bmw-series-1', 'x-default': '/he/rental/bmw-series-1',
    } });
    expect(metadata.openGraph).toMatchObject({ url: path });
    const html = renderToStaticMarkup(await Detail({ params }));
    expect(mocks.lookup).toHaveBeenCalledWith(vehicle.id);
    expect(html).toContain('Booking for ' + vehicle.id);
    expect(html.split(path)).toHaveLength(3);
    const urls = (await sitemap()).filter(entry => entry.url.includes('/rental/'));
    expect(urls).toHaveLength(2);
    expect(urls.every(entry => entry.url.endsWith('/rental/bmw-series-1'))).toBe(true);
  });
});
