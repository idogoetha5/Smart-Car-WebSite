import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import VisitorPickupGuide from '@/components/home/VisitorPickupGuide';
import { BRANCHES, rentalPhone } from '@/lib/branches';
import { FAQ_EN } from '@/lib/faq-data';
import { BRANCH_RENTAL_ADVICE, SERVICE_RENTAL_ADVICE } from '@/lib/public-rental-content';

describe('English visitor search and booking information', () => {
  it('links to pickup, delivery and document details without relying on hydration', () => {
    const html = renderToStaticMarkup(createElement(VisitorPickupGuide));
    for (const path of ['branches/airport', 'branches/telaviv', 'services/delivery', 'terms', 'insurance']) {
      expect(html).toContain('href="/en/' + path + '"');
    }
    expect(html).toContain('112 HaYarkon Street');
    expect(html).toContain('₪150 each way');
    expect(html).not.toContain('/he/');
  });

  it('distinguishes an airport meeting from a walk-in branch', () => {
    const airport = FAQ_EN.find(item => item.learnMoreHref === '/branches/airport');
    expect(airport?.a).toMatch(/meeting point/);
    expect(airport?.a).toContain('₪150 each way');
    expect(airport?.a).not.toContain('straight to the terminal');
    expect(BRANCH_RENTAL_ADVICE.telaviv.title.en).toContain('112 HaYarkon Street');
    expect(SERVICE_RENTAL_ADVICE.monthly.title.en).toContain('Monthly Car Rental in Israel');
  });

  it('provides numbers that work from abroad without changing local numbers', () => {
    for (const branch of BRANCHES) {
      expect(rentalPhone(branch.phone, 'he')).toBe(branch.phone);
      expect(rentalPhone(branch.phone, 'en')).toMatch(/^\+972[1-9]\d{7}$/);
    }
    expect(rentalPhone('+97299509757', 'en')).toBe('+97299509757');
  });
});
