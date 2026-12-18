/**
 * "The driver is on the way" WhatsApp message — opened from the driver's
 * task card as a wa.me link with the text ready, so the driver only taps
 * send in WhatsApp.
 */

/** Israeli/intl phone → digits for wa.me (05x… → 9725x…). Returns '' if unusable. */
export function toWhatsAppNumber(phone: string | null | undefined): string {
  const raw = String(phone ?? '').trim();
  if (!raw) return '';
  let digits = raw.replace(/[^\d]/g, '');
  if (raw.startsWith('+')) return digits.length >= 8 ? digits : '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = `972${digits.slice(1)}`;
  return digits.length >= 8 ? digits : '';
}

const EN_SIGN_OFF = ['SmartCar — Car rental delivered to your door', 'www.smartcar.co.il/en'];

function englishGreeting(name: string, driver?: string | null) {
  const first = name.trim().split(/\s+/)[0];
  return [first ? `Hi ${first},` : 'Hi,', driver?.trim() ? `This is ${driver.trim()} from SmartCar.` : 'This is SmartCar.'];
}

export function onTheWayMessage(params: {
  locale?: 'he' | 'en';
  customerName: string;
  driverName?: string | null;
  vehicleName?: string | null;
  type: 'pickup' | 'return';
}): string {
  if (params.locale === 'en') {
    const pickup = params.type === 'pickup';
    const vehicle = params.vehicleName && params.vehicleName !== '—' ? params.vehicleName : 'car';
    return [
      ...englishGreeting(params.customerName, params.driverName), '',
      `I'm on my way to ${pickup ? 'deliver' : 'collect'} your ${vehicle}. 🚗`,
      "I'll arrive within 60 minutes.", '',
      pickup ? 'Please have your valid driving licence and ID ready.' : 'Please have the car ready and check for personal belongings.',
      'Reply here with any questions.', '', ...EN_SIGN_OFF,
    ].join('\n');
  }
  const first = params.customerName.trim().split(/\s+/)[0] || '';
  const hello = first ? `שלום ${first},` : 'שלום,';
  const me = params.driverName?.trim() ? `כאן ${params.driverName.trim()}, נציג SmartCar.` : 'כאן נציג SmartCar.';
  const car = params.vehicleName && params.vehicleName !== '—' ? ` ה${params.vehicleName}` : ' הרכב';

  const body =
    params.type === 'pickup'
      ? [
          `אני בדרך אליך עם${car} 🚗`,
          'צפי הגעה: עד 60 דקות.',
          '',
          'כדי שהמסירה תהיה מהירה ונוחה, נבקש להכין רישיון נהיגה בתוקף ותעודה מזהה.',
          'לכל שאלה או תיאום — אפשר להשיב כאן.',
        ]
      : [
          `אני בדרך לאסוף את${car} 🚗`,
          'צפי הגעה: עד 60 דקות.',
          '',
          'נבקש לוודא שהרכב זמין ולבדוק שלא נשארו בו חפצים אישיים.',
          'לכל שאלה או תיאום — אפשר להשיב כאן.',
        ];

  const closing =
    params.type === 'pickup'
      ? ['', 'נתראה בקרוב!', 'SmartCar — השכרת רכב עד הבית', 'www.smartcar.co.il/he']
      : ['', 'תודה שבחרת ב־SmartCar, נשמח לראותך שוב!', 'SmartCar — השכרת רכב עד הבית', 'www.smartcar.co.il/he'];

  return [hello, me, '', ...body, ...closing].join('\n');
}

