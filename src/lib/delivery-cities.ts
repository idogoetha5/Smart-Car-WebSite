/**
 * Delivery-only landing pages: cities and regions SmartCar reaches through
 * its existing door-to-door delivery service (already advertised site-wide
 * as available "בכל הארץ" / "across Israel"), but where there is no
 * physical branch.
 *
 * These are not a substitute for the branch pages in @/lib/branches — no
 * new location, address or service is being introduced here, only a
 * dedicated URL per city/region so each can be found on its own for
 * "השכרת רכב <place>" searches. The legacy nearestBranch field points to
 * an existing pickup option; it is not a verified distance comparison and
 * must not be displayed as "the nearest branch".
 *
 * Deliberately bounded, not exhaustive: Google's spam policy treats large
 * numbers of near-identical, keyword-swapped city pages as "doorway pages,"
 * a pattern that can trigger a manual action against the whole site. This
 * list stays bounded and requires useful body copy rather than invented
 * distance, stock or location claims. Two of the
 * wider-reach searches ("הצפון" / "הדרום") are covered as single regional
 * pages instead of one entry per town — full country coverage without
 * mass-producing lookalike pages. Kept off primary navigation on purpose
 * (see the small link on /branches); indexed via sitemap.ts only.
 */

import { type BranchId } from '@/lib/branches';

export type DeliveryCitySlug =
  | 'netanya'
  | 'raanana'
  | 'petah-tikva'
  | 'rishon-lezion'
  | 'holon'
  | 'kfar-saba'
  | 'ashdod'
  | 'modiin'
  | 'haifa'
  | 'beer-sheva'
  | 'center'
  | 'north'
  | 'south';

export interface DeliveryCity {
  slug: DeliveryCitySlug;
  nameHe: string;
  nameEn: string;
  nearestBranch: BranchId;
  bodyHe: string;
  bodyEn: string;
}

/** Practical, destination-specific planning advice — no invented local branch or
 * guaranteed parking, journey time, stock, dispatch origin or delivery fee. */
