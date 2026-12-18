import { rentalPaths } from '@/lib/rental-paths';
import { publicPageMetadata, siteUrl } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getRentalPageVehicles } from '@/lib/rental-page-data';
import { getActiveSeasons, getAllOverrides } from '@/lib/db/pricing';
import { canonicalVehicles } from '@/lib/vehicle-canonical';
import { guidePriceExamples, guideReturnDate, GUIDE_DURATIONS } from '@/lib/rental-price-guide';
import { isoToday } from '@/lib/rental-quote';

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const isHe = locale === 'he';
  const title = isHe
    ? 'כמה עולה השכרת רכב בישראל? מחיר ליום ולשבוע | SmartCar'
    : 'Car Rental Prices in Israel – Day & Week | SmartCar';
  const description = isHe
    ? 'בדקו דוגמאות מחיר להשכרת רכב ליום ולשבוע לפי תאריך ודגם. מדריך למסירה עד הבית, נתב״ג, מסמכים וביטוח לפני ההזמנה.'
    : 'Compare dated rental price examples for one day and a week, by model. Learn about delivery, airport collection, documents and cover before requesting a rental.';
  return publicPageMetadata(locale, 'guide', title, description);
}

type Section = { id: string; qHe: string; qEn: string; bodyHe: React.ReactNode; bodyEn: React.ReactNode };

