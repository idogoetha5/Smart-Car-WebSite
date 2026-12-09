import { describe, expect, it } from 'vitest';
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import nextConfig from '../../../next.config';

const configResponse = (url: string) => unstable_getResponseFromNextConfig({ url, nextConfig });

describe('Vercel deployment aliases do not compete with the canonical domain', () => {
  it.each([
    'https://smartcar.vercel.app/',
    'https://smartcar-git-clean-main-team.vercel.app/he/catalog',
    'https://SmartCar.vercel.app:443/en/rental',
    'https://smartcar.vercel.app/robots.txt',
  ])('sets noindex on %s without redirecting', async url => {
    const response = await configResponse(url);
    expect(response.status).toBe(200);
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(response.headers.get('location')).toBeNull();
  });

  it.each([
    'https://www.smartcar.co.il/',
    'https://www.smartcar.co.il/he/catalog',
    'https://www.smartcar.co.il/en/rental',
    'https://www.smartcar.co.il/sitemap.xml',
    'https://smartcar.vercel.app.example.org/he',
    'https://smartcarvercel.app/he',
    'https://smartcar.vercelXapp/he',
    'https://vercel.app/he',
    'http://localhost:3000/he',
  ])('does not set deployment noindex on %s', async url => {
    const response = await configResponse(url);
    expect(response.headers.get('x-robots-tag')).toBeNull();
  });

  it('preserves the existing apex redirect and query string', async () => {
    const response = await configResponse('https://smartcar.co.il/he/rental?category=VAN');
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://www.smartcar.co.il/he/rental?category=VAN');
    expect(response.headers.get('x-robots-tag')).toBeNull();
  });

  it('preserves noindex on existing transactional routes at the primary host', async () => {
    const response = await configResponse('https://www.smartcar.co.il/he/my-bookings');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });
});