export const DELIVERY_LOCAL_PLANNING: Record<DeliveryCitySlug, { he: string; en: string }> = {
  netanya: {
    he: 'אם אתם מתארחים במלון סמוך לחוף, ציינו את שם המלון, הכניסה שבה נוח להיפגש ומספר המזוודות. למשפחה שיוצאת מנתניה לטיול של כמה ימים כדאי לבחור רכב לפי מקום למטען כשכל המושבים בשימוש.',
    en: 'Staying at a hotel near the beach? Give the hotel name, a convenient entrance for handover and the number of suitcases. For a family trip from Netanya, choose a car with enough luggage room when every seat is occupied.',
  },
  raanana: {
    he: 'אם הרכב מיועד ליום עבודה ברעננה, ציינו אם המסירה צריכה להתבצע בבית, במשרד או בנקודת מפגש נגישה לידו. לרכב חלופי במהלך תיקון בקשו הצעה לתקופה הצפויה ותנאי הארכה אם התיקון מתמשך.',
    en: 'For a working day in Ra’anana, specify whether you need delivery at home, at the office or at a convenient nearby meeting point. If you need a car while yours is being repaired, ask about the expected rental period and how an extension would work.',
  },
  'petah-tikva': {
    he: 'לנסיעה לפגישות באזורי התעסוקה בפתח תקווה, אפשר לבקש מסירה ליד המשרד ולסיים בנקודה אחרת. כשנדרש רכב להובלת ציוד, מסרו את מידות הפריטים, מספר הנוסעים והזמנים שבהם הציוד זמין להעמסה.',
    en: 'For meetings in Petah Tikva’s business districts, you can request delivery by your workplace and a different return point. When carrying equipment, tell us the dimensions of the items, the number of passengers and when loading is possible.',
  },
  'rishon-lezion': {
    he: 'לנסיעות משפחתיות מראשון לציון חשוב לציין אם דרושים מושבי ילדים ומקום לעגלות ולציוד. אם המסירה וההחזרה מתוכננות בשכונות שונות, שלחו שתי כתובות מלאות כדי שנוכל לבדוק כל כיוון בנפרד.',
    en: 'Planning a family outing from Rishon LeZion? Tell us if you need child seats or space for pushchairs and luggage. If collection and return are planned in different neighbourhoods, send both full addresses so each leg can be checked separately.',
  },
  holon: {
    he: 'למעבר דירה או לסידורים בחולון, חשבו גם על גובה הרכב ומידות פתח ההעמסה, ולא רק על מספר המושבים. אם מסירה נדרשת ברחוב צפוף, תאמו נקודת מפגש חוקית ונוחה מראש.',
    en: 'For a move or errands in Holon, consider vehicle height and loading dimensions, not just its seat count. If the delivery address is on a busy street, agree on a convenient legal handover location in advance.',
  },
  'kfar-saba': {
    he: 'אם אתם צריכים רכב בכפר סבא לתקופה של עבודה זמנית או עד להגעת רכב חדש, כדאי לרשום תאריך סיום משוער ונסועה צפויה. אם התוכנית משתנה, פנו אלינו לפני מועד ההחזרה כדי לבדוק הארכה.',
    en: 'If you need a car in Kfar Saba for a temporary job or while waiting for a new vehicle, give your likely end date and expected mileage. If plans change, contact us before the return date to check an extension.',
  },
  ashdod: {
    he: 'לנסיעות עבודה באזור הנמל והתעשייה באשדוד, ציינו מראש אם אתר המסירה מוגבל לכניסה או דורש תיאום בשער. לעסק שמשנע ציוד מומלץ לבקש אישור על כושר העמסה ומידות המסחרית המוצעת.',
    en: 'For work around Ashdod’s port and industrial areas, let us know if the delivery site has restricted access or needs gate arrangements. Businesses carrying equipment should confirm the payload and dimensions of the proposed van.',
  },
  modiin: {
    he: 'אם אתם מתכננים להגיע למודיעין ברכבת ולהמשיך ברכב, ציינו את נקודת המפגש הרצויה ואת שעת ההגעה. ביציאה לטיול והחזרה במקום אחר כדאי לציין מראש גם את יעד ההחזרה ואת המשך הנסיעה.',
    en: 'If you plan to arrive in Modiin by train and continue by car, state your preferred meeting point and arrival time. When taking a trip and returning elsewhere, include the return location and your onward travel plans.',
  },
  haifa: {
    he: 'בבקשה למסירה בחיפה או בקריות ציינו את השכונה והכתובת המדויקת. אם אתם מתארחים במלון או מגיעים לביקור בעיר, תכננו מקום מפגש נגיש וציינו את שעת הגעתכם, במיוחד אם אתם ממשיכים לטיול בצפון.',
    en: 'For delivery in Haifa or the Krayot, specify the neighbourhood and exact address. If you are staying at a hotel or visiting the city, arrange an accessible meeting point and give your arrival time, particularly if you continue north.',
  },
  'beer-sheva': {
    he: 'אם באר שבע היא נקודת יציאה לטיול בנגב, ציינו כמה אנשים וציוד נוסעים ומה סוג הדרך המתוכננת. בחרו רכב שמתאים לתנאי השימוש המאושרים בחוזה, ואל תניחו שכל רכב שכור מיועד לנסיעה בשטח.',
    en: 'If Beer Sheva is your starting point for a Negev trip, tell us about the passengers, luggage and planned road conditions. Choose a vehicle suitable for the use authorised in the rental agreement; not every hire car is intended for off-road driving.',
  },
  center: {
    he: 'בנסיעה בין ערים במרכז הארץ, למשל מסירה ברמת גן והחזרה בלוד, שלחו כתובת נפרדת לכל כיוון. אם הרכב צריך להיות זמין בתחילת יום עבודה, תאמו גם שעת מסירה ומקום מפגש מתאים מראש.',
    en: 'For journeys between towns in central Israel, such as delivery in Ramat Gan and return in Lod, send a separate address for each leg. If the car is needed at the start of a working day, agree on a handover time and meeting location ahead of time.',
  },
  north: {
    he: 'אם הטיול בצפון כולל כמה מקומות לינה, מסרו את נקודת המפגש הראשונה ואת כתובת ההחזרה הסופית. למשפחה עם ציוד לטיול שווה להשוות נפח מטען ומספר מושבים בפועל לפני שמחליטים על קטגוריה.',
    en: 'If your northern Israel trip includes several overnight stops, give the first handover point and the final return address. Families with travel equipment should compare actual luggage space and seat count before choosing a car group.',
  },
  south: {
    he: 'למסירה בדרום הארץ או לטיול ארוך שמתחיל בעיר אחת ומסתיים באחרת, תכננו מראש את זמני ההגעה והחזרה ואת המרחקים הצפויים. ציינו אם אתם זקוקים לרכב גדול, למקום לציוד או לנהגים נוספים.',
    en: 'For delivery in southern Israel or a longer journey starting and ending in different cities, plan arrival and return times and expected driving distances. Tell us if you need a larger car, luggage space or additional drivers.',
  },
};

