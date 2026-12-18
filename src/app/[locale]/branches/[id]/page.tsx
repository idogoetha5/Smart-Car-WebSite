import { rentalPaths } from '@/lib/rental-paths';
import { notFound } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import type { Metadata } from 'next';
import { BRANCHES, BRANCH_HOURS, mapsUrl, wazeUrl, type BranchId } from '@/lib/branches';
import { localeAlternates, siteUrl } from '@/lib/seo';
import { BRANCH_RENTAL_ADVICE, rentalCopy } from '@/lib/public-rental-content';
import PublicRentalAdvice from '@/components/content/PublicRentalAdvice';
import BranchLocalGuide from '@/components/content/BranchLocalGuide';
import JsonLd from '@/components/seo/JsonLd';
import { BRANCH_LOCAL } from '@/lib/branch-local-content';
import { getRentalPageVehicles } from '@/lib/rental-page-data';
import { canonicalVehicles } from '@/lib/vehicle-canonical';
import { serviceVehicles } from '@/lib/service-page-content';

// Static per branch, refreshed hourly so the fleet examples follow the live fleet.
export const revalidate = 3600;

export function generateStaticParams() {
  return BRANCHES.map((b) => ({ id: b.id }));
}

// What people actually search for is not always the branch's municipal
// address — Ben Gurion Airport's postal address is technically in Lod, but
// nobody searches "car rental in Lod" for it. This is the SEO-facing name
// used in the title, H1 and alt text; the real municipal city still goes
// into the JSON-LD postal address below.
const DISPLAY_CITY: Record<BranchId, { he: string; en: string }> = {
  herzliya: { he: 'הרצליה', en: 'Herzliya' },
  telaviv: { he: 'תל אביב', en: 'Tel Aviv' },
  jerusalem: { he: 'ירושלים', en: 'Jerusalem' },
  airport: { he: 'נתב"ג', en: 'Ben Gurion Airport' },
};

