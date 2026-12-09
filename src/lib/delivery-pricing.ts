import { BRANCHES, branchAddress, type Branch } from '@/lib/branches';

// Owner-approved delivery/collection rates, per direction, based on actual
// road distance from the nearest physical branch (not the airport service).
export const DELIVERY_DISTANCE_BANDS = [
  { maxKm: 10, fee: 0 },
  { maxKm: 25, fee: 150 },
  { maxKm: 50, fee: 250 },
] as const;

/** Null means a representative must quote the route, not that delivery is free. */
export function deliveryFeeForDistance(km: number): number | null {
  if (!Number.isFinite(km) || km < 0) return null;
  return DELIVERY_DISTANCE_BANDS.find(band => km <= band.maxKm)?.fee ?? null;
}

/** A separate charge applies to each pickup/return leg. */
export function deliveryFeeForLegs(distancesKm: readonly number[]): number | null {
  const prices = distancesKm.map(deliveryFeeForDistance);
  return prices.some(price => price === null)
    ? null
    : prices.reduce<number>((sum, price) => sum + (price ?? 0), 0);
}


export function deliveryLocationType(location: string | undefined): 'branch' | 'airport' | 'address' | 'empty' {
  const value = location?.trim().toLowerCase();
  if (!value) return 'empty';
  const branch = BRANCHES.find(item => [
    item.id, item.nameHe, item.nameEn, branchAddress(item, 'he'), branchAddress(item, 'en'),
  ].some(name => name.toLowerCase() === value));
  if (branch?.id === 'airport' || value === 'נתב״ג' || value === 'נתבג') return 'airport';
  return branch ? 'branch' : 'address';
}

export function mapsDeliveryDirections(branch: Branch, address: string, collection: boolean): string {
  const branchLocation = branchAddress(branch, 'he') + ', Israel';
  const customerLocation = address + ', Israel';
  const params = new URLSearchParams({
    api: '1',
    origin: collection ? customerLocation : branchLocation,
    destination: collection ? branchLocation : customerLocation,
    travelmode: 'driving',
  });
  return 'https://www.google.com/maps/dir/?' + params.toString();
}

export function deliveryRateNotice(isHe: boolean): string {
  const [free, short, long] = DELIVERY_DISTANCE_BANDS;
  return isHe
    ? `מסירה או איסוף בכתובת: עד ${free.maxKm} ק״מ מהסניף הקרוב חינם, מעל ${free.maxKm} ועד ${short.maxKm} ק״מ — ${short.fee} ₪, מעל ${short.maxKm} ועד ${long.maxKm} ק״מ — ${long.fee} ₪, ומעבר לכך הצעת מחיר. לכל כיוון בנפרד, לפי מרחק נסיעה ובכפוף לאישור נציג. לא כלול במחיר המשוער.`
    : `Delivery or collection at an address: up to ${free.maxKm} km from the nearest branch is free, over ${free.maxKm} to ${short.maxKm} km — ₪${short.fee}, over ${short.maxKm} to ${long.maxKm} km — ₪${long.fee}, farther by quotation. Per direction, based on driving distance, subject to confirmation. Not included in the estimate.`;
}
