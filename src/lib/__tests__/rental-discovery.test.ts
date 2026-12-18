import { describe, expect, it } from 'vitest';
import { rentalDiscovery } from '@/lib/rental-discovery';
import { FAQ_EN, FAQ_HE } from '@/lib/faq-data';
import robots from '@/app/robots';

describe('public rental discovery', () => {
  for (const locale of ['he', 'en']) {
    it('connects real offices and public services in ' + locale, () => {
      const entity = rentalDiscovery(locale);
      const origin = 'https://www.smartcar.co.il';
      expect(entity['@id']).toBe(origin + '/#organization');
      expect(entity.subOrganization).toHaveLength(3);
      expect(entity.subOrganization.map(b => b.url).sort()).toEqual(
        ['herzliya', 'jerusalem', 'telaviv'].map(city => origin + '/' + locale + '/branches/' + city)
      );
      const services = entity.hasOfferCatalog.itemListElement;
      expect(services.find(s => s.url.endsWith('/airport'))?.itemOffered).toMatchObject({
        '@type': 'Service', '@id': origin + '/#airport-delivery',
      });
      for (const entry of services) {
        expect(entry.itemOffered.provider['@id']).toBe(entity['@id']);
        expect(entry.url.startsWith(origin + '/' + locale + '/')).toBe(true);
        expect(entry.url).not.toMatch(/admin|driver|api|token|[?]/);
        expect(/[א-ת]/.test(entry.itemOffered.name)).toBe(locale === 'he');
      }
    });

    it('answers pickup and long-stay questions in ' + locale, () => {
      const answers = locale === 'he' ? FAQ_HE : FAQ_EN;
      const answer = (path: string) => answers.find(item => item.learnMoreHref === path)?.a;
      expect(answer('/branches/airport')).toContain('150');
      expect(answer('/services/monthly')).toBeTruthy();
      for (const number of ['112', '122', '8']) expect(answer('/branches')).toContain(number);
    });
  }

  it('keeps the public crawl policy and exclusions for transactional URLs', () => {
    const policy = robots();
    expect(policy.sitemap).toBe('https://www.smartcar.co.il/sitemap.xml');
    expect(policy.rules).toContainEqual(expect.objectContaining({
      userAgent: '*', allow: '/', disallow: expect.arrayContaining(['/api/', '/*/my-bookings', '/*/customer-details']),
    }));
  });
});
