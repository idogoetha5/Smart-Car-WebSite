import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import BranchLocalGuide from '@/components/content/BranchLocalGuide';
import { BRANCH_LOCAL } from '@/lib/branch-local-content';
import type { Vehicle } from '@/types';
import BranchPage, { generateMetadata as branchMetadata } from '@/app/[locale]/branches/[id]/page';
import ServicePage, { generateMetadata as serviceMetadata } from '@/app/[locale]/services/[type]/page';
import { metadata as adminMetadata } from '@/app/[locale]/admin/layout';
import { DELIVERY_CITIES } from '@/lib/delivery-cities';
import { deliveryRateNotice } from '@/lib/delivery-pricing';
import { BRANCHES } from '@/lib/branches';
import { BRANCH_RENTAL_ADVICE, LEASING_CATALOG_SEARCH, SERVICE_RENTAL_ADVICE, rentalCopy } from '@/lib/public-rental-content';

describe('public rental search content and preserved private exclusion', () => {
  for (const locale of ['he', 'en']) {
    it(`shows advertised starting rates, never calculation bases or invalid prices in ${locale}`, () => {
      const fleet = [
        { id: 'valid', make: 'Example', model: 'A', category: 'SUV', seats: 5, pricePerDay: 1060, displayPricePerDay: 850 },
        { id: 'invalid', make: 'Example', model: 'B', category: 'SUV', seats: 5, pricePerDay: 0, displayPricePerDay: 0 },
      ] as Vehicle[];
      const html = renderToStaticMarkup(createElement(BranchLocalGuide, { local: BRANCH_LOCAL.airport, city: locale === 'he' ? 'נתב"ג' : 'Ben Gurion Airport', locale, branchId: 'airport', vehicles: fleet }));
      expect(html).toContain(locale === 'he' ? 'החל מ-₪850 ליום' : 'From ₪850 per day');
      expect(html).not.toContain('₪1,060');
      expect(html).not.toContain('₪0 ');
      expect(html).toContain(`/${locale}/rental?pickupLocation=airport&amp;returnLocation=airport`);
    });
    it(`renders a delivery-rate and service-area hub in ${locale}`, async () => {
      const props = { params: Promise.resolve({ locale, type: 'delivery' }) };
      const metadata = await serviceMetadata(props);
      const html = renderToStaticMarkup(await ServicePage(props));
      expect(metadata.title).toEqual({ absolute: rentalCopy(SERVICE_RENTAL_ADVICE.delivery.title, locale) });
      expect(metadata.alternates?.canonical).toBe(`/${locale}/services/delivery`);
      expect(metadata.alternates?.languages).toMatchObject({ he: '/he/services/delivery', en: '/en/services/delivery' });
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).toContain(deliveryRateNotice(locale === 'he'));
      for (const city of DELIVERY_CITIES) expect(html).toContain(`href="/${locale}/delivery/${city.slug}"`);
      for (const branch of BRANCHES) expect(html).toContain(`href="/${locale}/branches/${branch.id}"`);
      expect(html).toContain(locale === 'he' ? 'השכרת רכב עד הבית' : 'Car Rental Delivery in Israel');
      const schemas = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(match => JSON.parse(match[1]));
      const serviceSchema = schemas.find(schema => schema['@type'] === 'Service');
      expect(serviceSchema.areaServed).toEqual({ '@type': 'Country', name: locale === 'he' ? 'ישראל' : 'Israel' });
      expect(serviceSchema.provider['@id']).toMatch(/\/#organization$/);
      expect(serviceSchema.url).toMatch(new RegExp(`/${locale}/services/delivery$`));
      expect(serviceSchema).not.toHaveProperty('offers');

    });
    it(`separates a single month of rental from leasing and corrects the commercial CTA in ${locale}`, async () => {
      const monthly = renderToStaticMarkup(await ServicePage({ params: Promise.resolve({ locale, type: 'monthly' }) }));
      expect(monthly).toContain(locale === 'he' ? 'כמה עולה השכרת רכב ל-30 יום?' : 'How much does a 30-day car rental cost?');
      const commercial = renderToStaticMarkup(await ServicePage({ params: Promise.resolve({ locale, type: 'commercial' }) }));
      expect(commercial).toContain(`href="/${locale}/rental?category=COMMERCIAL"`);
      expect(commercial).not.toContain(`href="/${locale}/rental?category=VAN"`);
    });
    it(`distinguishes the leasing catalogue from the service explainer in ${locale}`, () => {
      expect(rentalCopy(LEASING_CATALOG_SEARCH.title, locale)).not.toBe(rentalCopy(SERVICE_RENTAL_ADVICE.leasing.title, locale));
      expect(rentalCopy(LEASING_CATALOG_SEARCH.description, locale)).not.toBe(rentalCopy(SERVICE_RENTAL_ADVICE.leasing.description, locale));
    });
    it(`uses distinct branch search titles and descriptions in ${locale}`, () => {
      const entries = Object.values(BRANCH_RENTAL_ADVICE);
      expect(new Set(entries.map(a => rentalCopy(a.title, locale))).size).toBe(entries.length);
      expect(new Set(entries.map(a => rentalCopy(a.description, locale))).size).toBe(entries.length);
    });
    for (const branch of BRANCHES) {
      it(`renders ${locale}/${branch.id} advice in HTML with matching metadata`, async () => {
        const props = { params: Promise.resolve({ locale, id: branch.id }) };
        const metadata = await branchMetadata(props);
        const html = renderToStaticMarkup(await BranchPage(props));
        const advice = BRANCH_RENTAL_ADVICE[branch.id];
        expect(metadata.title).toEqual({ absolute: rentalCopy(advice.title, locale) });
        expect(metadata.description).toBe(rentalCopy(advice.description, locale));
        expect(metadata.openGraph?.title).toBe(rentalCopy(advice.title, locale));
        expect(metadata.twitter?.description).toBe(metadata.description);
        expect(metadata.alternates?.canonical).toBe(`/${locale}/branches/${branch.id}`);
        expect(metadata.alternates?.languages).toMatchObject({ he: `/he/branches/${branch.id}`, en: `/en/branches/${branch.id}` });
        expect(html.match(/<h1\b/g)).toHaveLength(1);
        expect(html).toContain(locale === 'he' ? branch.streetHe : branch.streetEn);
        const quickDetails = html.indexOf('id="branch-quick-details"');
        const adviceStart = html.indexOf(locale === 'he' ? 'תכנון ההשכרה' : 'Planning your rental');
        expect(quickDetails).toBeGreaterThan(0);
        expect(quickDetails).toBeLessThan(adviceStart);
        expect(html).toContain(`/${locale}/rental?pickupLocation=${branch.id}&amp;returnLocation=${branch.id}`);
        expect(html).toContain(`href="/${locale}/guide"`);
        if (branch.id !== 'airport') expect(html).toContain(`href="/${locale}/branches/airport"`);
        if (branch.id === 'airport') {
          expect(html).toContain(locale === 'he' ? '150 ₪ לכל כיוון' : '₪150 per direction');
          expect(html).toContain(locale === 'he' ? 'השכרת רכב בנתב״ג – מסירה בשדה התעופה' : 'Car Rental at Ben Gurion Airport (TLV)');
          expect(html).not.toContain('Car Rental in Ben Gurion Airport');
        }
        if (branch.id === 'airport') {
          expect(html).not.toContain(locale === 'he' ? 'שעות פעילות הסניף' : 'Branch opening hours');
        } else {
          expect(html).toContain(locale === 'he' ? 'שעות פעילות הסניף' : 'Branch opening hours');
          expect(html).toContain('08:00–18:00');
          expect(html).toContain('08:30–14:00');
        }
        for (const section of advice.sections) expect(html).toContain(rentalCopy(section.heading, locale).replace(/&/g, '&amp;'));
        for (const path of ['rental', 'services/monthly', 'leasing', 'terms']) expect(html).toContain(`href="/${locale}/${path}"`);
        expect(html).not.toContain(`href="/${locale}/admin`);
        expect(html).toContain('min-h-12');
      });
    }
    for (const type of ['daily', 'monthly', 'hourly', 'leasing', 'business', 'commercial', 'new-driver', 'sale']) {
      it(`renders useful ${locale}/${type} content without hiding the route`, async () => {
        const props = { params: Promise.resolve({ locale, type }) };
        const metadata = await serviceMetadata(props);
        const html = renderToStaticMarkup(await ServicePage(props));
        expect(metadata.title).toEqual({ absolute: rentalCopy(SERVICE_RENTAL_ADVICE[type].title, locale) });
        expect(metadata.description).toBe(rentalCopy(SERVICE_RENTAL_ADVICE[type].description, locale));
        expect(metadata.alternates?.canonical).toBe(`/${locale}/services/${type}`);
        expect(metadata.robots).toBeUndefined();
        expect(html.match(/<h1\b/g)).toHaveLength(1);
        for (const section of SERVICE_RENTAL_ADVICE[type].sections) expect(html).toContain(rentalCopy(section.heading, locale));
        expect(html).toContain('application/ld+json');
        expect(html).toContain(`href="/${locale}/leasing"`);
      });
    }
  }
  it('keeps the entire admin area noindex/nofollow', () => {
    expect(adminMetadata.robots).toEqual({ index: false, follow: false });
  });
  it('rejects unknown branch/service metadata instead of inventing a landing page', async () => {
    expect(await branchMetadata({ params: Promise.resolve({ locale: 'he', id: 'made-up' }) })).toEqual({});
    expect(await serviceMetadata({ params: Promise.resolve({ locale: 'en', type: 'made-up' }) })).toEqual({});
  });
});
