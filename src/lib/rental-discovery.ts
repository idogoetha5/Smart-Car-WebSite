import { BRANCHES, branchName } from '@/lib/branches';
import { ORGANIZATION_ID, siteUrl } from '@/lib/seo';

// Reuse the existing publisher, city and airport identifiers. The airport is a
// meeting service. Only the three staffed locations are AutoRental branches.
export function rentalDiscovery(locale: string) {
  const root = siteUrl();
  const he = locale === 'he';
  const home = root + (he ? '/he' : '/en');
  const organization = { '@id': root + ORGANIZATION_ID };
  const israel = { '@type': 'Country', name: he ? 'ישראל' : 'Israel' };
  const services = [
    ['rental', 'השכרת רכב בישראל', 'Car rental in Israel'],
    ['services/weekly', 'השכרת רכב לשבוע', 'Weekly car rental'],
    ['services/monthly', 'השכרת רכב לחודש ולתקופה ארוכה', 'Monthly and long-term car rental'],
    ['services/delivery', 'מסירת רכב לבית או למלון', 'Home and hotel car delivery'],
    ['services/7-seater', 'השכרת רכב לשבעה נוסעים', 'Seven-seat car rental'],
    ['services/8-seater', 'השכרת רכב לשמונה נוסעים', 'Eight-seat car rental'],
    ['branches/airport', 'מסירה והחזרה בנתב״ג בתיאום מראש', 'Prearranged Ben Gurion Airport pickup and return'],
  ];
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    ...organization,
    name: 'SmartCar',
    areaServed: israel,
    description: he
      ? 'סמארט קאר מציעה השכרת רכב בתל אביב, בהרצליה ובירושלים ומסירה בתיאום מראש בנתב״ג, בבית או במלון.'
      : 'SmartCar offers car rental in Tel Aviv, Herzliya and Jerusalem, with prearranged pickup at Ben Gurion Airport and delivery to hotels and homes in Israel.',
    subOrganization: BRANCHES.filter(branch => branch.id !== 'airport').map(branch => ({
      '@type': 'AutoRental',
      '@id': root + '/#branch-' + branch.id,
      name: 'SmartCar ' + branchName(branch, locale),
      url: home + '/branches/' + branch.id,
    })),
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: he ? 'שירותי השכרת רכב בישראל' : 'Car rental services in Israel',
      itemListElement: services.map(([path, hebrew, english]) => ({
        '@type': 'Offer',
        url: home + '/' + path,
        itemOffered: {
          '@type': 'Service',
          ...(path === 'branches/airport' ? { '@id': root + '/#airport-delivery' } : {}),
          name: he ? hebrew : english,
          url: home + '/' + path,
          provider: organization,
        },
      })),
    },
  };
}
