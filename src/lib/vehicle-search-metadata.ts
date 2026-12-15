import type { Metadata } from 'next';
import type { Vehicle } from '@/types';
import { localeAlternates } from '@/lib/seo';

/**
 * Short vehicle-type label for search titles/descriptions. Model-level facts
 * only: no inferred equipment, live availability or prices.
 */
export function vehicleType(vehicle: Vehicle, isHe: boolean): string {
  const seats = Number.isInteger(vehicle.seats) ? vehicle.seats : 0;
  const he: Record<string, string> = {
    MINI: 'רכב מיני', ECONOMY: 'רכב קטן', COMPACT: 'רכב קטן', ECONOMY_COMPACT: 'רכב קטן', SEDAN: 'רכב סדאן',
    CROSSOVER: 'קרוסאובר', SUV: 'רכב SUV', LUXURY: 'רכב יוקרה', VAN: seats >= 7 ? `רכב ${seats} מקומות` : 'ואן',
    COMMERCIAL: 'רכב מסחרי', ELECTRIC: 'רכב חשמלי',
  };
  const en: Record<string, string> = {
    MINI: 'Mini Car', ECONOMY: 'Small Car', COMPACT: 'Small Car', ECONOMY_COMPACT: 'Small Car', SEDAN: 'Sedan',
    CROSSOVER: 'Crossover', SUV: 'SUV', LUXURY: 'Luxury Car', VAN: seats >= 7 ? `${seats}-Seater` : 'Van',
    COMMERCIAL: 'Commercial Vehicle', ELECTRIC: 'Electric Car',
  };
  if (vehicle.category === 'ELECTRIC' && vehicle.fuelType === 'HYBRID') return isHe ? 'רכב היברידי' : 'Hybrid Car';
  const base = (isHe ? he : en)[vehicle.category as string] ?? '';
  if (!base) return '';
  if (vehicle.category !== 'ELECTRIC' && vehicle.fuelType === 'HYBRID') return isHe ? `${base} היברידי` : `Hybrid ${base}`;
  if (vehicle.category !== 'ELECTRIC' && vehicle.fuelType === 'ELECTRIC') return isHe ? `${base} חשמלי` : `Electric ${base}`;
  return base;
}

/** True when another listed model page shares this make/model but not its year. */
function needsYear(vehicle: Vehicle, fleet: readonly Vehicle[]): boolean {
  if (!vehicle.year) return false;
  const key = (v: Vehicle) => `${v.make} ${v.model}`.trim().toLowerCase();
  return fleet.some(other => other.id !== vehicle.id && other.isAvailable && key(other) === key(vehicle) && other.year && other.year !== vehicle.year);
}

// Preserve the six already-published Hebrew titles rather than changing
// every model's title at once. Additional verified aliases are used in
// descriptions, on model pages and in fleet search, keeping the official
// Latin model name and its existing search signals intact.
const HEBREW_TITLE_MODELS: Readonly<Record<string, string>> = {
  'toyota sienna': 'טויוטה סיינה',
  'kia carnival': 'קיה קרניבל',
  'toyota aygo x': 'טויוטה אייגו X',
  'mitsubishi space star': 'מיצובישי ספייס סטאר',
  'kia picanto': 'קיה פיקנטו',
  'hyundai i10': 'יונדאי i10',
};

// Explicit model aliases, checked against local importer pages and Israeli
// automotive catalogues on 2026-12-09 for the publicly listed fleet.
// This is not a general transliterator: an unknown model gets no alias.
// Only the name is translated; no generation, trim, fuel or other
// equipment is inferred (e.g. Arrizo is not renamed to Arrizo 8).
const HEBREW_MODEL_ALIASES: Readonly<Record<string, string>> = {
  ...HEBREW_TITLE_MODELS,
  'kia rio': 'קיה ריו',
  'dacia sandero': "דאצ'יה סנדרו",
  'hyundai i20': 'יונדאי i20',
  'mazda 2': 'מאזדה 2',
  'toyota yaris': 'טויוטה יאריס',
  'seat arona': 'סיאט ארונה',
  'hyundai kona': 'יונדאי קונה',
  'kia stonic': 'קיה סטוניק',
  'chery fx': "צ'רי FX",
  'hyundai ioniq': 'יונדאי איוניק',
  'nissan sentra': 'ניסאן סנטרה',
  'toyota yaris cross': 'טויוטה יאריס קרוס',
  'toyota corolla': 'טויוטה קורולה',
  'chery arrizo': "צ'רי אריזו",
  'hyundai elantra': 'יונדאי אלנטרה',
  'nissan juke': "ניסאן ג'וק",
  'kia seltos': 'קיה סלטוס',
  'citroen berlingo': 'סיטרואן ברלינגו',
  'mazda 3': 'מאזדה 3',
  'chery tiggo 4 pro': "צ'רי טיגו 4 פרו",
  'nissan qashqai': 'ניסאן קשקאי',
  'hyundai bayon': 'יונדאי באיון',
  'xpeng g3': 'אקספנג G3',
  'renault koleos': 'רנו קולאוס',
  'subaru crosstrek': 'סובארו קרוסטרק',
  'jaecoo 7': "ג'אקו 7",
  'chery tiggo 7': "צ'רי טיגו 7",
  'fiat doblo': 'פיאט דובלו',
  'kia sportage': "קיה ספורטאז'",
  'mitsubishi eclipse cross': 'מיצובישי אקליפס קרוס',
  'kia sorento': 'קיה סורנטו',
  'chery tiggo 8': "צ'רי טיגו 8",
  'chevrolet traverse': 'שברולט טראוורס',
  'bmw x1': 'ב.מ.וו X1',
  'audi a3 sportback': 'אודי A3 ספורטבק',
  'audi q5': 'אודי Q5',
  'bmw series 5': 'ב.מ.וו סדרה 5',
  'bmw series 1': 'ב.מ.וו סדרה 1',
  'bmw x2': 'ב.מ.וו X2',
  'mercedes c180': 'מרצדס C180',
};