export function onTheWayLink(phone: string | null | undefined, message: string): string | null {
  const number = toWhatsAppNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

const SIGN_OFF = ['SmartCar — השכרת רכב עד הבית', 'www.smartcar.co.il/he'];

function greeting(customerName: string): string {
  const first = customerName.trim().split(/\s+/)[0] || '';
  return first ? `שלום ${first},` : 'שלום,';
}

/** "I've arrived" — sent when the representative is at the address. */
export function arrivedMessage(params: { locale?: 'he' | 'en'; customerName: string; driverName?: string | null; type: 'pickup' | 'return' }): string {
  if (params.locale === 'en') {
    return [...englishGreeting(params.customerName, params.driverName), '',
      params.type === 'pickup' ? "I've arrived with your car. Please bring your driving licence and ID. 🚗"
        : "I've arrived to collect the car. Please meet me with the keys. 🚗",
      '', 'Thank you!', ...EN_SIGN_OFF].join('\n');
  }
  const me = params.driverName?.trim() ? `כאן ${params.driverName.trim()}, נציג SmartCar.` : 'כאן נציג SmartCar.';
  const body =
    params.type === 'pickup'
      ? 'הגעתי לכתובת ואני ממתין לך עם הרכב 🚗\nנא להביא רישיון נהיגה ותעודה מזהה.'
      : 'הגעתי לכתובת לאיסוף הרכב 🚗\nאשמח שתצא/י אליי עם המפתחות.';
  return [greeting(params.customerName), me, '', body, '', 'תודה!', ...SIGN_OFF].join('\n');
}

/** After signing: thank-you with the link to the signed form. */
export function signedCopyMessage(params: { locale?: 'he' | 'en'; customerName: string; type: 'pickup' | 'return'; pdfUrl: string }): string {
  if (params.locale === 'en') {
    const pickup = params.type === 'pickup';
    return [...englishGreeting(params.customerName), '',
      `*Signed vehicle ${pickup ? 'handover' : 'return'} form*`,
      'View or download your PDF', params.pdfUrl, '',
      pickup ? 'Have a safe trip! Reply here if you need any help.' : 'Thank you for choosing SmartCar!',
    ].join('\n');
  }
  const what = params.type === 'pickup' ? 'מסירת הרכב' : 'החזרת הרכב';
  const extra =
    params.type === 'pickup'
      ? 'נסיעה טובה! לכל שאלה במהלך השכירות אנחנו זמינים כאן.'
      : 'תודה שבחרת ב־SmartCar, נשמח לראותך שוב!';
  return [
    greeting(params.customerName),
    `*טופס ${what} חתום*`,
    'SmartCar',
    '',
    'לצפייה ולהורדה (PDF)',
    params.pdfUrl,
    '',
    extra,
  ].join('\n');
}

// Keep a working native WhatsApp link for blocked popups or offline retries.
export async function shareSignedCopy(event: { preventDefault(): void }, phone: string, params: Parameters<typeof signedCopyMessage>[0]) {
  const target = window.open('', '_blank');
  if (!target) return;
  event.preventDefault();
  target.opener = null;
  const original = params.pdfUrl;
  const token = new URL(original, window.location.origin).pathname.split('/').pop();
  const open = (pdfUrl: string) => {
    const href = onTheWayLink(phone, signedCopyMessage({ ...params, pdfUrl }));
    if (href) target.location.replace(href);
    else target.close();
  };
  try {
    const response = await fetch('/api/driver/inspection-pdf-link', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }), signal: AbortSignal.timeout(4000),
    });
    const url = response.ok ? (await response.json()).url : null;
    open(url || original);
  } catch {
    open(original);
  }
}

/** Day-before reminder for a return pickup. */
export function returnReminderMessage(params: {
  locale?: 'he' | 'en';
  customerName: string;
  dateLabel: string;
  time?: string | null;
  address?: string | null;
}): string {
  if (params.locale === 'en') {
    const when = [params.dateLabel, params.time].filter(Boolean).join(' at ');
    return [...englishGreeting(params.customerName), '',
      `A reminder that we'll collect your car tomorrow${when ? ', ' + when : ''}${params.address ? ' from ' + params.address : ''}. 🚗`,
      'Please have the car ready with the same fuel level as at handover and remove your belongings.',
      'Reply here if you need to reschedule.', '', 'Thank you!', ...EN_SIGN_OFF,
    ].join('\n');
  }
  const when = `${params.dateLabel}${params.time ? ` בשעה ${params.time}` : ''}`;
  const where = params.address ? ` מ${params.address}` : '';
  return [
    greeting(params.customerName),
    'תזכורת מ־SmartCar 🚗',
    '',
    `מחר, ${when}, נגיע לאסוף את הרכב${where}.`,
    'נבקש לוודא שהרכב זמין, עם אותה כמות דלק כמו במסירה, ושלא נשארו בו חפצים אישיים.',
    'אם צריך לשנות את המועד — אפשר להשיב כאן.',
    '',
    'תודה!',
    ...SIGN_OFF,
  ].join('\n');
}
