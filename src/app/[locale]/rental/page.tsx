import JsonLd from '@/components/seo/JsonLd';
import { breadcrumbJsonLd } from '@/lib/seo';
import { Suspense } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { Car, ChevronRight, ChevronLeft } from 'lucide-react';
import RentalResults from './RentalResults';
import Link from 'next/link';
import PublicRentalAdvice from '@/components/content/PublicRentalAdvice';
import { NATIONAL_RENTAL_ADVICE } from '@/lib/public-rental-content';
import { getRentalPageVehicles } from '@/lib/rental-page-data';
import { rentalSearchCriteria, type RentalSearchInput } from '@/lib/rental-search';
import type { Vehicle } from '@/types';

/**
 * Finding 41. The whole page used to be a client component behind
 * `Suspense fallback={null}`, so the initial HTML contained no H1 and no
 * copy at all — everything appeared only after hydration. Search engines can
 * usually render JavaScript, but it delays discovery, and anyone whose JS
 * fails or is slow gets a blank page on the highest-intent route on the site.
 *
 * The heading and the explanation are static, so they belong on the server.
 * The undated model grid now also has server-fetched seed data. URL criteria
 * are read here; browser filtering and fleet revalidation remain interactive.
 * Dated searches retain their existing client-price loading path.
 *
 * The fallback is a visible skeleton rather than null, so the page never
 * flashes empty beneath a heading that is already there.
 */
export default async function RentalPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<RentalSearchInput>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const isHe = locale === 'he';
  const criteria = rentalSearchCriteria(await searchParams);
  let initialVehicles: Vehicle[] | undefined;
  // Indexable undated pages render model links immediately. Dated searches keep
  // the existing client loading path so no uncached seasonal-price assumption
  // is newly exposed in the server HTML. Booking calculation is unchanged.
  if (!criteria.pickupDate || !criteria.returnDate) {
    try { initialVehicles = await getRentalPageVehicles(); } catch { /* Client fetch remains available. */ }
  }

  const steps = isHe
    // "שלח בקשה", not "אשר הזמנה": the final step submits a request that a
    // representative confirms in writing. Nothing is reserved here.
    ? ['בחר רכב', 'בחר תאריכים', 'מלא פרטים', 'שלח בקשה']
    : ['Choose vehicle', 'Select dates', 'Fill details', 'Send request'];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10" dir={isHe ? 'rtl' : 'ltr'}>
      <JsonLd data={breadcrumbJsonLd(locale, [{ name: isHe ? 'רכבים להשכרה' : 'Rental cars', path: 'rental' }])} />
      <div className="mb-10">
        <div className="flex items-center gap-2 text-blue-600 mb-3">
          <Car className="w-5 h-5" aria-hidden="true" />
          <span className="text-sm font-semibold uppercase tracking-wide">
            {isHe ? 'השכרת רכב' : 'Car Rental'}
          </span>
        </div>
        <h1 className="text-4xl font-black text-gray-900 mb-3">
          {isHe ? 'השכרת רכב בישראל' : 'Compare rental cars in Israel'}
        </h1>
        <p className="text-gray-600 text-lg">
          {isHe
            ? 'השוו קבוצות ודגמי רכב, בחרו את התאריכים ומקום האיסוף וההחזרה, ושלחו בקשת השכרה. כאן מוצג מבחר מהצי; לאחר שליחת הבקשה נבדוק את הצי המלא ונאשר בכתב את הזמינות, הרכב או קבוצת הרכב, המחיר והתנאים.'
            : 'Compare vehicle groups and models, choose your dates and collection and return locations, then send a rental request. This page shows a selection from our fleet; after you send the request, we will check the full fleet and confirm availability, the vehicle or group, price and terms in writing.'}
        </p>
      </div>

      <div className="mb-8 p-6 bg-blue-50 rounded-2xl border border-blue-100">
        <h2 className="font-bold text-gray-800 mb-2">
          {isHe ? 'איך זה עובד?' : 'How it works'}
        </h2>
        <div className="flex flex-wrap gap-6 text-sm text-gray-600">
          {steps.map((step, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-6 h-6 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs font-bold shrink-0">
                {i + 1}
              </span>
              <span>{step}</span>
              {i < steps.length - 1 &&
                (isHe ? (
                  <ChevronLeft className="w-4 h-4 text-gray-600" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-gray-600" aria-hidden="true" />
                ))}
            </div>
          ))}
        </div>
      </div>

      <Suspense
        fallback={
          <div className="animate-pulse" aria-hidden="true">
            <div className="h-20 bg-gray-100 rounded-2xl mb-6" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-80 bg-gray-100 rounded-2xl" />
              ))}
            </div>
          </div>
        }
      >
        <RentalResults key={`${criteria.category}:${criteria.seats}`} initialVehicles={initialVehicles} criteria={criteria} />
      </Suspense>
      <div className="max-w-3xl mx-auto mt-12">
        <PublicRentalAdvice advice={NATIONAL_RENTAL_ADVICE} locale={locale} />
        <nav aria-label={isHe ? 'השכרת רכב לפי מיקום' : 'Rental locations'} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {[
            { id: 'telaviv', he: 'השכרת רכב בתל אביב', en: 'Car rental in Tel Aviv' },
            { id: 'herzliya', he: 'השכרת רכב בהרצליה', en: 'Car rental in Herzliya' },
            { id: 'jerusalem', he: 'השכרת רכב בירושלים', en: 'Car rental in Jerusalem' },
            { id: 'airport', he: 'השכרת רכב בנתב״ג', en: 'Ben Gurion Airport car rental' },
          ].map(branch => (
            <Link key={branch.id} href={`/${locale}/branches/${branch.id}`} className="flex items-center min-h-12 rounded-xl border border-[#2D5F5F]/20 px-4 py-3 text-[#2D5F5F] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D5F5F]">
              {isHe ? branch.he : branch.en}
            </Link>
          ))}
        </nav>
        {!isHe && (
          <p className="mt-5 text-sm leading-7 text-gray-700">
            Staying for a month or more? <Link href="/en/services/monthly" className="font-semibold text-[#245A55] underline">Compare monthly rental options</Link>.
            For a family trip, check <Link href="/en/services/7-seater" className="font-semibold text-[#245A55] underline">seven-seat cars</Link> or{' '}
            <Link href="/en/services/8-seater" className="font-semibold text-[#245A55] underline">eight-seat vehicles</Link> and tell us how many bags you have.
          </p>
        )}
      </div>
    </div>
  );
}