/** Match one explicitly named catalogue model in ordinary HE/EN text, not a choice or availability guarantee. */
export function namedCatalogueVehicle(input: string): { name: string; evidence: string } | undefined {
  const normalized = input.replace(/[׳’]/gu, "'");
  const matches = Object.entries(HEBREW_MODEL_ALIASES).flatMap(([key, hebrew]) => {
    const aliases = [key, hebrew.replace(/[׳’]/gu, "'")];
    return aliases.flatMap(alias => {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return [...normalized.matchAll(new RegExp(`(?<![\\p{L}\\d])(?:[ולבמ])?(${escaped})(?![\\p{L}\\d])`, 'giu'))].map(match => {
        const evidence = match[1];
        const start = match.index! + match[0].length - evidence.length;
        return { key, name: evidence, evidence, start, end: start + evidence.length };
      });
    });
  });
  // Corolla vs Corolla Cross etc: a shorter contained name is not a second choice.
  const distinct = matches.filter(item => !matches.some(other => other.key !== item.key && other.start <= item.start && other.end >= item.end && (other.start < item.start || other.end > item.end)));
  return new Set(distinct.map(item => item.key)).size === 1 ? distinct[0] : undefined;
}

function modelKey(vehicle: Vehicle): string {
  return `${vehicle.make ?? ''} ${vehicle.model ?? ''}`.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function vehicleHebrewName(vehicle: Vehicle): string | undefined {
  const key = modelKey(vehicle);
  return Object.prototype.hasOwnProperty.call(HEBREW_MODEL_ALIASES, key) ? HEBREW_MODEL_ALIASES[key] : undefined;
}

export function vehicleSearchMetadata(vehicle: Vehicle, locale: string, canonicalId = vehicle.id, fleet: readonly Vehicle[] = []): Metadata {
  if (!vehicle.make?.trim() || !vehicle.model?.trim()) return {};
  const isHe = locale === 'he';
  const name = `${vehicle.make} ${vehicle.model}`;
  const translated = isHe ? vehicleHebrewName(vehicle) : undefined;
  const localizedName = isHe ? HEBREW_TITLE_MODELS[modelKey(vehicle)] || name : name;
  const titleName = needsYear(vehicle, fleet) ? `${localizedName} ${vehicle.year}` : localizedName;
  const type = vehicleType(vehicle, isHe);
  const title = isHe
    ? `${titleName} להשכרה${type ? ` – ${type}` : ''} | SmartCar`
    : `${titleName} Rental${type ? ` – ${type}` : ' in Israel'} | SmartCar`;
  const gearbox = vehicle.transmission === 'AUTOMATIC' ? (isHe ? 'גיר אוטומטי' : 'automatic transmission') : vehicle.transmission === 'MANUAL' ? (isHe ? 'גיר ידני' : 'manual transmission') : '';
  const seats = Number.isInteger(vehicle.seats) && vehicle.seats > 0 ? `${vehicle.seats} ${isHe ? 'מושבים' : 'seats'}` : '';
  const specifications = [type, seats, gearbox].filter(Boolean).join(', ');
  const intro = isHe
    ? `השכרת ${translated ? `${translated} (${name})` : name} ב-SmartCar${specifications ? `: ${specifications}` : ''}.`
    : `${name} rental with SmartCar${specifications ? `: ${specifications}` : ''}.`;
  const description = isHe
    ? `${intro} ראו תמונות ומפרט, בחרו תאריכים ושלחו בקשה – איסוף מסניף או מסירה עד הבית בכל הארץ.`
    : `${intro} See photos and specs, pick your dates and send a request – collect from a branch or get it delivered anywhere in Israel.`;
  const image = vehicle.imageUrls?.[0];
  return {
    title: { absolute: title },
    description,
    alternates: localeAlternates(locale, `rental/${canonicalId}`),
    openGraph: { title, description, url: `/${locale}/rental/${canonicalId}`, siteName: 'SmartCar', locale: isHe ? 'he_IL' : 'en_US', type: 'website', ...(image ? { images: [{ url: image, alt: name }] } : {}) },
    twitter: { card: 'summary_large_image', title, description, ...(image ? { images: [image] } : {}) },
  };
}