// Longer, city-specific SEO copy for each branch's own page. Deliberately
// separate from the one-line descHe/descEn on the /branches grid (kept
// unchanged there) — this is the dedicated landing-page content Google can
// rank for "השכרת רכב <city>" searches, one URL per city.
const CONTENT: Record<BranchId, { metaHe: string; metaEn: string; bodyHe: string; bodyEn: string }> = {
  herzliya: {
    metaHe: 'השכרת רכב בהרצליה ליד מלון דן אכדיה, על קו החוף — לתושבים, אנשי עסקים מהרצליה פיתוח ותיירים כאחד.',
    metaEn: 'Car rental in Herzliya by the Dan Accadia Hotel on the seafront — for residents, Herzliya Pituach business visitors and tourists alike.',
    bodyHe:
      'הסניף הראשי שלנו יושב במלון דן אכדיה בהרצליה, על קו החוף, קרוב לכביש החוף (2) ולכביש 6 — כך שיציאה לכל כיוון בארץ פשוטה. השכרת רכב בהרצליה מתאימה לכל מי שנמצא באזור, לא רק לאורחי המלון: תושבי הרצליה והשרון שצריכים רכב לכמה ימים, עובדי הייטק שמגיעים לפגישות בהרצליה פיתוח, משפחות שיוצאות לחוף, ותיירים שמתארחים בסביבה — כולם מוזמנים. אצלנו תמצאו את כל הצי: מקומפקטי ועד יוקרה, עם השירות האישי שמלווה את SmartCar כבר משנת 2003.',
    bodyEn:
      'Our flagship branch sits at the Dan Accadia Hotel on the seafront in Herzliya, close to the coastal highway (Route 2) and Route 6 — an easy launch point to anywhere in the country. Car rental in Herzliya isn\'t just for hotel guests: local residents who need a car for a few days, hi-tech professionals visiting Herzliya Pituach for meetings, families heading to the beach, and tourists staying in the area are all welcome. Our fleet spans compact to luxury, backed by the personal service SmartCar has offered since 2003.',
  },
  telaviv: {
    metaHe: 'השכרת רכב בתל אביב במרכז העיר, קרוב לטיילת — לתושבים, אנשי עסקים ותיירים.',
    metaEn: 'Car rental in Tel Aviv, centrally located near the beachfront — for residents, business travelers and tourists.',
    bodyHe:
      'תל אביב היא עיר שלא תמיד נוח לנהוג בה ברכב שלא מכירים: חניה בכחול-לבן מחולקת למתחמים, ועומסים בשעות השיא. הסניף שלנו במרכז העיר, קרוב לטיילת ולמלונות, משרת תושבי תל אביב שצריכים רכב זמני, אנשי עסקים שמגיעים למגדלי המשרדים במרכז, ותיירים שרוצים לגלות את החוף ואת שאר הארץ. משם היציאה לאיילון ולכל הכיוונים מהירה, ואצלנו תמצאו רכב מתאים לכל צורך — מקומפקטי, משפחתי ואפילו יוקרה.',
    bodyEn:
      'Tel Aviv isn\'t always easy to drive in if you don\'t know it: blue-and-white parking zones are divided by district, and traffic builds up fast at peak hours. Our branch in the city center, near the beach promenade and major hotels, serves Tel Aviv residents who need a car short-term, business travelers heading to the office towers downtown, and tourists exploring the beach and beyond. From here it\'s a quick run onto the Ayalon and out in any direction, with a fleet ranging from compact to family to luxury.',
  },
  jerusalem: {
    metaHe: 'השכרת רכב בירושלים ברחוב המלך דוד, סמוך לממילא — לתושבים, אנשי עסקים, תיירים וסטודנטים.',
    metaEn: 'Car rental in Jerusalem on King David Street, near Mamilla — for residents, business visitors, tourists and students.',
    bodyHe:
      'נהיגה בעיר העתיקה ובסמטאות מרכז ירושלים לא פשוטה, ולכן הסניף שלנו ברחוב המלך דוד, סמוך למתחם ממילא ולמלונות המרכזיים של העיר (מלון המלך דוד, מצודת דוד וימק"א), יושב במיקום שממנו קל לצאת לכביש 1 ולכבישים הראשיים בלי להיכנס לפקקים של מרכז העיר. השכרת רכב בירושלים מתאימה לתושבי העיר, לאנשי עסקים שמגיעים למרכז ולמוסדות הממשל, לתיירים ולעולי-רגל שרוצים לצאת ממנה לים המלח, לצפון או לכל מקום אחר בארץ, ולסטודנטים שצריכים רכב לתקופה קצרה. גם כאן תמצאו את הצי הרחב והשירות האישי שמאפיינים כל סניף של SmartCar.',
    bodyEn:
      'Driving through the Old City and downtown Jerusalem\'s narrow streets isn\'t simple, which is why our branch on King David Street, near the Mamilla complex and the city\'s central hotels (the King David Hotel, Citadel and YMCA), sits somewhere you can reach Route 1 and the main highways without fighting the city-center traffic. Car rental in Jerusalem works for city residents, business visitors heading to the government and institutional district, tourists and pilgrims continuing on to the Dead Sea or the north, and students who need a car for a short stretch. The same wide fleet and personal service you\'ll find at every SmartCar branch is here too.',
  },
  airport: {
    metaHe: 'השכרת רכב בנתב"ג (נמל התעופה בן גוריון) עם משלוח לטרמינל 24/7 — לתיירים, ישראלים חוזרים מחו"ל ואנשי עסקים.',
    metaEn: 'Car rental at Ben Gurion Airport with 24/7 terminal delivery — for tourists, returning residents and business travelers.',
    bodyHe:
      'נוחתים בנתב"ג ורוצים להתחיל לנסוע בלי לעמוד בתור למונית או לאוטובוס? שירות המשלוח שלנו לנמל התעופה עובד 24/7 — נציג פוגש אתכם עם הרכב בנקודת מפגש שתואמה מראש בשדה התעופה, ומהרגע הזה יש גישה מהירה לכבישים הראשיים לכל הארץ. השכרת רכב בנתב"ג מתאימה לתיירים שמגיעים לישראל בפעם הראשונה, לישראלים שחוזרים מחו"ל בלי רכב בבית, ולנוסעי עסקים שצריכים לזוז מהר — עם צי רכבים רחב מקומפקטי ועד יוקרה, ושירות אישי שמלווה את SmartCar כבר משנת 2003. אפשר גם לאסוף רכב מכל מקום בארץ ולהחזיר אותו כאן בנתב"ג, וכמובן גם לאסוף ולהחזיר בנתב"ג לכל אורך הטיול — נוח מאוד אם אתם צריכים רכב גדול כבר מהנחיתה ועד היום שאתם עוזבים.',
    bodyEn:
      'Landing at Ben Gurion Airport and want to get moving without waiting in the taxi or bus line? Our airport delivery service runs 24/7 — a representative meets you with the car at a prearranged meeting point at the airport, and from there it\'s a quick run onto the main highways to anywhere in the country. Car rental at Ben Gurion works for first-time visitors to Israel, returning residents without a car at home, and business travelers who need to move fast — with a fleet from compact to luxury and the personal service SmartCar has offered since 2003. You can also pick up your car anywhere in the country and return it here at the airport, or pick up and return it here for the whole trip — ideal if you need a larger vehicle from the moment you land until the day you leave.',
  },
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale, id } = await params;
  const branch = BRANCHES.find((b) => b.id === id);
  if (!branch) return {};
  const isHe = locale === 'he';
  const advice = BRANCH_RENTAL_ADVICE[branch.id];
  const title = rentalCopy(advice.title, locale);
  const description = rentalCopy(advice.description, locale);
  return {
    title: { absolute: title },
    description,
    alternates: localeAlternates(locale, `branches/${branch.id}`),
    openGraph: { title, description, url: `/${locale}/branches/${branch.id}`, type: 'website', locale: isHe ? 'he_IL' : 'en_US', siteName: 'SmartCar', images: [{ url: branch.image, alt: isHe ? branch.nameHe : branch.nameEn }] },
    twitter: { card: 'summary_large_image', title, description, images: [branch.image] },
  };
}