export default async function GuidePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const isHe = locale === 'he';
  const baseUrl = siteUrl();
  const pickup = guideReturnDate(isoToday(), 1);
  // If pricing or inventory cannot be read, never publish fallback prices.
  const examples = await Promise.all([getRentalPageVehicles(), getActiveSeasons(), getAllOverrides()])
    .then(([fleet, seasons, overrides]) => {
      const { pathFor } = rentalPaths(fleet);
      return guidePriceExamples(canonicalVehicles(fleet), { seasons, overrides }, pickup)
        .map(row => ({ ...row, path: pathFor(row.vehicle.id) }));
    })
    .catch(() => []);

  const sections: Section[] = [
    {
      id: 'delivery-vs-branch',
      qHe: 'השכרת רכב עד הבית מול איסוף בסוכנות — מה עדיף?',
      qEn: 'Door-to-door delivery vs. branch pickup — which is better?',
      bodyHe: (
        <>
          <p>
            ב-SmartCar אפשר לאסוף רכב באחד משלושת הסניפים (הרצליה, תל אביב או ירושלים), לקבל אותו בנתב&quot;ג בתיאום מראש, או לבקש מסירה והחזרה בכתובות שונות בכל הארץ. בחרו את האפשרות לפי הנוחות, המחיר, שעות האיסוף וההחזרה והזמינות.
          </p>
          <p>
            מסירה עד הבית יכולה להיות נוחה במיוחד כשמדובר בהשכרה דחופה, כשמגיעים עם משפחה וילדים וקשה לצאת עם כל הציוד לסניף, או כשפשוט רוצים לחסוך את זמן הנסיעה וההמתנה. חתימת החוזה, בדיקת הרכב וקבלת המפתח מתבצעות במקום, מול נציג אנושי.
          </p>
        </>
      ),
      bodyEn: (
        <>
          <p>
            With SmartCar you can collect at one of our three branches (Herzliya, Tel Aviv or Jerusalem), arrange collection at Ben Gurion Airport, or request delivery and return at different addresses across Israel. Choose based on convenience, price, collection and return times, and availability.
          </p>
          <p>
            Door-to-door delivery can be especially useful for urgent rentals, when traveling with family and children and it&apos;s hard to get to a branch with all your luggage, or simply to save the drive and the wait. The contract signing, vehicle inspection and key handover all happen on the spot, with a human representative.
          </p>
        </>
      ),
    },
    {
      id: 'airport',
      qHe: 'השכרת רכב בנתב"ג — איך זה עובד?',
      qEn: 'Car rental at Ben Gurion Airport — how does it work?',
      bodyHe: (
        <>
          <p>
            שירות המשלוח שלנו לנמל התעופה בן גוריון זמין בתיאום מראש 24/7 — נציג מתאם את נקודת המפגש בטרמינל, כך שאין צורך לעמוד בתור להסעה לסניף חיצוני. אפשר גם לאסוף רכב בכל מקום בארץ ולהחזיר אותו בנתב&quot;ג בסוף הטיול, ולהיפך.
          </p>
          <p>
            <Link href={`/${locale}/branches/airport`} className="text-[#2D5F5F] font-semibold hover:underline">
              לפרטים מלאים על שירות המסירה בנתב&quot;ג ←
            </Link>
          </p>
        </>
      ),
      bodyEn: (
        <>
          <p>
            Our Ben Gurion Airport delivery service is available by prior arrangement 24/7 — our representative coordinates a meeting point at the terminal, so there&apos;s no need to wait for a shuttle to an off-site branch. You can also pick up a vehicle anywhere in Israel and return it at the airport at the end of your trip, or the other way around.
          </p>
          <p>
            <Link href={`/${locale}/branches/airport`} className="text-[#2D5F5F] font-semibold hover:underline">
              Full details on the airport delivery service →
            </Link>
          </p>
        </>
      ),
    },
    {
      id: 'rental-vs-leasing',
      qHe: 'מה ההבדל בין השכרת רכב לליסינג?',
      qEn: 'What is the difference between renting and leasing?',
      bodyHe: (
        <>
          <p>
            השכרת רכב מיועדת לתקופה קצרה — מיום בודד ועד חודש ויותר — עם התחייבות מינימלית וגמישות מלאה בתאריכים. ליסינג הוא מסלול לטווח ארוך (בדרך כלל חודשים עד שנים), עם מחיר חודשי קבוע שכולל בדרך כלל טיפולים וביטוח, ומתאים למי שצריך רכב לתקופה ממושכת בלי לרכוש אותו — פרטי, עסקי או לצי רכבים.
          </p>
          <p>
            <Link href={`/${locale}/leasing`} className="text-[#2D5F5F] font-semibold hover:underline">
              {isHe ? 'לכל מסלולי הליסינג ←' : ''}
            </Link>
          </p>
        </>
      ),
      bodyEn: (
        <>
          <p>
            Car rental is meant for short periods — from a single day to a month or longer — with minimal commitment and full date flexibility. Leasing is a long-term arrangement (typically months to years), with a fixed monthly price that usually includes maintenance and insurance, and suits anyone who needs a vehicle for an extended period without buying it — private, business or fleet.
          </p>
          <p>
            <Link href={`/${locale}/leasing`} className="text-[#2D5F5F] font-semibold hover:underline">
              See all leasing plans →
            </Link>
          </p>
        </>
      ),
    },
    {
      id: 'new-driver',
      qHe: 'השכרת רכב לנהג חדש או צעיר',
      qEn: 'Car rental for a new or young driver',
      bodyHe: (
        <>
          <p>
            השכרה זמינה מגיל 21, גם לנהגים חדשים. נדרש רישיון נהיגה בתוקף, רישום מראש בחוזה ההשכרה וכיסוי ביטוחי מתאים. לנהג חדש או צעיר עשויה לחול תוספת, בהתאם לגיל וותק הרישיון.
          </p>
          <p>
            <Link href={`/${locale}/services/new-driver`} className="text-[#2D5F5F] font-semibold hover:underline">
              {isHe ? 'לפרטים על השכרה לנהג חדש ←' : ''}
            </Link>
          </p>
        </>
      ),
      bodyEn: (
        <>
          <p>
            Rental is available from age 21, including new drivers. A valid driving licence, advance registration in the rental agreement and suitable insurance coverage are required. A new or young driver surcharge may apply, depending on age and licence history.
          </p>
          <p>
            <Link href={`/${locale}/services/new-driver`} className="text-[#2D5F5F] font-semibold hover:underline">
              New driver rental details →
            </Link>
          </p>
        </>
      ),
    },
    {
      id: 'insurance-documents',
      qHe: 'ביטוח ומסמכים נדרשים',
      qEn: 'Insurance and required documents',
      bodyHe: (
        <>
          <p>
            כל השכרה כוללת ביטוח בסיסי, עם אפשרות להפחית או לבטל את דמי ההשתתפות העצמית בנזק. בעת איסוף הרכב יש להציג תעודת זהות או דרכון, רישיון נהיגה מקורי בתוקף וכרטיס אשראי על שם השוכר לצורך הפיקדון. לרישיון זר עשוי להידרש גם רישיון בינלאומי או תרגום רשמי.
          </p>
          <p>
            <Link href={`/${locale}/insurance`} className="text-[#2D5F5F] font-semibold hover:underline">
              לפירוט מלא של הכיסוי הביטוחי וטבלת ההשתתפות העצמית ←
            </Link>
          </p>
        </>
      ),
      bodyEn: (
        <>
          <p>
            Every rental includes basic insurance coverage, with an option to reduce or waive the damage deductible. When collecting the vehicle, present an ID card or passport, an original valid driving licence, and a credit card in the renter&apos;s name for the deposit. A foreign licence may also require an International Driving Permit or an official translation.
          </p>
          <p>
            <Link href={`/${locale}/insurance`} className="text-[#2D5F5F] font-semibold hover:underline">
              Full insurance coverage and deductible table →
            </Link>
          </p>
        </>
      ),
    },
    {
      id: 'cancellation',
      qHe: 'מדיניות ביטול',
      qEn: 'Cancellation policy',
      bodyHe: (
        <>
          <p>
            יותר מ־72 שעות לפני האיסוף — החזר מלא. 72–48 שעות לפני — חיוב של 25% מדמי השכירות הבסיסיים. 48–24 שעות לפני — 50%. פחות מ־24 שעות או אי־הופעה — 100%. שינוי תאריכים ללא חיוב אפשרי עד 48 שעות לפני האיסוף, בכפוף לזמינות.
          </p>
          <p>
            <Link href={`/${locale}/terms`} className="text-[#2D5F5F] font-semibold hover:underline">
              למדיניות הביטול המלאה ולתנאי ההשכרה ←
            </Link>
          </p>
        </>
      ),
      bodyEn: (
        <>
          <p>
            More than 72 hours before pickup — full refund. 72–48 hours before — a charge of 25% of the base rental fee. 48–24 hours before — 50%. Under 24 hours or a no-show — 100%. Date changes are free of charge up to 48 hours before pickup, subject to availability.
          </p>
          <p>
            <Link href={`/${locale}/terms`} className="text-[#2D5F5F] font-semibold hover:underline">
              Full cancellation policy and rental terms →
            </Link>
          </p>
        </>
      ),
    },
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: isHe ? 'כמה עולה השכרת רכב בישראל? מדריך מחירים ותנאים' : 'Car Rental Prices in Israel: A Practical Guide',
    description: isHe
      ? 'כל מה שצריך לדעת לפני שוכרים רכב בישראל: מסירה עד הבית, נתב"ג, ביטוח, מסמכים, נהג חדש, וההבדל בין השכרה לליסינג.'
      : 'Everything to know before renting a car in Israel: door-to-door delivery, the airport, insurance, documents, new drivers, and rental vs. leasing.',
    inLanguage: isHe ? 'he' : 'en',
    mainEntityOfPage: `${baseUrl}/${locale}/guide`,
    author: { '@type': 'Organization', name: 'SmartCar', url: `${baseUrl}/${locale}` },
    publisher: { '@type': 'Organization', name: 'SmartCar', url: `${baseUrl}/${locale}` },
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: isHe ? 'ראשי' : 'Home', item: `${baseUrl}/${locale}` },
      { '@type': 'ListItem', position: 2, name: isHe ? 'מדריך השכרת רכב' : 'Car Rental Guide', item: `${baseUrl}/${locale}/guide` },
    ],
  };

  return (
    <div
      className={`max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 ${isHe ? 'text-right' : 'text-left'}`}
      dir={isHe ? 'rtl' : 'ltr'}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }}
      />

      <p className="text-[#B64916] text-sm font-semibold uppercase tracking-widest mb-2">SmartCar</p>
      <h1 className="text-4xl font-black text-[#0D2B2B] mb-4">
        {isHe ? 'כמה עולה השכרת רכב בישראל?' : 'How Much Does Car Rental Cost in Israel?'}
      </h1>
      <p className="text-gray-600 text-base leading-relaxed mb-12 max-w-2xl">
        {isHe
          ? 'לפני ששוכרים רכב בישראל, כדאי להכיר את ההבדלים בין הדרכים השונות לעשות את זה, מה כלול בביטוח, ומה המסמכים והתנאים שיחכו לכם. הכל מרוכז כאן.'
          : 'Before renting a car in Israel, it helps to know the different ways to do it, what insurance actually covers, and which documents and terms to expect. It is all gathered here.'}
      </p>

      <section className="mb-12 rounded-2xl border border-[#D5E4E4] bg-[#F4F8F7] p-4 sm:p-6" aria-labelledby="guide-price-title">
        <h2 id="guide-price-title" className="mb-3 text-xl font-bold text-[#0D2B2B]">{isHe ? 'מחיר השכרת רכב ליום ולשבוע' : 'Rental prices for 1 day and 7 days'}</h2>
        <p className="mb-4 text-sm leading-relaxed text-gray-700">{isHe ? 'מחיר ההשכרה תלוי בדגם, תאריכים, משך ההשכרה והתנאים. בחרו דוגמה כדי לפתוח את הרכב והתאריכים המתאימים.' : 'The rental price depends on the model, dates, rental duration and terms. Select an example to open the vehicle and its dates.'}</p>
        {examples.length > 0 && <>
          <p className="mb-3 text-sm font-semibold text-[#2D5F5F]">{isHe ? 'דוגמאות לאיסוף בתאריך' : 'Example pickup date'} <time dateTime={pickup} dir="ltr">{pickup.split('-').reverse().join('.')}</time></p>
          <div className="overflow-x-auto rounded-xl border border-[#D5E4E4] bg-white">
            <table className="w-full min-w-[360px] text-sm">
              <thead className="bg-[#E6F1EF]"><tr><th scope="col" className="p-3 text-start">{isHe ? 'דגם לדוגמה' : 'Example model'}</th>{GUIDE_DURATIONS.map(days => <th key={days} scope="col" className="p-3 text-center">{isHe ? (days === 1 ? 'יום' : `${days} ימים`) : (days === 1 ? '1 day' : `${days} days`)}</th>)}</tr></thead>
              <tbody>{examples.map(row => <tr key={row.id} className="border-t border-[#D5E4E4]"><th scope="row" className="p-3 text-start"><span className="block text-xs font-normal text-gray-600">{isHe ? row.he : row.en}</span><span className="block" dir="ltr">{row.vehicle.make} {row.vehicle.model}</span></th>{GUIDE_DURATIONS.map((days, index) => <td key={days} className="p-3 text-center"><Link href={`/${locale}/rental/${row.path}?pickup=${pickup}&return=${guideReturnDate(pickup, days)}`} className="inline-flex min-h-11 items-center font-bold text-[#2D5F5F] underline underline-offset-4">₪{row.totals[index].toLocaleString(isHe ? 'he-IL' : 'en-US')}</Link></td>)}</tr>)}</tbody>
            </table>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-gray-600">{isHe ? 'סכומים לכל התקופה, לפי מנוע התמחור באתר, ללא תוספות, מסירה או פיקדון. דוגמה בלבד, בכפוף לזמינות ולאישור הצעה בכתב; לא מחיר ליסינג.' : 'Totals for the full period using the site pricing engine, excluding extras, delivery and deposit. Examples only, subject to availability and written confirmation; not leasing prices.'}</p>
        </>}
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href={`/${locale}/rental`} className="inline-flex min-h-11 items-center rounded-xl bg-[#2D5F5F] px-4 font-bold text-white">{isHe ? 'בחרו רכב ותאריכים' : 'Choose a car and dates'}</Link>
          <Link href={`/${locale}/services/monthly`} className="inline-flex min-h-11 items-center font-semibold text-[#2D5F5F] underline">{isHe ? 'השכרה לחודש' : 'Monthly rental'}</Link>
          <Link href={`/${locale}/services/delivery`} className="inline-flex min-h-11 items-center font-semibold text-[#2D5F5F] underline">{isHe ? 'מחירי מסירה ואיסוף' : 'Delivery and collection rates'}</Link>
        </div>
      </section>
      <div className="space-y-12">
        {sections.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-24">
            <h2 className="text-xl font-bold text-[#0D2B2B] mb-3">{isHe ? s.qHe : s.qEn}</h2>
            <div className="text-gray-700 leading-relaxed space-y-3">
              {isHe ? s.bodyHe : s.bodyEn}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-14 flex flex-col sm:flex-row gap-3">
        <Link
          href={`/${locale}/rental`}
          className="flex-1 text-center bg-[#C24E17] hover:bg-[#d4632a] text-white font-bold rounded-full px-6 py-3 transition-colors shadow-md"
        >
          {isHe ? 'השכר רכב עכשיו' : 'Book a Vehicle'}
        </Link>
        <Link
          href={`/${locale}/branches`}
          className="flex-1 text-center bg-[#2D5F5F] hover:bg-[#1a3f3f] text-white font-bold rounded-full px-6 py-3 transition-colors"
        >
          {isHe ? 'כל הסניפים' : 'All Branches'}
        </Link>
      </div>
    </div>
  );
}
