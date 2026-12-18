// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { alternateLanguageUrl, rentalListingUrl } from '@/lib/public-links';
import { leasingPaths } from '@/lib/rental-paths';
import type { Vehicle } from '@/types';
import LeasingPage from '@/app/[locale]/leasing/page';
import { LeasingInquirySection } from '@/app/[locale]/leasing/LeasingInquirySection';

const state = vi.hoisted(() => ({ params: new URLSearchParams(), fleet: vi.fn() }));
vi.mock('@/lib/db/vehicles', () => ({ getVehicles: state.fleet }));
vi.mock('next/navigation', () => ({ useSearchParams: () => state.params }));
vi.mock('next/link', () => ({ default: 'a' }));
vi.mock('@/components/ui/Turnstile', () => ({ default: () => null }));

const fleet = ['Picanto', 'Rio'].map((model, index): Vehicle => ({
  id: 'internal-' + index, make: 'Kia', model, category: 'MINI',
  pricePerMonth: 3000, isAvailable: true, seats: 5, imageUrls: [],
  year: 2026, transmission: 'AUTOMATIC', fuelType: 'GASOLINE', doors: 5,
  pricePerDay: 200, depositAmount: 1000, features: [], isFeatured: false,
  totalUnits: 1, createdAt: '2026-01-01', updatedAt: '2026-01-02',
}));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each(['he', 'en'])('keeps dates, locations, model and section in %s on language change', lang => {
  for (const path of ['/rental?pickup=2027-01-11&return=2027-01-14&pickupLocation=herzliya&returnLocation=airport',
    '/leasing?vehicle=kia-picanto#calculator', '/insurance#section-3', '/rental/bmw-x2?location=a%20b']) {
    const url = new URL('https://www.smartcar.co.il/' + lang + path);
    expect(alternateLanguageUrl(url.pathname, url)).toBe('/' + (lang === 'he' ? 'en' : 'he') + path);
  }
  expect(rentalListingUrl(lang, '?pickup=2027-01-01&return=2027-01-08&unrelated=x&pickupLocation=airport&returnLocation=telaviv'))
    .toBe('/' + lang + '/rental?pickup=2027-01-01&return=2027-01-08&pickupLocation=airport&returnLocation=telaviv');
  expect(rentalListingUrl(lang, '')).toBe('/' + lang + '/rental');
});

it('does not conflate two lease options or swap them when sorted by price', () => {
  const options = [fleet[0], { ...fleet[0], id: 'another' }];
  const routes = leasingPaths(options);
  for (const car of options) {
    expect(leasingPaths([...options].reverse()).idFor(routes.pathFor(car.id))).toBe(car.id);
  }
});

it.each(['he','en'])('renders descriptive %s leasing links, with no database ID in the href', async locale => {
  state.fleet.mockResolvedValue(fleet);
  state.params = new URLSearchParams();
  const html = renderToStaticMarkup(await LeasingPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) }));
  expect(html).toContain(`/${locale}/leasing?vehicle=kia-picanto#calculator`);
  expect(html).toContain(`/${locale}/leasing?vehicle=kia-rio#calculator`);
  expect(html).not.toContain('vehicle=internal');
});

it.each(['he','en'])('opens old and new links, handles a second selection, and drafts WhatsApp in %s', locale => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (vehicle: string) => {
    state.params = new URLSearchParams({ vehicle });
    act(() => root.render(createElement(LeasingInquirySection, { vehicles: fleet, locale })));
  };
  try {
    render('internal-0');
    expect(host.textContent).toContain('Kia Picanto');
    render('kia-picanto');
    const button = (text: RegExp) => Array.from(host.querySelectorAll('button')).find(b => text.test(b.textContent ?? ''))!;
    act(() => button(/^(Change|שנה)$/).click());
    render('kia-rio');
    expect(host.querySelector('select[aria-label="Select Vehicle"],select[aria-label="בחר רכב"]')).toBeNull();
    act(() => button(/WhatsApp|וואטסאפ/).click());
    const draft = new URL(String(open.mock.calls[0][0])).searchParams.get('text');
    expect(draft).toContain('Kia Rio');
    expect(draft).toContain(locale === 'he' ? 'קילומטראז׳' : 'Mileage');
    expect(draft).not.toContain('internal-');
  } finally {
    act(() => root.unmount());
  }
});