export default async function BranchDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  const branch = BRANCHES.find((b) => b.id === id);
  if (!branch) notFound();
  const isHe = locale === 'he';
  const city = isHe ? DISPLAY_CITY[branch.id].he : DISPLAY_CITY[branch.id].en;
  const isAirport = branch.id === 'airport';
  const rentalHeading = isAirport
    ? (isHe ? 'השכרת רכב בנתב״ג – מסירה בשדה התעופה' : 'Car Rental at Ben Gurion Airport (TLV)')
    : (isHe ? `השכרת רכב ב${city}` : `Car Rental in ${city}`);
  const rentalLocation = isHe ? `ב${city}` : `${isAirport ? 'at' : 'in'} ${city}`;
  const rentalHref = `/${locale}/rental?pickupLocation=${branch.id}&returnLocation=${branch.id}`;
  const content = CONTENT[branch.id];
  const hours = BRANCH_HOURS[branch.id];
  const baseUrl = siteUrl();
  const locationQuestion = branch.id === 'airport'
    ? (isHe ? 'איך מקבלים רכב בנתב״ג?' : 'How do I receive a vehicle at Ben Gurion Airport?')
    : (isHe ? `איפה נמצא סניף SmartCar ב${city}?` : `Where is the SmartCar ${city} branch?`);
  const locationAnswer = branch.id === 'airport'
    ? (isHe
      ? 'שירות המסירה מתואם מראש אל נמל התעופה בן גוריון. נציג SmartCar מאשר את נקודת המפגש ואת פרטי המסירה בכתב לפני ההשכרה.'
      : 'Delivery is arranged in advance at Ben Gurion Airport. A SmartCar representative confirms the meeting point and delivery details in writing before the rental.')
    : (isHe
      ? `הסניף נמצא ב${branch.streetHe}, ${branch.cityHe}.`
      : `The branch is at ${branch.streetEn}, ${branch.cityEn}.`);
  const local = BRANCH_LOCAL[branch.id];
  // Public fleet read; a database hiccup only hides the fleet examples.
  const publicFleet = await getRentalPageVehicles().catch(() => []);
  const { pathFor } = rentalPaths(publicFleet);
  const fleet = canonicalVehicles(publicFleet);
  const locationFaq = [
    {
      question: locationQuestion,
      answer: locationAnswer,
    },
    {
      question: isHe ? `איזה רכב אפשר לשכור ב${city}?` : `Which vehicles can I rent ${rentalLocation}?`,
      answer: isHe
        ? 'אפשר לשלוח בקשה לרכב קומפקטי, משפחתי, פנאי, מסחרי או יוקרה. הנציג בודק את הצי המלא ומאשר את הרכב או קבוצת הרכב הזמינה לפני ההשכרה.'
        : 'You can request a compact, family, SUV, commercial or luxury vehicle. A representative checks the full fleet and confirms the available vehicle or group before the rental.',
    },
    {
      question: isHe ? 'אפשר לאסוף ולהחזיר במקומות שונים?' : 'Can I collect and return at different locations?',
      answer: isHe
        ? 'כן, אפשר לתאם איסוף והחזרה בסניפים או בכתובות שונות בארץ. השירות והמחיר נקבעים לפי הכתובת, השעה והזמינות.'
        : 'Yes. Collection and return can be coordinated at branches or different addresses across Israel. The service and price depend on the address, time and availability.',
    },
    ...local.questions.map(item => ({ question: item.q[isHe ? 'he' : 'en'], answer: item.a[isHe ? 'he' : 'en'] })),
  ];
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: locationFaq.map(item => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })),
  };

  const jsonLd = branch.id === 'airport' ? {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${baseUrl}/#airport-delivery`,
    name: isHe ? 'SmartCar – מסירת רכב בנתב״ג' : 'SmartCar – Ben Gurion Airport car delivery',
    serviceType: isHe ? 'השכרת רכב עם מסירה לנמל התעופה בן גוריון' : 'Ben Gurion Airport car rental and delivery by arrangement',
    description: rentalCopy(BRANCH_RENTAL_ADVICE[branch.id].description, locale),
    url: `${baseUrl}/${locale}/branches/${branch.id}`,
    areaServed: { '@type': 'Place', name: isHe ? branch.nameHe : branch.nameEn },
    provider: { '@id': `${baseUrl}/#organization` },
  } : {
    '@context': 'https://schema.org',
    '@type': 'AutoRental',
    '@id': `${baseUrl}/#branch-${branch.id}`,
    name: `SmartCar ${isHe ? branch.nameHe : branch.nameEn}`,
    description: isHe ? content.metaHe : content.metaEn,
    url: `${baseUrl}/${locale}/branches/${branch.id}`,
    telephone: branch.phone,
    image: `${baseUrl}${branch.image}`,
    address: {
      '@type': 'PostalAddress',
      streetAddress: isHe ? branch.streetHe : branch.streetEn,
      addressLocality: isHe ? branch.cityHe : branch.cityEn,
      addressCountry: 'IL',
    },
    hasMap: mapsUrl(branch),
    areaServed: {
      '@type': 'City',
      name: isHe ? branch.cityHe : branch.cityEn,
    },
    email: 'office@smartcar.co.il',
    priceRange: '₪₪',
    currenciesAccepted: 'ILS',
    openingHoursSpecification: [
          { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'], opens: '08:00', closes: '18:00' },
          { '@type': 'OpeningHoursSpecification', dayOfWeek: 'Friday', opens: '08:30', closes: '14:00' },
        ],
    parentOrganization: { '@id': `${baseUrl.replace(/\/$/, '')}/#organization` },
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: isHe ? 'ראשי' : 'Home', item: `${baseUrl}/${locale}` },
      { '@type': 'ListItem', position: 2, name: isHe ? 'סניפים' : 'Branches', item: `${baseUrl}/${locale}/branches` },
      { '@type': 'ListItem', position: 3, name: `SmartCar ${isHe ? branch.nameHe : branch.nameEn}`, item: `${baseUrl}/${locale}/branches/${branch.id}` },
    ],
  };

  return (
    <div dir={isHe ? 'rtl' : 'ltr'} className="min-h-screen bg-gray-50">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }}
      />

      {/* Hero image */}
      <div className="relative h-64 sm:h-80 md:h-96 overflow-hidden">
        <Image
          src={branch.image}
          alt={isAirport ? (isHe ? 'שירות מסירת רכב של SmartCar בנתב״ג' : 'SmartCar airport car delivery service') : (isHe ? `סניף SmartCar ${city}` : `SmartCar ${city} branch`)}
          fill
          loading="eager"
          fetchPriority="high"
          sizes="100vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-black/10" />
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <h1 className="text-3xl sm:text-4xl font-bold text-white drop-shadow">
            {rentalHeading}
          </h1>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <section id="branch-quick-details" aria-labelledby="branch-quick-heading" className="bg-white rounded-2xl shadow-sm p-5 sm:p-6 mb-4">
          <h2 id="branch-quick-heading" className="text-xl font-bold text-[#0D2B2B] mb-3">
            {isAirport ? (isHe ? 'איסוף והחזרה בנתב״ג בתיאום מראש' : 'Prearranged airport pickup and return') : (isHe ? `סניף SmartCar ${city} – כתובת ושעות` : `SmartCar ${city} branch – address and hours`)}
          </h2>
          <div className="flex items-start gap-2 mb-3">
            <span className="text-[#B64916] mt-0.5 shrink-0">📍</span>
            <p className="text-[#0D2B2B] font-medium text-sm">
              {isHe ? `${branch.streetHe}, ${branch.cityHe}` : `${branch.streetEn}, ${branch.cityEn}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-gray-600 shrink-0">📞</span>
            <a href={`tel:${branch.phone}`} className="inline-flex min-h-11 items-center text-[#B64916] font-bold hover:underline">
              {branch.phone}
            </a>
          </div>
          {isAirport && (
            <div className="mt-4 border-t border-gray-100 pt-4 text-sm leading-relaxed text-gray-700">
              <p className="font-semibold text-[#0D2B2B]">{isHe ? 'משלוח ואיסוף רכב בנתב״ג: 150 ₪ לכל כיוון, בתיאום מראש 24/7.' : 'Airport car delivery and collection: ₪150 per direction, by arrangement 24/7.'}</p>
              <p className="mt-2">{isHe ? 'אין צורך להגיע לדלפק של SmartCar. מסרו את מספר הטיסה ושעת ההגעה; נציג יאשר את נקודת המפגש ואת המחיר לפני ההשכרה. המפה מציגה את שדה התעופה, לא נקודת מפגש קבועה.' : 'There is no SmartCar walk-in counter. Share your flight number and arrival time; a representative will confirm the meeting point and price before rental. The map shows the airport, not a fixed meeting point.'}</p>
            </div>
          )}
          {!isAirport && (
            <div className="mt-5 border-t border-gray-100 pt-4 text-sm text-gray-700">
              <h2 className="font-bold text-[#0D2B2B] mb-2">
                {isHe ? 'שעות פעילות הסניף' : 'Branch opening hours'}
              </h2>
              <p>{isHe ? hours.weekdaysHe : hours.weekdaysEn}: {hours.time}</p>
              <p>{isHe ? 'שישי וערבי חג' : 'Friday and holiday eves'}: {hours.fridayTime}</p>
              <p>{isHe ? 'שבת: סגור' : 'Saturday: Closed'}</p>
            </div>
          )}
        </section>

        <div className="flex gap-2 flex-wrap mb-4">
          <Link
            href={rentalHref}
            className="flex-1 bg-[#C24E17] text-white py-3 px-4 rounded-xl text-center font-bold hover:opacity-90 transition-opacity text-sm basis-full sm:basis-auto min-w-[120px] min-h-12"
          >
            {isHe ? 'בדקו רכבים ומחירים לתאריכים שלכם' : 'Check cars and prices for your dates'}
          </Link>
          <a
            href={wazeUrl(branch)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 bg-[#007DAC] text-white py-3 px-4 rounded-xl text-center font-bold hover:bg-blue-500 transition-colors text-sm min-w-[120px]"
          >
            🧭 Waze
          </a>
          <a
            href={mapsUrl(branch)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 bg-[#2D5F5F] text-white py-3 px-4 rounded-xl text-center font-bold hover:bg-[#1a3f3f] transition-colors text-sm min-w-[120px]"
          >
            🗺 {isHe ? 'מפות' : 'Maps'}
          </a>
        </div>

        <nav aria-label={isHe ? 'מחירים ואפשרויות איסוף' : 'Prices and pickup options'} className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-8">
          <Link href={`/${locale}/guide`} className="flex min-h-12 items-center rounded-xl border border-[#D5E4E4] bg-white px-4 py-3 text-sm font-semibold text-[#2D5F5F] hover:underline">
            {isHe ? 'מחירי השכרה ליום ולשבוע' : 'Daily and weekly rental prices'}
          </Link>
          <Link href={`/${locale}/services/delivery`} className="flex min-h-12 items-center rounded-xl border border-[#D5E4E4] bg-white px-4 py-3 text-sm font-semibold text-[#2D5F5F] hover:underline">
            {isHe ? 'מחירון מסירה לבית, למלון או למשרד' : 'Home, hotel and office delivery rates'}
          </Link>
          {!isAirport && (
            <Link href={`/${locale}/branches/airport`} className="flex min-h-12 items-center rounded-xl border border-[#D5E4E4] bg-white px-4 py-3 text-sm font-semibold text-[#2D5F5F] hover:underline">
              {isHe ? 'מסירת רכב בנתב״ג והחזרה לפני טיסה' : 'Ben Gurion Airport car delivery and return'}
            </Link>
          )}
        </nav>

        <p className="text-gray-700 text-lg leading-relaxed mb-8 text-start">
          {isHe ? content.bodyHe : content.bodyEn}
        </p>

        <BranchLocalGuide pathFor={pathFor} local={local} city={city} locale={locale} branchId={branch.id} vehicles={serviceVehicles('daily', fleet)} />

        <PublicRentalAdvice advice={BRANCH_RENTAL_ADVICE[branch.id]} locale={locale} />

        <section className="mb-8" aria-labelledby="branch-rental-faq">
            <JsonLd data={faqJsonLd} />
            <h2 id="branch-rental-faq" className="text-2xl font-bold text-[#0D2B2B] mb-4">
              {isHe ? `השכרת רכב ${rentalLocation} — שאלות נפוצות` : `Car rental ${rentalLocation} — common questions`}
            </h2>
            <div className="space-y-4">
              {locationFaq.map((item) => (
                <div key={item.question} className="rounded-2xl bg-white p-5 shadow-sm">
                  <h3 className="font-bold text-[#0D2B2B] mb-1">{item.question}</h3>
                  <p className="text-gray-700 leading-relaxed">{item.answer}</p>
                </div>
              ))}
            </div>
          </section>

        <Link
          href={`/${locale}/branches`}
          className="inline-flex min-h-11 items-center text-sm text-[#2D5F5F] hover:underline font-medium"
        >
          {isHe ? '← כל הסניפים ושעות הפעילות' : '← All branches and opening hours'}
        </Link>
      </div>
    </div>
  );
}
