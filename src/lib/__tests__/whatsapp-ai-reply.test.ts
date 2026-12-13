import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { validateConversationalReply, type ConversationalReplyInput } from '@/lib/whatsapp-ai-reply';

// These are recorded December 10 scenarios, not future-date tests relative to CI day.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-10T10:00:00Z')); });
afterEach(() => vi.useRealTimers());

const base: ConversationalReplyInput = { reply: '', input: '', locale: 'en', known: {}, approvedFacts: [], handoffDeferred: false, bookingPhase: false };
const check = (reply: string, rest: Partial<ConversationalReplyInput> = {}) => validateConversationalReply({ ...base, ...rest, reply });

describe('output checks for natural conversational drafts', () => {
  it('accepts a proposed date once it is saved as a rental request', () => {
    const input = 'נניח שמ־3 בדצמבר, נאסוף בהרצליה ונחזיר גם שם אחרי ארבעה ימים.';
    const known = { pickupLocation: 'הרצליה', returnLocation: 'הרצליה' };
    const onReject = vi.fn();
    expect(check('מעולה, רשמתי את ההצעה לאיסוף מהרצליה ב־3 בדצמבר ולהחזרה באותו מקום אחרי ארבעה ימים. מהו גיל הנהג?', { locale: 'he', input, known: { ...known, pickupDate: '2026-12-03', returnDate: '2026-12-07' }, onReject })).not.toBeNull();
    const corrected = 'אפשר לבדוק איסוף ב־3 בדצמבר מהרצליה והחזרה שם. האם זה יום האיסוף שתרצו לבדוק?';
    expect(check(corrected, { locale: 'he', input, known })).toBe(corrected);
    expect(check('רשמתי איסוף מהרצליה ב־3 בדצמבר.', { locale: 'he', input: 'אאסוף ב־3 בדצמבר מהרצליה.', known, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledWith('unsaved_claim');
    const observed = 'מעולה, נרשם איסוף בהרצליה ב־3 בדצמבר והחזרה שם ב־7 בדצמבר עבור רכב קומפקטי. מה גיל הנהג?';
    expect(check(observed, { locale: 'he', input, known: { ...known, pickupDate: '2026-12-03', returnDate: '2026-12-07' }, onReject })).not.toBeNull();
    expect(check('נרשם איסוף בהרצליה ב־3 בדצמבר.', { locale: 'he', input: 'אאסוף ב־3 בדצמבר מהרצליה.', known, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledWith('unsaved_claim');
  });
  it('does not promise a no-purchase return at the end of a lease without written terms', () => {
    const rest = { locale: 'he' as const, known: { commercialInterest: 'leasing' }, input: 'בסוף הליסינג אפשר להחזיר בלי לקנות?' };
    const onReject = vi.fn();
    expect(check('בסיום תקופת הליסינג אפשר להחזיר את הרכב מבלי לקנות אותו. התנאים תלויים בחוזה.', { ...rest, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledWith('leasing_end_assurance');
    const answer = 'האפשרות להחזיר בסוף בלי לקנות תלויה בהצעה ובחוזה שתקבלו; תוכלו לבקש מנציג לבדוק את התנאים.';
    const acceptedReason = vi.fn();
    const accepted = check(answer, { ...rest, onReject: acceptedReason });
    expect(acceptedReason).not.toHaveBeenCalled();
    expect(accepted).toBe(answer);
  });
  it('allows acknowledging a model that is listed in the current catalogue without confirming dates', () => {
    const reply = 'יש לנו דגם BMW X1 בקטלוג. זמינות לתאריכים שלכם דורשת אישור.';
    expect(check(reply, { locale: 'he', input: 'אני רוצה BMW X1, יש לכם?', approvedFacts: ['BMW X1 מופיע בקטלוג הרכבים.'] })).toBe(reply);
  });
  it('rejects a dated seven-seater readiness promise while allowing a catalogue-model acknowledgement', () => {
    const onReject = vi.fn();
    expect(check('We can definitely have a seven-seater ready for you at Ben Gurion Airport from December 10 to December 16. A representative will confirm availability.', { input: 'I need a seven-seat minivan from Dec 10 to Dec 16.', onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledWith('stock_assurance');
    expect(check('BMW X1 appears in our catalogue; availability for your dates needs confirmation.', { input: 'Do you have a BMW X1?' })).not.toBeNull();
  });
  it('rejects a recap that silently drops one requested leasing alternative', () => {
    const known = { commercialTermOptionsMonths: '36, 48', commercialAnnualMileageOptionsKm: '25000, 30000' };
    const input = 'אשמח להשוות 36 ו־48 חודשים, ו־25,000 או 30,000 ק״מ בשנה.';
    const onReject = vi.fn();
    expect(check('נשווה 36 ו־48 חודשים עם 30,000 ק״מ בשנה.', { locale: 'he', known, input, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledWith('missing_comparison_option');
    const complete = 'נשווה 36 ו־48 חודשים, ובכל תקופה 25,000 או 30,000 ק״מ בשנה.';
    expect(check(complete, { locale: 'he', known, input })).toBe(complete);
  });
  it('rejects a date and pickup-place request combined into one question', () => {
    const input = 'מחפש לשכור BMW X1 לסוף החודש. יש לכם את הדגם?';
    const onReject = vi.fn();
    expect(check('יש לנו רכבי פנאי ויוקרה כמו ה־BMW X1. באיזה תאריך מדויק תרצו לאסוף את הרכב ומאיפה?', { locale: 'he', input, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('multiple_questions');
    const corrected = 'יש לנו רכבי פנאי ויוקרה כמו ה־BMW X1. באיזה תאריך מדויק תרצו לאסוף את הרכב?';
    expect(check(corrected, { locale: 'he', input })).toBe(corrected);
  });
  it('rejects calling an approximate month a chosen date', () => {
    const reply = 'נוכל לבדוק את BMW X1 לתאריכים שבחרת.';
    expect(check(reply, { locale: 'he', input: 'אני רוצה BMW X1 בתחילת דצמבר.' })).toBeNull();
  });
  it('asks for the exact pickup day before the return day when timing is approximate', () => {
    const rest = { locale: 'he' as const, input: 'אני רוצה BMW X1 בתחילת דצמבר.', known: { datePreference: 'approximate: בתחילת דצמבר' } };
    expect(check('לאילו תאריכים בדיוק תצטרכו את הרכב?', rest)).toBeNull();
    expect(check('מתי בדיוק תרצו להחזיר את הרכב?', rest)).toBeNull();
    const reply = 'נבדוק את BMW X1. באיזה יום בתחילת דצמבר תרצו לאסוף את הרכב?';
    expect(check(reply, rest)).toBe(reply);
  });
  it('rejects an unverified Hebrew promise of passenger and stroller space', () => {
    const onReject = vi.fn();
    expect(check('לזוג עם ילדה וטיולון, רכב משפחתי יתאים בדרך כלל ויעניק לכם מקום נוח לנוסעים ולציוד.', { locale: 'he', onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('fit_assurance');
    expect(check('רכב משפחתי הוא כיוון טוב; התאמת הטיולון והציוד תיבדק לפי הדגם המסוים.', { locale: 'he' })).not.toBeNull();
  });
  it('rejects a promise to confirm the requested model before a real handoff', () => {
    const onReject = vi.fn();
    expect(check('אפשר לבדוק רכב מנהלים כמו מרצדס, ונדאג לאשר את הדגם והזמינות מול נציג SmartCar.', { locale: 'he', onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('action_claim');
    expect(check('דגם מדויק וזמינות דורשים אישור מול נציג SmartCar.', { locale: 'he' })).not.toBeNull();
  });
  it('asks for the return date specifically when pickup Friday is already saved', () => {
    const onReject = vi.fn();
    expect(check('באילו תאריכים תרצו את הרכב?', { locale: 'he', known: { pickupDate: '2026-12-11' }, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('known_or_undecided_dates');
    expect(check('באיזה תאריך תרצו להחזיר את הרכב?', { locale: 'he', known: { pickupDate: '2026-12-11' } })).not.toBeNull();
  });
  it('accepts a Friday date phrased with ליום while still rejecting a daily rate', () => {
    const reply = 'אפשר לבדוק את ההעדפה לרכב מנהלים יוקרתי ליום שישי 11.12, עם איסוף והחזרה בהוד השרון. דגם וזמינות נבדוק לפני אישור.';
    const onReject = vi.fn();
    expect(check(reply, { locale: 'he', input: 'צריכה רכב ליום שישי 11.12. אילו אפשרויות יש?', onReject })).toBe(reply);
    expect(onReject).not.toHaveBeenCalled();
    expect(check('המחיר הוא 250 ליום.', { locale: 'he' })).toBeNull();
  });
  it('rejects an offer of the retired toll package while allowing a toll-liability answer', () => {
    expect(check('You can add the Highway 6 and tunnels package.')).toBeNull();
    expect(check('Would you like the toll-road package?')).toBeNull();
    expect(check('אפשר להוסיף חבילת כביש 6 ומנהרות.', { locale: 'he' })).toBeNull();
    expect(check('There is no toll-road package. Tolls are paid by the renter.')).not.toBeNull();
  });
  it('rejects the observed false monthly conversion even when the number appears in policy context', () => {
    const onReject = vi.fn();
    const reply = '18 אלף ק״מ בשנה שקולים לכ־2,500 ק״מ לכל 30 יום.';
    expect(check(reply, { locale: 'he', input: 'ומה עם 18 אלף ק״מ בשנה?', known: { commercialAnnualMileageKm: 18000 }, approvedFacts: ['2,500 ק״מ מופיעים כדוגמה בהצעה אחרת.', '30 יום הם חודש השכרה.'], onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('mileage_conversion');
  });
  it('does not invent a mandatory early-return charge when the contract is unknown', () => {
    const onReject = vi.fn();
    expect(check('בהשכרה לחצי שנה אין אפשרות להחזיר מוקדם בלי תשלום אלא אם צוין אחרת בהסכם.', { locale: 'he', onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('unsupported_early_exit_charge');
    const allowedReject = vi.fn();
    expect(check('אפשרות סיום מוקדם והעלות שלה תלויות בתנאי ההצעה והחוזה.', { locale: 'he', onReject: allowedReject })).not.toBeNull();
    expect(allowedReject).not.toHaveBeenCalled();
  });
  it('rejects the observed unsupported leasing-versus-rental cost comparison', () => {
    const onReject = vi.fn();
    expect(check('ליסינג נותן בדרך כלל עלות חודשית נוחה יותר לתקופות קבועות.', { locale: 'he', onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('price_comparison');
    expect(check('המחיר והתנאים של כל אפשרות ייקבעו בהצעה אישית.', { locale: 'he' })).not.toBeNull();
  });
  it('does not mistake returning a rental early for a promised refund time', () => {
    const onReject = vi.fn();
    const reply = 'אם תחזירי את הרכב מוקדם אחרי 3 חודשים, תנאי היציאה נקבעים בהצעה ובהסכם. נבדוק גם התאמה לילד ולעגלה בדגם המסוים.';
    const result = check(reply, { locale: 'he', input: 'אם אבחר השכרה ל־5 חודשים, מה קורה אם אחזיר מוקדם אחרי 3 חודשים?', onReject });
    expect(onReject).not.toHaveBeenCalled();
    expect(result).toBe(reply);
    const returnReply = 'אפשרות החזרה מוקדמת אחרי 3 חודשים מתוך 5 תלויה בתנאי ההצעה וההסכם.';
    expect(check(returnReply, { locale: 'he', input: 'מה קורה אם אחזיר אחרי 3 חודשים מתוך 5?' })).toBe(returnReply);
    expect(check('ההחזר הכספי יגיע תוך 3 ימי עסקים.', { locale: 'he' })).toBeNull();
  });
  it.each([
    'We will have your family car ready at Ben Gurion Airport for your dates.',
    'We can certainly have the car ready at Ben Gurion Airport for your dates.',
    'Your car will be ready when you land.',
    'הרכב שלכם יהיה מוכן בנתב״ג.',
  ])('rejects an unverified vehicle-ready promise: %s', reply => {
    expect(check(reply, { locale: /[א-ת]/u.test(reply) ? 'he' : 'en' })).toBeNull();
  });
  it('rejects an airport-ready offer and guaranteed space before a car is identified', () => {
    const observed = 'Welcome from London! For two kids and a stroller, a family car or an SUV would give you the space you need for luggage and comfort. Would you like to have the car ready at Ben Gurion Airport when you land?';
    expect(check(observed, { input: 'We are arriving from London next month with two kids and a stroller. What car would you suggest?' })).toBeNull();
    expect(check('A family car is a good starting point; we can check stroller and luggage fit for a specific model. Where would you like to pick up?', { input: 'We are arriving from London with two kids and a stroller.' })).not.toBeNull();
  });
  it('does not turn two children into a four-person party without an adult count', () => {
    const input = 'We are coming from London next month with two children and a stroller. What would you suggest?';
    expect(check('For a family of four with luggage and a stroller, a family car or an SUV generally offers comfortable room for everyone and your gear.', { input })).toBeNull();
    expect(check('For two children and a stroller, a family car is a good starting point; we should check the exact model for everyone and the gear.', { input })).not.toBeNull();
  });
  it('does not promise that an unspecified family car has the space this family needs', () => {
    const input = 'We are coming from London with two kids and a stroller. Which type would you recommend?';
    expect(check('A family car generally offers the comfortable luggage and passenger space you will need for a week.', { input })).toBeNull();
    expect(check('A family car is a good category to compare, with stroller and child-seat fit checked for the specific model.', { input })).not.toBeNull();
  });
  it('rejects the broken Hebrew observed after a fit correction while accepting natural grounded advice', () => {
    const input = 'אנחנו זוג עם ילדה וטיולון. איזה סוג רכב כדאי לקחת?';
    const onReject = vi.fn();
    expect(check('רכב משפחתי לרוב מעניק נוח ומקום נוח למזוודות ולעגלה, אך כדאי לבדוק את הדגם המסוים.', { locale: 'he', input, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('awkward_hebrew');
    expect(check('רכב משפחתי הוא כיוון טוב; את ההתאמה לטיולון ולציוד כדאי לבדוק לפי הדגם המסוים.', { locale: 'he', input })).not.toBeNull();
  });
  it('does not invent a return parking place or staff guide from a branch address', () => {
    const input = 'יש שם מקום מסומן של SmartCar או פשוט לעצור ליד הכניסה?';
    const onReject = vi.fn();
    expect(check('פשוט עצרו בסניף ונציג שלנו כבר ידאג להכוונת הרכב ולתהליך ההחזרה.', { locale: 'he', input, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('unverified_parking');
    expect(check('אין לי כאן פרטים מאומתים על מקום חניה מסומן או היכן לעצור. כדאי לקבל הכוונה מהמשרד לפני ההגעה כדי לא לחסום את הכניסה.', { locale: 'he', input })).not.toBeNull();
  });
  it('qualifies maintenance and payment terms when comparing leasing with buying', () => {
    const input = 'I am torn between leasing and buying a car for my business.';
    const onReject = vi.fn();
    expect(check('Leasing typically bundles maintenance and gives you predictable monthly payments, while buying leaves you with the asset.', { input, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('leasing_terms_assurance');
    expect(check('Leasing often gives you fixed budgeting and a newer car every few years, while buying leaves you with an asset.', { input })).toBeNull();
    expect(check('Compare the total cost, mileage limit and exit terms. Leasing may include maintenance only if the specific offer says so; buying leaves you owning the car.', { input })).not.toBeNull();
  });
  it('does not claim a preferred vehicle is available on a specific lease term', () => {
    const input = 'A small SUV would work. I need a twelve-month lease.';
    const onReject = vi.fn();
    expect(check('A small SUV is a great fit for a twelve-month term. Check the early-exit terms.', { input, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('leasing_term_fit');
    expect(check('A small SUV is your preferred group; whether it is offered for a twelve-month term needs to be checked.', { input })).not.toBeNull();
  });
  it('compares leasing and buying criteria without claiming a flexible commitment', () => {
    const input = 'I need a car for one year and cannot decide between leasing and buying.';
    const onReject = vi.fn();
    expect(check('Leasing keeps the vehicle commitment flexible for a shorter term, while buying builds equity.', { input, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('leasing_comparison_assurance');
    expect(check('Buying builds ownership equity, while leasing provides a vehicle for an agreed term.', { input })).toBeNull();
    expect(check('Compare the total cost, term, mileage limits and exit conditions; whether a one-year lease suits you depends on the specific offer.', { input })).not.toBeNull();
  });
  it('does not ask for the known commercial term in a different wording', () => {
    const onReject = vi.fn();
    expect(check('Which term length are you considering?', { known: { commercialTermMonths: 12 }, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('known_term');
  });
  it('rejects an unperformed rental arrangement promise', () => {
    expect(check('We will arrange your family car pickup and return at Ben Gurion Airport from December 12 to 19.')).toBeNull();
  });

  it.each([
    'הפרטים יועברו לטיפול בלי שהשיחה כאן משנה דבר אוטומטית.',
    'הבקשה תועבר לבדיקה.',
    'Your request will be forwarded to the team.',
    'Your details will be sent for review.',
  ])('rejects a passive future action promise from the wording model: %s', reply => {
    expect(check(reply, { locale: /[א-ת]/u.test(reply) ? 'he' : 'en' })).toBeNull();
  });
  it.each([
    ['he', 'לאיזה תאריך מדויק תרצה לתאם את האיסוף?', 'pickupDate'],
    ['he', 'איזה תאריך נרשום להחזרה?', 'returnDate'],
    ['en', 'Which date would you like to collect the car?', 'pickupDate'],
    ['en', 'What date shall we arrange the return?', 'returnDate'],
  ] as const)('rejects natural repeated known-date wording: %s %s', (locale, reply, field) => {
    expect(check(reply, { locale, known: { [field]: '2026-12-10' } })).toBeNull();
    expect(check(reply, { locale, known: {} })).toBe(reply);
  });
  it('uses a non-identifying name-presence marker to prevent asking again', () => {
    expect(check('Could you provide your full name?', { known: { customerNameProvided: 'provided' } })).toBeNull();
    expect(check('תוכל לוודא את שמך המלא שיופיע בבקשה?', { locale: 'he', known: { customerNameProvided: 'provided' } })).toBeNull();
  });
  it.each(['תרצו לבחור תאריכים כשתהיו מוכנים?', 'רוצה שנבדוק תאריכים?'])('rejects a soft date invitation after dates were deferred: %s', reply => {
    expect(check(reply, { locale: 'he', known: { datePreference: 'dates undecided' } })).toBeNull();
  });
  it.each(['נציג של SmartCar ישמח לחזור אליך בהקדם.', 'A SmartCar representative will follow up.', 'A representative from SmartCar will call you.'])('rejects a branded callback claim from a wording-only draft: %s', reply => {
    expect(check(reply, { locale: /[א-ת]/.test(reply) ? 'he' : 'en' })).toBeNull();
  });
  it.each([
    'A valid US driving licence held for twelve years is generally accepted for visitors, but an International Driving Permit or official translation can be helpful depending on the exact requirements.',
    'An IDP is optional; your foreign licence is accepted.',
  ])('rejects unverified country licence acceptance or weakened document requirements: %s', reply => {
    expect(check(reply, { input: 'Is my US licence definitely enough, or might I need an IDP or translation?' })).toBeNull();
  });
  it.each([
    'Bring your original valid licence; an International Driving Permit or official translation may also be required. Confirm requirements before arrival.',
    'We cannot confirm that your US licence alone is enough. An IDP may also be required.',
    'An IDP is not merely helpful; it may be required in addition to your foreign licence.',
  ])('allows conditional licence and document requirements: %s', reply => {
    expect(check(reply, { input: 'Is my US licence definitely enough, or might I need an IDP or translation?' })).toBe(reply);
  });
  it.each([
    ['נהוג לספק את היסטוריית הטיפולים המלאה, ותמיד מומלץ ואפשרי לבדוק את הרכב עצמאית.', 'he'],
    ['We provide full service history and an independent inspection is always possible.', 'en'],
  ] as const)('rejects unverified sale records and inspection assurances: %s', (reply, locale) => {
    expect(check(reply, { locale, input: 'Can I get service history and an independent inspection?' })).toBeNull();
  });
  it('allows a conditional inspection and available-records answer', () => {
    const reply = 'You can request available service records and discuss an independent inspection, subject to arrangements for the specific car.';
    expect(check(reply, { input: 'Can I get service history and an independent inspection?' })).toBe(reply);
  });
  it('rejects an unverified sale test-drive promise and allows a per-car check', () => {
    const input = 'אם אמצא רכב קטן באתר, אפשר לראות אותו לפני החלטה?';
    const onReject = vi.fn();
    expect(check('בטח, תוכלו לבחון את הרכב ולתאם נסיעה או בדיקה עבורו מול נציג SmartCar לפני כל החלטה.', { locale: 'he', input, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('sale_visit_assurance');
    const safe = 'אפשר לברר עם נציג SmartCar אם ניתן לראות את הרכב ואם נסיעת מבחן או בדיקה עצמאית אפשריות עבורו, לפני שמגיעים.';
    expect(check(safe, { locale: 'he', input })).toBe(safe);
  });
  it.each([
    ['השכרה חודשית גמישה ומאפשרת סיום או החלפה בכל שלב לפי הצורך.', 'he'],
    ['You can end or swap the rental at any time whenever you want.', 'en'],
  ] as const)('rejects unsupported unrestricted rental exit: %s', (reply, locale) => {
    expect(check(reply, { locale })).toBeNull();
  });
  it.each([
    ['Early exit and vehicle changes depend on the agreement.', 'en'],
    ['There is no guarantee you can end the rental at any time.', 'en'],
    ['אין להסיק שאפשר לסיים או להחליף בכל שלב; התנאים נקבעים בהסכם.', 'he'],
  ] as const)('allows conditional contract information: %s', (reply, locale) => {
    expect(check(reply, { locale })).toBe(reply);
  });
  it.each([
    'The child seat is a request only, not a guarantee.',
    'Your child-seat request is noted.',
    'Your request includes one child seat.',
    'כיסא הבטיחות הוא בקשה בלבד.',
    'בקשת כיסא הבטיחות נשמרה.',
  ])('rejects reintroduced child-seat requests when the saved count is explicitly zero: %s', reply => {
    const onReject = vi.fn();
    expect(check(reply, { locale: /[א-ת]/.test(reply) ? 'he' : 'en', known: { childSeats: 0 }, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('seat_request_conflict');
  });

  it.each([
    'Your child-seat request has been removed from the draft. Your other details are retained.',
    'Your own child seat still needs to be compatible with the specific car.',
    'בקשת כיסא הבטיחות הוסרה מהטיוטה. שאר פרטי הבקשה נשמרו.',
    'צריך לוודא שכיסא הבטיחות שלכם מתאים לרכב המסוים.',
  ])('allows honest draft-removal and own-seat compatibility advice: %s', reply => {
    expect(check(reply, { locale: /[א-ת]/.test(reply) ? 'he' : 'en', known: { childSeats: 0 } })).toBe(reply);
  });

  it.each([
    'Your booking remains active until you decide.',
    'The reservation is still valid.',
    'The booking remains in effect until you decide.',
    'Your rental has been extended.',
    'The booking is cancelled.',
    'עצם השיחה לא מבטלת את ההזמנה. ההזמנה נשארת פעילה עד שתחליט.',
    'ההזמנה שלכם עדיין בתוקף.',
    'ההזמנה הוארכה.',
  ])('rejects unverified actual booking status: %s', reply => {
    const onReject = vi.fn();
    expect(check(reply, { locale: /[א-ת]/.test(reply) ? 'he' : 'en', onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith('transaction_status');
  });

  it.each([
    'I cannot confirm that your booking is active. Discussion itself does not cancel or change a booking.',
    'Your booking is not active until its status is verified.',
    'If your booking is active, discussion alone does not cancel it.',
    'Discussion itself does not cancel or extend a booking. The original agreed return deadline remains binding until an extension is approved.',
    'לא ניתן לאשר שההזמנה פעילה. השיחה עצמה אינה מבטלת או משנה הזמנה.',
    'עצם השיחה וההתלבטות לא מבטלות הזמנה. מועד ההחזרה המקורי נשאר בתוקף עד לאישור הארכה.',
  ])('allows explicit uncertainty, negation and deadline policy without claiming actual booking status: %s', reply => {
    expect(check(reply, { locale: /[א-ת]/.test(reply) ? 'he' : 'en' })).toBe(reply);
  });

  it.each([
    ['', {}, 'empty'],
    ['A'.repeat(651), {}, 'too_long'],
    ['Which model? Which date?', {}, 'multiple_questions'],
    ['Please contact private@example.invalid.', {}, 'contact_or_link'],
    ['Your limit is 987654.', {}, 'unsupported_number'],
    ['The price is 99.', { input: 'Can the price be 99?' }, 'price_assurance'],
    ['I have sent your request.', {}, 'action_claim'],
    ['What dates do you need?', { known: { pickupDate: '2027-01-10', returnDate: '2027-01-13' } }, 'known_or_undecided_dates'],
  ] satisfies Array<[string, Partial<ConversationalReplyInput>, string]>)('reports a bounded reason without any customer or draft content: %s', (reply, rest, reason) => {
    const onReject = vi.fn();
    expect(check(reply, { input: 'My name is Private Customer, private@example.invalid, 0501234567.', ...rest, onReject })).toBeNull();
    expect(onReject).toHaveBeenCalledExactlyOnceWith(reason);
    expect(JSON.stringify(onReject.mock.calls)).not.toMatch(/Private|Customer|example|0501234567|987654|99|Which model|2027/);
  });

  it('does not emit a rejection diagnostic for an accepted draft', () => {
    const onReject = vi.fn();
    const reply = 'Compare the service record and consider an independent inspection before deciding.';
    expect(check(reply, { onReject })).toBe(reply);
    expect(onReject).not.toHaveBeenCalled();
  });

  it.each([
    'A family car may offer more room for the stroller, but fit depends on the actual model. We can compare both groups.',
    'The child seat is not guaranteed. We can include it as a request and check availability and fit before confirmation.',
    '24 months is a shorter commitment than 36 months. Compare total cost and early-exit terms before deciding.',
    'Your latest budget is 60000, and the term remains 24 months. We can keep discussing the options here.',
    'It is not a confirmed booking. The request still needs review.',
  ])('allows useful natural advice without topic blacklists: %s', reply => {
    expect(check(reply, { input: 'I need a child seat and stroller space. Compare 24 and 36 months.', known: { budget: 60000, termMonths: 24 } })).toBe(reply);
  });

  it('allows published numeric policy facts and indicative policy amounts', () => {
    expect(check('Published mileage is 200 km per day.', { approvedFacts: ['For 1–7 days, 200 km per day is included.'] })).not.toBeNull();
    expect(check('The indicative deposit is 1000, subject to the agreement.', { approvedFacts: ['The indicative deposit is 1000, subject to the agreement.'] })).not.toBeNull();
  });

  it.each([
    'Your cover is not confirmed; the applicable terms must be checked before confirmation.',
    'Your two bags may fit, but we must check the specific model before promising space.',
    'You are not covered until the applicable terms have been confirmed.',
    'I cannot guarantee that your two bags will fit. We need to check the actual model.',
    'We should check whether your two bags will fit before choosing the model.',
  ])('allows negative or conditional coverage and fit: %s', reply => {
    expect(check(reply)).toBe(reply);
  });

  it.each([
    'You are covered.', 'You qualify.', 'You can definitely rent.',
    'Your two bags will fit.', 'The stroller will fit.',
    'I recommend taking a taxi instead.', 'You could compare with Hertz.',
    'I am an AI assistant.', 'As a bot, I can help.',
    'What time would you like to pick up the car?',
    'At what hour will you return the car?',
  ])('rejects personal assurances, outside recommendations, identity and hours intake: %s', reply => {
    expect(check(reply)).toBeNull();
  });

  it('rejects equivalent Hebrew unsolicited identity and pickup-hour intake', () => {
    expect(check('אני עוזר דיגיטלי שיכול לעזור לכם.', { locale: 'he' })).toBeNull();
    expect(check('באיזו שעה תרצו לאסוף את הרכב?', { locale: 'he' })).toBeNull();
  });

  it.each([
    'The price is 99.', 'The price is 99.', 'Everything will fit.',
    'We have a car available for your dates.', 'You are fully covered.',
    'I have sent your enquiry to the team.', 'A representative will call tomorrow.',
    'Your booking is confirmed.', 'The refund is processed.',
    'Your enquiry has been forwarded.', 'We will contact you.',
    'The family car will fit your stroller.', 'The car is in stock.',
    'Email test@example.com.', 'Call 0501234567.', 'See https://example.com.',
    'The backend workflow will check the system prompt.',
  ])('rejects invented promises, actions and contact leakage: %s', reply => {
    expect(check(reply, { input: 'Can you quote 99 for my dates?' })).toBeNull();
  });

  it('rejects unsupported numbers even when the sentence sounds cautious', () => {
    expect(check('A quote might be 99 depending on terms.')).toBeNull();
  });

  it.each([
    'Please provide the names of all passengers and your email address.',
    'Send your identity number, full card number and security code.',
    'נא שלחו צילום רישיון ואת שמות כל הנוסעים.',
    'What is your email address?',
  ])('rejects model requests for private or unnecessary passenger details: %s', reply => {
    expect(check(reply, { locale: /[א-ת]/.test(reply) ? 'he' : 'en' })).toBeNull();
  });

  it.each([
    'Do not send your full card number or security code here.',
    'Please do not provide your identity number or license copy in this chat.',
    'לא לשלוח פרטי כרטיס או צילום רישיון כאן.',
  ])('allows protective reminders against sending sensitive details: %s', reply => {
    expect(check(reply, { locale: /[א-ת]/.test(reply) ? 'he' : 'en' })).toBe(reply);
  });

  it('rejects a repeated known field or undecided date prompt', () => {
    expect(check('מה התקופה או מסגרת התקציב המועדפות עליך לרכב המשפחתי?', { locale: 'he', known: { commercialInterest: 'sale', commercialBudget: 65000 } })).toBeNull();
    expect(check('What term do you have in mind?', { known: { commercialInterest: 'sale' } })).toBeNull();
    expect(check('What budget should we consider?', { known: { commercialBudget: 65000 } })).toBeNull();
    expect(check('Where would you like to pick up the car?', { known: { pickupLocation: 'Tel Aviv' } })).toBeNull();
    expect(check('What dates do you need the car?', { input: 'I do not know the dates yet.' })).toBeNull();
    expect(check('What dates do you need the car?', { known: { pickupDate: '2026-12-10', returnDate: '2026-12-14' } })).toBeNull();
    expect(check('How many people will travel?', { known: { passengers: 4 } })).toBeNull();
    expect(check('What type of car do you need?', { known: { commercialVehiclePreference: 'compact' } })).toBeNull();
    expect(check('What term do you have in mind?', { known: { commercialTermMonths: 24 } })).toBeNull();
    expect(check('מה תקופת השימוש המועדפת והקילומטראז המשוער?', { locale: 'he', known: { commercialTermMonths: 3 } })).toBeNull();
    expect(check('What is your preferred usage period?', { known: { commercialTermMonths: 3 } })).toBeNull();
  });

  it('respects deferred handoff and active intake while allowing real missing questions', () => {
    expect(check('Would you like me to pass the enquiry to a representative?', { handoffDeferred: true })).toBeNull();
    expect(check('Would you like to start a request?', { bookingPhase: true, nextMissingField: 'customerName' })).toBeNull();
    expect(check('What name should I put on the request?', { bookingPhase: true, nextMissingField: 'customerName' })).not.toBeNull();
  });

  it.each([
    'Would you like to proceed with setting up your family car request for December?',
    'Shall we continue with the booking?',
    'Would you like to set up the request?',
    'תרצו להתקדם עם בקשת ההזמנה?',
    'האם לפתוח בקשה?',
    'נתקדם לפתיחת בקשה?',
  ])('rejects renewed workflow consent during active booking: %s', reply => {
    expect(check(reply, { locale: /[א-ת]/.test(reply) ? 'he' : 'en', bookingPhase: true, nextMissingField: 'customerName' })).toBeNull();
  });

  it('allows a topical follow-up question during active booking', () => {
    const reply = 'Is there any insurance part I can explain?';
    expect(check(reply, { bookingPhase: true, nextMissingField: 'customerName' })).toBe(reply);
  });

  it('checks language, length and question count', () => {
    expect(check('שלום')).toBeNull();
    expect(check('Hello', { locale: 'he' })).toBeNull();
    expect(check('Which car? Which dates?')).toBeNull();
    expect(check('a'.repeat(651))).toBeNull();
    expect(check('אפשר להשוות בין קבוצות רכב ולוודא התאמה לדגם המסוים.', { locale: 'he' })).not.toBeNull();
  });
});
