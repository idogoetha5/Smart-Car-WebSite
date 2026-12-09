import { describe, it, expect } from 'vitest';
import { deliveryFeeForDistance, deliveryFeeForLegs, deliveryLocationType, mapsDeliveryDirections, deliveryRateNotice } from '@/lib/delivery-pricing';

import { BRANCHES } from '@/lib/branches';

describe('distance-based delivery rates', () => {
  it.each([[0, 0], [10, 0], [10.01, 150], [25, 150], [25.01, 250], [50, 250], [50.01, null], [-1, null], [NaN, null], [Infinity, null]])('quotes %s km as %s', (km, expected) => {
    expect(deliveryFeeForDistance(km as number)).toBe(expected);
  });
  it('classifies branch and airport choices without charging them as home delivery', () => {
    expect(deliveryLocationType('telaviv')).toBe('branch');
    expect(deliveryLocationType('הירקון 112, תל אביב')).toBe('branch');
    expect(deliveryLocationType('airport')).toBe('airport');
    expect(deliveryLocationType('נתב״ג')).toBe('airport');
    expect(deliveryLocationType('כתובת לדוגמה, ראשון לציון')).toBe('address');
    expect(deliveryLocationType('')).toBe('empty');
  });
  it('builds an ordinary Google Maps directions URL (no key) for either direction', () => {
    const customer = 'כתובת דוגמה, ראשון לציון';
    const url = new URL(mapsDeliveryDirections(BRANCHES[0], customer, false));
    expect(url.host).toBe('www.google.com');
    expect(url.searchParams.get('api')).toBe('1');
    expect(url.searchParams.get('travelmode')).toBe('driving');
    expect(url.searchParams.get('destination')).toBe(customer + ', Israel');
    expect(new URL(mapsDeliveryDirections(BRANCHES[0], customer, true)).searchParams.get('origin')).toBe(customer + ', Israel');
    expect(deliveryRateNotice(true)).toContain('חינם');
  });
  it('adds delivery and collection without treating an unpriced leg as free', () => {
    expect(deliveryFeeForLegs([8, 20])).toBe(150);
    expect(deliveryFeeForLegs([15, 40])).toBe(400);
    expect(deliveryFeeForLegs([8, 55])).toBeNull();
    expect(deliveryFeeForLegs([])).toBe(0);
  });
});
