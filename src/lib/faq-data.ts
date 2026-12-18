// Plain data, deliberately not colocated in FaqSection.tsx (a 'use client'
// component): importing a named export from a client-boundary module into
// a Server Component breaks under Next.js's RSC build — the export isn't a
// plain array at server-render time, so page.tsx's `.map()` over it for
// FAQPage JSON-LD threw "not a function" while prerendering /en. Keeping
// the data in a server-safe module lets both sides import the same source
// without crossing that boundary.

export type FaqItem = {
  q: string;
  a: string;
  learnMoreHref?: string;
  learnMoreLabel?: string;
};

export const FAQ_HE: FaqItem[] = [
  {
    q: 'מאיזה גיל ניתן לשכור רכב?',
    a: 'השכרה זמינה מגיל 21, גם לנהגים חדשים וצעירים. נדרש רישיון נהיגה בתוקף, רישום מראש בחוזה ההשכרה וכיסוי ביטוחי מתאים. התנאים, התוספת האפשרית ומגבלות קבוצת הרכב נקבעים לפי גיל הנהג והוותק שלו, והנהיגה כפופה למגבלות הדין החלות עליו.',
  },
  {
    q: 'האם כיסוי ביטוחי כלול במחיר ההשכרה?',
    a: 'כל השכרה כוללת את הביטוח או הכיסוי הביטוחי הבסיסי המפורט בהצעה ובחוזה ההשכרה. ניתן להוסיף הפחתה או ביטול של דמי השתתפות בנזק, בכפוף לתנאים ולחריגים. לנהג חדש או צעיר עשויה לחול תוספת.',
    learnMoreHref: '/insurance',
    learnMoreLabel: 'לפרטים מלאים על הביטוח',
  },
  {
    q: 'אילו מסמכים צריך להציג בעת איסוף הרכב?',
    a: 'תעודת זהות או דרכון, רישיון נהיגה מקורי בתוקף וכרטיס אשראי על שם השוכר לצורך הפיקדון. כל נהג נוסף צריך להציג רישיון ולהירשם בחוזה לפני הנהיגה. לנהג עם רישיון זר עשוי להידרש גם רישיון בינלאומי או תרגום רשמי, בהתאם לסוג הרישיון.',
    learnMoreHref: '/insurance',
    learnMoreLabel: 'ראה רשימת מסמכים מלאה',
  },
  {
    q: 'אפשר לקבל ולהחזיר את הרכב במקומות שונים?',
    a: 'כן. ניתן למסור ולהחזיר רכב בסניפים או בכתובות שונות בארץ, בתיאום מראש ובכפוף לזמינות. המחיר נקבע לפי הכתובות והשעות ויאושר על ידי נציג.',
  },
  {
    q: 'מהי מדיניות הביטול?',
    a: 'מדיניות הביטול הקנונית היא זו שבעמוד תנאי ההשכרה: יותר מ־72 שעות לפני האיסוף — החזר מלא; 72–48 שעות — 25% מדמי השכירות הבסיסיים; 48–24 שעות — 50%; פחות מ־24 שעות או אי־הופעה — 100%. שינוי תאריכים ללא חיוב אפשרי עד 48 שעות לפני האיסוף, בכפוף לזמינות.',
    learnMoreHref: '/terms', learnMoreLabel: 'למדיניות הביטול המלאה',
  },
  {
    q: 'איך עובדת השכרת רכב בנתב"ג?',
    a: 'סמארט קאר מציעה מסירה והחזרה של רכב בנתב״ג בתיאום מראש, 24 שעות ביממה, בתוספת 150 ₪ לכל כיוון. אין דלפק קבוע בשדה. שלחו מספר טיסה ושעת נחיתה כדי שנציג יאשר נקודת מפגש ואת המחיר, כולל תוספת שבת אם חלה.',
    learnMoreHref: '/branches/airport',
    learnMoreLabel: 'לפרטים על מסירה והחזרה בנתב״ג',
  },
  {
    q: 'מה ההבדל בין השכרת רכב לליסינג?',
    a: 'אפשר לשכור רכב ליום, לשבוע, לחודש או לכמה חודשים. ליסינג מתאים בדרך כלל לתקופה ארוכה יותר. לפני שבוחרים כדאי להשוות את המחיר לכל התקופה, מכסת הקילומטרים, הכיסוי ותנאי ההארכה.',
    learnMoreHref: '/leasing',
    learnMoreLabel: 'לכל מסלולי הליסינג',
  },
  {
    q: 'איפה אפשר לאסוף רכב של סמארט קאר בישראל?',
    a: 'לסמארט קאר שלושה סניפים. בתל אביב הסניף ברחוב הירקון 112, בהרצליה ברחוב רמת ים 122 ליד מלון דן אכדיה ובירושלים ברחוב המלך דוד 8 ליד ממילא. אפשר לתאם מראש גם מסירה בנתב״ג או במלון.',
    learnMoreHref: '/branches',
    learnMoreLabel: 'כתובות ושעות פתיחה',
  },
  {
    q: 'איך מזמינים רכב שכור למלון בישראל?',
    a: 'שלחו את שם המלון, הכתובת המלאה, תאריך ושעה למסירה ופרטי ההחזרה. נציג יבדוק זמינות ויאשר את עלות המסירה והאיסוף לפי הכתובות. אם מגיעים עם ילדים, ציינו גם את מספר המזוודות ומושבי הבטיחות.',
    learnMoreHref: '/services/delivery',
    learnMoreLabel: 'מחירון מסירה ואיסוף',
  },
  {
    q: 'אפשר לשכור רכב לחודש בלי ליסינג?',
    a: 'כן. בקשו הצעה בכתב לתאריכים המדויקים וציינו את הקילומטרים הצפויים, הנהגים ונקודות המסירה וההחזרה. אם מועד החזרה עוד לא סופי, בדקו מראש איך מתומחרים ימי הארכה.',
    learnMoreHref: '/services/monthly',
    learnMoreLabel: 'השכרת רכב לחודש',
  },
  {
    q: 'איך בוחרים רכב לשבעה או שמונה נוסעים עם מזוודות?',
    a: 'ספרו גם את הנהג וציינו כמה מזוודות, עגלות ומושבי בטיחות תביאו. כשכל שורות המושבים פתוחות נשאר פחות מקום למטען, לכן כדאי לבקש מנציג לאשר מראש את סידור המושבים ונפח תא המטען.',
    learnMoreHref: '/services/8-seater',
    learnMoreLabel: 'רכבים לשמונה נוסעים',
  },
];

