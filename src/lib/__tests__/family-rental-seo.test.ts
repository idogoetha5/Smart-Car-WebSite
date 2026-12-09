import { describe, expect, it } from 'vitest';
import { serviceVehicles, SERVICE_QUESTIONS, RELATED_PAGES } from '@/lib/service-page-content';
import { generateMetadata, generateStaticParams } from '@/app/[locale]/services/[type]/page';
import type { Vehicle } from '@/types';

const fleet = [
  { id: 'five', seats: 5, category: 'MINI', pricePerDay: 255 },
  { id: 'seven', seats: 7, category: 'VAN', pricePerDay: 485 },
  { id: 'eight', seats: 8, category: 'VAN', pricePerDay: 780 },
  { id: 'hidden', seats: 8, category: 'VAN', pricePerDay: 750, isAvailable: false },
] as Vehicle[];

describe('new rental service pages use genuine fleet seat counts', () => {
  it('filters seven and eight seat examples and excludes unavailable records', () => {
    expect(serviceVehicles('7-seater', fleet).map(v => v.id)).toEqual(['seven']);
    expect(serviceVehicles('8-seater', fleet).map(v => v.id)).toEqual(['eight']);
    expect(serviceVehicles('monthly', fleet).map(v => v.id)).toContain('eight');
  });
  for (const type of ['7-seater', '8-seater', 'weekly']) {
    it(`exposes ${type} in both locales, with crawlable canonical links and questions`, async () => {
      expect(generateStaticParams()).toContainEqual({ type });
      expect(RELATED_PAGES.some(p => p.path === `services/${type}`)).toBe(true);
      expect(SERVICE_QUESTIONS[type].length).toBeGreaterThan(1);
      for (const locale of ['he', 'en']) {
        const metadata = await generateMetadata({ params: Promise.resolve({ locale, type }) });
        expect(metadata.title).toBeTruthy();
        expect(metadata.description).toBeTruthy();
        expect(metadata.alternates?.canonical).toBe(`/${locale}/services/${type}`);
        expect(metadata.alternates?.languages).toMatchObject({ he: `/he/services/${type}`, en: `/en/services/${type}` });
      }
    });
  }
});
