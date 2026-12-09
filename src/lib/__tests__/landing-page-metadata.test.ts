import { afterEach, describe, expect, it, vi } from 'vitest';
import { Children, isValidElement } from 'react';
import { breadcrumbJsonLd, siteUrl } from '@/lib/seo';
import HomePage, { generateMetadata as homeMetadata } from '@/app/[locale]/page';
import { generateMetadata as catalogMetadata } from '@/app/[locale]/catalog/layout';
import { generateMetadata as rentalMetadata } from '@/app/[locale]/rental/layout';
import { NATIONAL_RENTAL_ADVICE } from '@/lib/public-rental-content';

// A standalone metadata test has no Next.js request scope.
vi.mock('next-intl/server', async (importOriginal) => ({
  ...await importOriginal<typeof import('next-intl/server')>(),
  setRequestLocale: vi.fn(),
}));

afterEach(() => vi.unstubAllEnvs());

describe('the search origin remains the official public domain', () => {
  it.each(['http://localhost:3000', 'https://preview.example.com/', '', 'https://smartcar.co.il'])('does not use NEXT_PUBLIC_APP_URL=%s for SEO URLs', appUrl => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', appUrl);
    expect(siteUrl()).toBe('https://www.smartcar.co.il');
    expect(breadcrumbJsonLd('he', [{ name: 'קטלוג', path: 'catalog' }]).itemListElement.map(i => i.item))
      .toEqual(['https://www.smartcar.co.il/he', 'https://www.smartcar.co.il/he/catalog']);
  });
});

describe('main commercial page metadata and social previews', () => {
  const pages = [
    { path: '', metadata: homeMetadata, he: 'השכרת רכב עם מסירה עד הבית בכל הארץ | SmartCar', en: 'Car Rental in Israel with Delivery to Your Door | SmartCar' },
    { path: '/catalog', metadata: catalogMetadata, he: 'קטלוג רכבים להשכרה – דגמים ומפרטים | SmartCar', en: 'Rental Car Fleet in Israel – Models & Specifications | SmartCar' },
    { path: '/rental', metadata: rentalMetadata, ...NATIONAL_RENTAL_ADVICE.title },
  ];

  for (const page of pages) {
    for (const locale of ['he', 'en'] as const) {
      it(`keeps established title, canonical, alternate languages and complete preview for /${locale}${page.path}`, async () => {
        const meta = await page.metadata({ params: Promise.resolve({ locale }) });
        const canonical = `/${locale}${page.path}`;
        expect(meta.title).toEqual({ absolute: page[locale] });
        expect(meta.description).toBeTruthy();
        expect(meta.alternates).toEqual({
          canonical,
          languages: { he: `/he${page.path}`, en: `/en${page.path}`, 'x-default': `/he${page.path}` },
        });
        expect(typeof meta.robots === 'string' ? meta.robots.includes('noindex') : meta.robots?.index === false).toBe(false);
        expect(meta.openGraph).toMatchObject({
          url: canonical,
          title: page[locale],
          description: meta.description,
          siteName: 'SmartCar',
          type: 'website',
          locale: locale === 'he' ? 'he_IL' : 'en_US',
          images: [{ url: '/images/og-image.png', width: 1200, height: 630 }],
        });
        expect(meta.twitter).toMatchObject({
          card: 'summary_large_image',
          title: page[locale],
          description: meta.description,
          images: [{ url: '/images/og-image.png' }],
        });
      });
    }
  }

  it.each(['he', 'en'] as const)('distinguishes three branches from airport service on %s home', async locale => {
    const meta = await homeMetadata({ params: Promise.resolve({ locale }) });
    expect(meta.description).toContain(locale === 'he' ? 'שלושה סניפים ושירות נתב״ג' : 'three branches and airport service');
  });

  it.each(['he', 'en'] as const)('references the same Herzliya branch entity on %s home', async locale => {
    const page = await HomePage({ params: Promise.resolve({ locale }) });
    const children = Children.toArray(page.props.children);
    const schemas = children.flatMap(child => {
      if (!isValidElement<{ dangerouslySetInnerHTML?: { __html: string } }>(child) || child.type !== 'script') return [];
      const data = child.props.dangerouslySetInnerHTML?.__html;
      return data ? [JSON.parse(data)] : [];
    });
    const branch = schemas.find(schema => schema['@type'] === 'AutoRental');
    expect(branch).toMatchObject({
      '@id': 'https://www.smartcar.co.il/#branch-herzliya',
      name: locale === 'he' ? 'SmartCar סניף הרצליה' : 'SmartCar Herzliya',
      url: `https://www.smartcar.co.il/${locale}/branches/herzliya`,
      parentOrganization: { '@id': 'https://www.smartcar.co.il/#organization' },
    });
  });
});