export const DELIVERY_CITIES: DeliveryCity[] = [
  {
    slug: 'netanya',
    nameHe: 'נתניה',
    nameEn: 'Netanya',
    nearestBranch: 'herzliya',
    bodyHe:
      'תושבים ואורחים בנתניה יכולים להזמין רכב מ-SmartCar בלי לצאת מהעיר: מתאמים כתובת ושעה, והרכב מגיע ומוחזר במקום, בכפוף לתיאום מראש וזמינות.',
    bodyEn:
      'Residents and visitors in Netanya can book a car from SmartCar without leaving the city: coordinate an address and time, and the vehicle is delivered and collected right there, subject to advance arrangement and availability.',
  },
  {
    slug: 'raanana',
    nameHe: 'רעננה',
    nameEn: "Ra'anana",
    nearestBranch: 'herzliya',
    bodyHe:
      'ברעננה אפשר לתאם מסירה עד הבית או המשרד בלי לנסוע לאסוף רכב, בתיאום מראש מול נציג. השירות מתאים גם למי שמגיע לפגישות עסקים באזור וגם למשפחות שצריכות רכב לכמה ימים.',
    bodyEn:
      "In Ra'anana, a car can be delivered straight to your home or office without a trip to collect it, by prior arrangement with a representative. The service works well for business visitors to the area and for families who need a car for a few days.",
  },
  {
    slug: 'petah-tikva',
    nameHe: 'פתח תקווה',
    nameEn: 'Petah Tikva',
    nearestBranch: 'herzliya',
    bodyHe:
      'בפתח תקווה ובאזור התעשייה שלה אפשר לתאם מסירה עד הכתובת, ולא צריך לנסוע לסניף. ההחזרה בסיום ההשכרה מתואמת באותו אופן.',
    bodyEn:
      "In Petah Tikva and its industrial zone, delivery can be arranged straight to your address, with no need to visit a branch. Return at the end of the rental is arranged the same way.",
  },
  {
    slug: 'rishon-lezion',
    nameHe: 'ראשון לציון',
    nameEn: 'Rishon LeZion',
    nearestBranch: 'herzliya',
    bodyHe:
      'תושבי ראשון לציון יכולים לקבל רכב עד הבית בתיאום מראש, מבלי להגיע לסניף. זמינות מדויקת נבדקת מול נציג בעת ההזמנה.',
    bodyEn:
      "Rishon LeZion residents can have a car delivered to their door by prior arrangement, without visiting a branch. Exact availability is confirmed by a representative at booking.",
  },
  {
    slug: 'holon',
    nameHe: 'חולון',
    nameEn: 'Holon',
    nearestBranch: 'herzliya',
    bodyHe:
      'בחולון אפשר לתאם מסירה והחזרה של רכב מ-SmartCar לבית או לעסק. שלחו לנו את הכתובת ואת מועדי ההשכרה, ונבדוק יחד את האפשרויות.',
    bodyEn:
      'In Holon, you can arrange SmartCar delivery and return at a home or business address. Send us the address and rental dates so we can check the options with you.',
  },
  {
    slug: 'kfar-saba',
    nameHe: 'כפר סבא',
    nameEn: 'Kfar Saba',
    nearestBranch: 'herzliya',
    bodyHe:
      'בכפר סבא אפשר לתאם מסירה עד הבית או המשרד. ספרו לנו איזה רכב אתם צריכים ולכמה זמן, ונבדוק מה פנוי לתאריכים שלכם.',
    bodyEn:
      'In Kfar Saba, delivery to your home or office can be arranged. Tell us what kind of car you need and for how long, and we will check availability for your dates.',
  },
  {
    slug: 'ashdod',
    nameHe: 'אשדוד',
    nameEn: 'Ashdod',
    nearestBranch: 'herzliya',
    bodyHe:
      'באשדוד ניתן לתאם מסירה והחזרה של רכב מ-SmartCar בכתובת הבית או העבודה, בתיאום מראש. השירות מתאים לתושבי העיר, לעובדים בנמל ובאזורי התעשייה, ולמי שיוצא מכאן לטיול לדרום.',
    bodyEn:
      "In Ashdod, delivery and return can be arranged at a home or work address, by prior arrangement. It suits city residents, workers at the port and industrial zones, and anyone heading south from here.",
  },
  {
    slug: 'modiin',
    nameHe: 'מודיעין',
    nameEn: 'Modiin',
    nearestBranch: 'herzliya',
    bodyHe:
      'צריכים רכב במודיעין? אפשר לתאם מסירה לבית או לכתובת אחרת בעיר. אם ההחזרה במקום אחר, ציינו גם אותו כדי שנוכל לבדוק את שני המיקומים.',
    bodyEn:
      'Need a car in Modiin? Delivery to your home or another address in the city can be arranged. If you plan to return it elsewhere, include that location so we can check both arrangements.',
  },
  {
    slug: 'haifa',
    nameHe: 'חיפה',
    nameEn: 'Haifa',
    nearestBranch: 'herzliya',
    bodyHe:
      'בחיפה ובקריות ניתן לתאם מסירה והחזרה של רכב מ-SmartCar בכתובת שתבחרו. מומלץ לתאם מראש עם נציג את השעה המדויקת והזמינות.',
    bodyEn:
      "In Haifa and the Krayot area, a SmartCar delivery and return can be arranged at an address of your choice. It's best to confirm the exact time and availability with a representative in advance.",
  },
  {
    slug: 'beer-sheva',
    nameHe: 'באר שבע',
    nameEn: 'Beer Sheva',
    nearestBranch: 'herzliya',
    bodyHe:
      'בבאר שבע ובנגב הצפוני ניתן לתאם מסירה של רכב מ-SmartCar עד כתובתכם, בתיאום מול נציג מראש. כדאי לקבוע זמינות ושעה מדויקת בעת ההזמנה.',
    bodyEn:
      "In Beer Sheva and the northern Negev, a SmartCar delivery to your address can be arranged with a representative in advance. It's best to confirm exact availability and timing when booking.",
  },
  {
    slug: 'center',
    nameHe: 'מרכז הארץ',
    nameEn: 'Central Israel',
    nearestBranch: 'herzliya',
    bodyHe:
      'במרכז הארץ — תל אביב, רמת גן, גבעתיים, בני ברק, לוד ורמלה ועוד — SmartCar מציעה מסירת רכב עד הכתובת שלכם, בתיאום מראש מול נציג.',
    bodyEn:
      "In central Israel — Tel Aviv, Ramat Gan, Givatayim, Bnei Brak, Lod, Ramla and more — SmartCar offers delivery to your address, coordinated with a representative in advance.",
  },
  {
    slug: 'north',
    nameHe: 'הצפון',
    nameEn: 'Northern Israel',
    nearestBranch: 'herzliya',
    bodyHe:
      'לנוסעים לצפון הארץ — חיפה, עכו, נהריה, כרמיאל, טבריה והכנרת — SmartCar מציעה מסירת רכב עד הכתובת שלכם, בתיאום מראש מול נציג. כדאי לתאם את השעה והזמינות מוקדם ככל האפשר.',
    bodyEn:
      "For trips to northern Israel — Haifa, Acre, Nahariya, Karmiel, Tiberias and the Sea of Galilee — SmartCar offers delivery to your address, coordinated with a representative in advance. It's worth confirming timing and availability as early as possible.",
  },
  {
    slug: 'south',
    nameHe: 'הדרום',
    nameEn: 'Southern Israel',
    nearestBranch: 'herzliya',
    bodyHe:
      'לנוסעים לדרום הארץ — באר שבע, אשקלון, אילת והנגב — SmartCar מציעה מסירת רכב עד הכתובת שלכם, בתיאום מראש מול נציג. מומלץ לתאם זמינות ושעה מדויקת מבעוד מועד, בהתאם למרחק מהיעד.',
    bodyEn:
      "For trips to southern Israel — Beer Sheva, Ashkelon, Eilat and the Negev — SmartCar offers delivery to your address, coordinated in advance with a representative. It's best to confirm exact availability and timing ahead of time, depending on the distance to your destination.",
  },
];