export const FAQ_EN: FaqItem[] = [
  {
    q: 'What is the minimum age to rent a vehicle?',
    a: 'Rental is available from age 21, including new and young drivers. A valid driving licence, advance registration in the rental agreement and suitable coverage are required. Terms, possible surcharges and vehicle-group restrictions depend on the driver\'s age and licence history. All legal driving restrictions continue to apply.',
  },
  {
    q: 'Is insurance cover included in the rental price?',
    a: 'Each rental includes the basic protection described in the quote and rental agreement. An option to reduce or waive damage participation may be available, subject to conditions and exclusions. A new or young driver surcharge may apply.',
    learnMoreHref: '/insurance',
    learnMoreLabel: 'Full insurance details →',
  },
  {
    q: 'Which documents must be presented when collecting the vehicle?',
    a: 'Please present an ID card or passport, an original valid driving licence and a credit card in the renter\'s name for the deposit. Every additional driver must present a licence and be added to the agreement before driving. Drivers with a foreign licence may also need an International Driving Permit or official translation, depending on the licence.',
    learnMoreHref: '/insurance',
    learnMoreLabel: 'See full document checklist →',
  },
  {
    q: 'Can the vehicle be collected and returned at different locations?',
    a: 'Yes. Delivery and return may be arranged at branches or different addresses in Israel, subject to advance coordination and availability. The price is based on the locations and times and will be confirmed by a representative.',
  },
  {
    q: 'What is the cancellation policy?',
    a: 'The canonical cancellation policy is on the Rental Terms page: more than 72 hours before pickup — full refund; 72–48 hours — 25% of the base rental fee; 48–24 hours — 50%; under 24 hours or a no-show — 100%. Date changes are free up to 48 hours before pickup, subject to availability.',
    learnMoreHref: '/terms', learnMoreLabel: 'Full cancellation policy →',
  },
  {
    q: 'How does car rental at Ben Gurion Airport work?',
    a: 'Send your flight number and arrival time in advance. A SmartCar representative will confirm the meeting point at Ben Gurion Airport (TLV). There is no walk-in desk. Pickup and return are available 24/7 by arrangement for ₪150 each way. Ask us to confirm the total for your dates, including any Saturday surcharge.',
    learnMoreHref: '/branches/airport',
    learnMoreLabel: 'Airport pickup and return →',
  },
  {
    q: 'What is the difference between renting and leasing?',
    a: 'You can rent a car for a day, a week, a month or several months. Leasing usually involves a longer commitment. Compare the total cost, mileage allowance, insurance and extension terms for the dates you need.',
    learnMoreHref: '/leasing',
    learnMoreLabel: 'See all leasing plans →',
  },
  {
    q: 'Where can I pick up a SmartCar rental in Israel?',
    a: 'SmartCar has three branches in Israel. Collect at 112 HaYarkon Street in Tel Aviv, 122 Ramat Yam Street by the Dan Accadia Hotel in Herzliya or 8 King David Street near Mamilla in Jerusalem. Airport pickup and hotel delivery are available by arrangement.',
    learnMoreHref: '/branches',
    learnMoreLabel: 'Branch hours and directions',
  },
  {
    q: 'Can SmartCar deliver a rental car to my hotel in Israel?',
    a: 'Yes, by prior arrangement. Send the hotel name, full address, date, time and return location. A representative will check availability and confirm delivery and collection charges. Include any child seats and luggage when asking which car will fit.',
    learnMoreHref: '/services/delivery',
    learnMoreLabel: 'Hotel delivery rates',
  },
  {
    q: 'Can I rent a car in Israel for a month without leasing?',
    a: 'Yes. Request a written quote for your exact dates and include the estimated distance, drivers and pickup and return locations. If your departure date could change, ask how to extend the rental and what additional days would cost.',
    learnMoreHref: '/services/monthly',
    learnMoreLabel: 'Monthly car rental',
  },
  {
    q: 'Will seven or eight passengers and their luggage fit in one car?',
    a: 'Count the driver, then tell us how many large bags, strollers and child seats you need. With the last row in use, luggage space varies by model. Ask SmartCar to confirm the seating layout and boot space before you travel.',
    learnMoreHref: '/services/8-seater',
    learnMoreLabel: 'Eight-seat rental options',
  },
];
