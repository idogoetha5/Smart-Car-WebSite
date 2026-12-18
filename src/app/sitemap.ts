import { rentalPaths } from '@/lib/rental-paths';
import { siteUrl } from '@/lib/seo';
import { MetadataRoute } from 'next';
import { getRentalPageVehicles } from '@/lib/rental-page-data';
import { canonicalVehicles } from '@/lib/vehicle-canonical';
import { BRANCHES } from '@/lib/branches';
import { DELIVERY_CITIES } from '@/lib/delivery-cities';

// The cached public fleet must not turn this route into a build-time-only map.
// Inventory additions and changes to equivalent offers should reach crawlers.
export const revalidate = 60;

const baseUrl = siteUrl();

// Static pages don't change on every build — reporting `new Date()` for
// each one told crawlers the whole site changed on every deploy, which
// makes lastModified a useless (and distrusted) signal. This is the date
// the static content was last meaningfully edited; bump it when a static
// page's content actually changes.
const STATIC_CONTENT_LAST_MODIFIED = new Date('2026-07-28T00:00:00Z');
// The branch-page copy and structured data are shared across every branch.
// Keep each branch entry fresh when that shared content changes, so crawlers
// have an accurate signal that the location pages should be revisited.
const RENTAL_GUIDANCE_LAST_MODIFIED = new Date('2026-11-11T00:00:00Z');
const DELIVERY_GUIDANCE_LAST_MODIFIED = new Date('2026-12-09T00:00:00Z');
// 2026-11-11: search titles, descriptions and structured data rewritten on the
// public rental pages below (legal pages unchanged).
const CATALOG_COPY_LAST_MODIFIED = new Date('2026-12-09T00:00:00Z');
const SEO_TOP3_LAST_MODIFIED = new Date('2026-12-09T00:00:00Z');
const SEARCH_COPY_LAST_MODIFIED = new Date('2026-11-11T00:00:00Z');
const NATIONWIDE_RENTAL_LAST_MODIFIED = new Date('2026-11-11T00:00:00Z');
const PRICE_GUIDE_RELEASE_LAST_MODIFIED = new Date('2026-12-10T00:00:00Z');
const LOCATION_DELIVERY_LAST_MODIFIED = new Date('2026-12-15T00:00:00Z');

// Bilingual home content, English search and model navigation changes, independent of fleet updates.
const VISITOR_UPDATE = new Date('2026-12-18T22:00:00Z');