export function getDeliveryCity(slug: string): DeliveryCity | undefined {
  return DELIVERY_CITIES.find((c) => c.slug === slug);
}

export function isDeliveryRegion(city: DeliveryCity): boolean {
  return ['center', 'north', 'south'].includes(city.slug);
}

/** A service area is not an additional branch or a promise of stock. */
export function deliverySearchCopy(city: DeliveryCity, locale: string) {
  const isHe = locale === 'he';
  const where = isHe ? hePrefix('ב', city.nameHe) : city.nameEn;
  const heading = isHe
    ? `השכרת רכב ${where} – מסירה עד הבית`
    : `Car Rental in ${city.nameEn} – Delivered to Your Door`;
  return {
    heading,
    title: `${heading} | SmartCar`,
    description: isHe
      ? `השכרת רכב ${where} עם מסירה עד הבית: SmartCar מביאה את הרכב לכתובת שלכם ואוספת אותו בסוף ההשכרה. השכרה יומית או חודשית – שלחו כתובת ותאריכים ונבדוק זמינות.`
      : `Car rental in ${city.nameEn} delivered to your door: SmartCar brings the car to your address and collects it at the end. Daily or monthly – send your address and dates.`,
  };
}

/**
 * Prefixes a Hebrew place name with ל ("to") or ב ("in"), dropping a
 * leading ה (definite article) as standard orthography requires —
 * "ל" + "הדרום" is written "לדרום", never "להדרום". Names that don't start
 * with ה (עיר names, or a construct phrase like "מרכז הארץ") are untouched
 * beyond prepending the letter.
 */
export function hePrefix(prefix: 'ל' | 'ב', nameHe: string): string {
  return prefix + (nameHe.startsWith('ה') ? nameHe.slice(1) : nameHe);
}
