import type { Metadata } from 'next';

/**
 * Canonical + hreflang for one route, in both locales.
 *
 * Next.js merges `alternates` per top-level field, so a page that sets
 * `alternates: { canonical }` replaces the layout's whole alternates
 * object and silently loses `languages` — which is how most inner pages
 * ended up with no hreflang at all. Always going through this helper
 * keeps the two in sync.
 *
 * `path` is the route below the locale segment, with no leading slash
 * ('' for the home page, 'services/new-driver' for a nested route).
 * Paths are relative — `metadataBase` in the locale layout resolves them
 * against the public canonical origin from siteUrl(). Preview and local
 * environment URLs must never become canonical search URLs.
 */
export function localeAlternates(locale: string, path = ''): Metadata['alternates'] {
  const suffix = path ? `/${path}` : '';
  return {
    canonical: `/${locale}${suffix}`,
    languages: {
      he: `/he${suffix}`,
      en: `/en${suffix}`,
      // Hebrew is the primary market and the default locale.
      'x-default': `/he${suffix}`,
    },
  };
}

/**
 * Locale-correct Open Graph image descriptor. The alt text was previously
 * hard-coded in Hebrew for both locales, so English pages shipped a
 * Hebrew alt attribute.
 */
export function ogImage(locale: string) {
  return {
    url: '/images/og-image.png',
    width: 1200,
    height: 630,
    alt:
      locale === 'he'
        ? 'SmartCar – השכרת רכב עד בית הלקוח'
        : 'SmartCar – car rental delivered to your door',
    type: 'image/png',
  };
}

/**
 * Keep the search snippet and social previews identical for public landing
 * pages. Open Graph is merged as one field by Next.js, so setting only the
 * URL in a child would discard the image and other properties from the layout.
 */
export function publicPageMetadata(locale: string, path: string, title: string, description: string): Metadata {
  const image = ogImage(locale);
  const url = `/${locale}${path ? `/${path}` : ''}`;
  return {
    title: { absolute: title },
    description,
    alternates: localeAlternates(locale, path),
    openGraph: {
      title,
      description,
      url,
      siteName: 'SmartCar',
      locale: locale === 'he' ? 'he_IL' : 'en_US',
      type: 'website',
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [{ url: image.url, alt: image.alt }],
    },
  };
}

/**
 * Private / transactional routes: keep them out of the index at the
 * document level too, not only via the X-Robots-Tag header set in
 * next.config.ts (headers don't apply to client-side navigations).
 */
export const NOINDEX: Metadata['robots'] = {
  index: false,
  follow: false,
  googleBot: { index: false, follow: false },
};

/**
 * Stable, public SEO origin used in metadata, hreflang, structured data and
 * sitemap. NEXT_PUBLIC_APP_URL is for application links; a staging or local
 * value must not publish search signals for a different host.
 */
export function siteUrl(): string {
  return 'https://www.smartcar.co.il';
}

export const ORGANIZATION_ID = '/#organization';

/** BreadcrumbList for a public page: Home › … › current page. */
export function breadcrumbJsonLd(locale: string, trail: { name: string; path: string }[]) {
  const base = siteUrl();
  const items = [{ name: locale === 'he' ? 'ראשי' : 'Home', path: '' }, ...trail];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${base}/${locale}${item.path ? `/${item.path}` : ''}`,
    })),
  };
}