function addLanguageAlternates(routes: MetadataRoute.Sitemap): MetadataRoute.Sitemap {
  return routes.map(route => {
    const suffix = new URL(route.url).pathname.replace(/^\/(he|en)(?=\/|$)/, '');
    const he = `${baseUrl}/he${suffix}`;
    const en = `${baseUrl}/en${suffix}`;
    return { ...route, alternates: { languages: { he, en, 'x-default': he } } };
  });
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/he`,
      lastModified: VISITOR_UPDATE,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    { url: `${baseUrl}/en`, lastModified: VISITOR_UPDATE, changeFrequency: 'daily', priority: 1.0 },
    { url: `${baseUrl}/he/catalog`, lastModified: CATALOG_COPY_LAST_MODIFIED, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/en/catalog`, lastModified: CATALOG_COPY_LAST_MODIFIED, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/he/rental`, lastModified: PRICE_GUIDE_RELEASE_LAST_MODIFIED, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/en/rental`, lastModified: VISITOR_UPDATE, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/he/leasing`, lastModified: RENTAL_GUIDANCE_LAST_MODIFIED, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/en/leasing`, lastModified: RENTAL_GUIDANCE_LAST_MODIFIED, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/he/contact`, lastModified: SEARCH_COPY_LAST_MODIFIED, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${baseUrl}/en/contact`, lastModified: VISITOR_UPDATE, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${baseUrl}/he/cars-for-sale`, lastModified: SEARCH_COPY_LAST_MODIFIED, changeFrequency: 'daily', priority: 0.8 },
    { url: `${baseUrl}/en/cars-for-sale`, lastModified: SEARCH_COPY_LAST_MODIFIED, changeFrequency: 'daily', priority: 0.8 },
    { url: `${baseUrl}/he/branches`, lastModified: NATIONWIDE_RENTAL_LAST_MODIFIED, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/en/branches`, lastModified: VISITOR_UPDATE, changeFrequency: 'weekly', priority: 0.8 },
    // Dedicated per-branch landing pages, added 2026-08-04 for city-specific
    // organic search ("השכרת רכב <city>") — higher priority than the /branches
    // index since these are the pages meant to actually rank.
    ...BRANCHES.flatMap((b) => [
      {
        url: `${baseUrl}/he/branches/${b.id}`,
        lastModified: LOCATION_DELIVERY_LAST_MODIFIED,
        changeFrequency: b.id === 'telaviv' ? 'weekly' as const : 'monthly' as const,
        priority: b.id === 'telaviv' ? 0.85 : 0.7,
      },
      {
        url: `${baseUrl}/en/branches/${b.id}`,
        lastModified: VISITOR_UPDATE,
        changeFrequency: b.id === 'telaviv' ? 'weekly' as const : 'monthly' as const,
        priority: b.id === 'telaviv' ? 0.85 : 0.7,
      },
    ]),
    { url: `${baseUrl}/he/about`, lastModified: SEARCH_COPY_LAST_MODIFIED, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/en/about`, lastModified: VISITOR_UPDATE, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/he/privacy`, lastModified: STATIC_CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${baseUrl}/en/privacy`, lastModified: STATIC_CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${baseUrl}/he/terms`, lastModified: STATIC_CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${baseUrl}/en/terms`, lastModified: STATIC_CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${baseUrl}/he/accessibility`, lastModified: STATIC_CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${baseUrl}/en/accessibility`, lastModified: STATIC_CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${baseUrl}/he/insurance`, lastModified: SEARCH_COPY_LAST_MODIFIED, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/en/insurance`, lastModified: VISITOR_UPDATE, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/he/guide`, lastModified: PRICE_GUIDE_RELEASE_LAST_MODIFIED, changeFrequency: 'daily', priority: 0.6 },
    { url: `${baseUrl}/en/guide`, lastModified: VISITOR_UPDATE, changeFrequency: 'daily', priority: 0.6 },
    // Delivery-only city pages — no branch at these addresses, only the
    // existing door-to-door delivery service. Indexed via this sitemap;
    // linked on-site only as the small "also deliver to" line on /branches.
    ...DELIVERY_CITIES.flatMap((c) => [
      { url: `${baseUrl}/he/delivery/${c.slug}`, lastModified: DELIVERY_GUIDANCE_LAST_MODIFIED, changeFrequency: 'monthly' as const, priority: 0.5 },
      { url: `${baseUrl}/en/delivery/${c.slug}`, lastModified: DELIVERY_GUIDANCE_LAST_MODIFIED, changeFrequency: 'monthly' as const, priority: 0.5 },
    ]),
    { url: `${baseUrl}/he/cookies`, lastModified: SEO_TOP3_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${baseUrl}/en/cookies`, lastModified: SEO_TOP3_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
    ...[
      'business', 'commercial', 'daily', 'hourly',
      'leasing', 'monthly', 'new-driver', 'sale', 'weekly', '7-seater', '8-seater', 'delivery',
    ].flatMap((type) => [
      { url: `${baseUrl}/he/services/${type}`, lastModified: type === 'delivery' ? LOCATION_DELIVERY_LAST_MODIFIED : PRICE_GUIDE_RELEASE_LAST_MODIFIED, changeFrequency: 'monthly' as const, priority: 0.6 },
      { url: `${baseUrl}/en/services/${type}`, lastModified: ['daily', 'monthly'].includes(type) ? VISITOR_UPDATE : type === 'delivery' ? LOCATION_DELIVERY_LAST_MODIFIED : PRICE_GUIDE_RELEASE_LAST_MODIFIED, changeFrequency: 'monthly' as const, priority: 0.6 },
    ]),
  ];

  try {
    const fleet = await getRentalPageVehicles();
    const { pathFor } = rentalPaths(fleet);
    const vehicles = canonicalVehicles(fleet);

    const vehicleRoutes: MetadataRoute.Sitemap = (vehicles ?? []).flatMap((v) => [
      {
        url: `${baseUrl}/he/rental/${pathFor(v.id)}`,
        lastModified: pathFor(v.id) === 'mazda-2-alt'
          ? new Date(Math.max(VISITOR_UPDATE.getTime(), new Date(v.updatedAt).getTime()))
          : new Date(v.updatedAt),
        changeFrequency: 'daily' as const,
        priority: 0.7,
      },
      {
        url: `${baseUrl}/en/rental/${pathFor(v.id)}`,
        lastModified: new Date(Math.max(VISITOR_UPDATE.getTime(), new Date(v.updatedAt).getTime())),
        changeFrequency: 'daily' as const,
        priority: 0.7,
      },
    ]);

    return addLanguageAlternates([...staticRoutes, ...vehicleRoutes]);
  } catch {
    return addLanguageAlternates(staticRoutes);
  }
}
