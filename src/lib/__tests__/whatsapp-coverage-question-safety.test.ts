import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRebuiltBotReply, isRebuiltSafetyMessage, type RebuildState, type RebuildStore } from '@/lib/whatsapp-rebuild';

// These recorded scenarios contain explicit Dec 9, 2026 dates. Pin the test clock, not production.
beforeEach(() => vi.setSystemTime(new Date('2026-12-08T10:00:00Z')));
afterEach(() => vi.useRealTimers());

function conversation() {
  let state: RebuildState | null = null;
  const create = vi.fn(async () => 'unexpected');
  const store: RebuildStore = {
    isSimulation: true, loadState: async () => state,
    saveState: async (_phone, next) => { state = structuredClone(next); },
    activeBooking: async () => null, createRentalRequest: create, readTurn: async () => null,
  };
  return { send: (input: string) => getRebuiltBotReply('fictional-coverage-question', input, store), create };
}

describe('coverage questions keep rental intake separate from actual incidents', () => {
  it.each([
    ['Hi, I would like to rent a family car from Herzliya on 9 December 2026 and return it in Tel Aviv on 12 December 2026. I am 36, travelling with my partner and our child, with one suitcase.', 'My name is Avery Demo. I prefer to keep this on WhatsApp without email.', 'One more change: please return it on 13 December 2026 in Tel Aviv. Before I confirm, does the basic cover include accident damage, and can I assume there is no excess?', /subject to an excess/i],
    ['אני רוצה לשכור רכב משפחתי מ-9/12 עד 12/12, איסוף מהרצליה והחזרה בתל אביב. אני בן 36, נוסע עם בת הזוג שלי והילד שלנו, עם מזוודה אחת.', 'השם הוא אורי בדיקה. לא רוצה למסור מייל.', 'עוד שינוי: נחזיר ב-13 בדצמבר 2026 בתל אביב. לפני שאני מאשר, האם הביטוח הבסיסי כולל נזקי תאונה והאם אין השתתפות עצמית?', /השתתפות עצמית/u],
  ])('answers cover/excess and retains the corrected request without a handoff: %s', async (opening, name, policy, answer) => {
    const chat = conversation();
    await chat.send(opening);
    await chat.send(name);
    const result = await chat.send(policy);
    expect(result.source).not.toBe('safety');
    expect(result.escalate).not.toBe(true);
    expect(result.state.handedOff).not.toBe(true);
    expect(result.state.step).toBe('rental_extras');
    expect(result.state.booking).toMatchObject({ passengers: 3, luggage: 1, pickupDate: '2026-12-09', returnDate: '2026-12-13' });
    expect(result.reply).toMatch(answer);
    expect(result.state.booking.returnDate).toBe('2026-12-13');
    expect(chat.create).not.toHaveBeenCalled();
  });

  it.each([
    'Does basic insurance cover accident damage?',
    'What does the cover include for a collision?',
    'האם הכיסוי כולל נזקי תאונה?',
    'מה הביטוח מכסה בתאונה?',
  ])('does not route a general coverage question to safety: %s', input => {
    expect(isRebuiltSafetyMessage(input)).toBe(false);
  });

  it.each([
    'Does insurance cover accident damage? I crashed my rental car today.',
    'I crashed my rental car and does insurance cover accident damage?',
    'Does insurance cover accident damage, my rental car was hit just now.',
    'What does insurance cover after the accident?',
    'Does insurance cover accident damage? My rental car has a flat tyre.',
    'Does insurance cover accident damage? My rental car will not start, I need a tow now.',
    'האם הביטוח כולל נזקי תאונה? עכשיו עברתי תאונה עם הרכב השכור.',
    'עברתי תאונה ברכב השכור והאם הביטוח כולל נזקי תאונה?',
    'מה הביטוח מכסה אחרי התאונה?',
    'האם הביטוח כולל נזקי תאונה? יש פנצ׳ר ברכב השכור.',
  ])('preserves current collision and breakdown safety beside coverage wording: %s', async input => {
    expect(isRebuiltSafetyMessage(input)).toBe(true);
    const result = await conversation().send(input);
    expect(result.source).toBe('safety');
    expect(result.escalate).toBe(true);
    expect(result.state.handoffKind).toBe('safety');
    expect(result.reply).toContain('09-9509757');
  });
});

describe('incident priority is based on what actually happened', () => {
  it.each([
    'במידה ואין תאונה האם הפיקדון חוזר?',
    'ואם לא הייתה תאונה אני מקבל את הפיקדון בחזרה?',
    'רק מבררת, לא קרתה לי תאונה.',
    'לא עברנו תאונה ולא נגרם נזק לרכב השכור',
    'בלי תאונה, תוך כמה זמן משתחרר הפיקדון?',
    'אם חלילה תהיה תאונה כמה משלמים?',
    'כמה ההשתתפות העצמית בתאונה?',
    'מבקש הצעת מחיר עם ביטוח נזקי תאונה',
    'אני צריך ביטוח נגד תאונה וגניבה',
    'Is my rental car covered for damage in the event of an accident?',
    'We want accidental damage coverage on our rental car',
    'Does your rental include damage protection in case of an accident?',
    'Is there insurance for my rental in case of accident damage?',
    'What is the deposit if there is no accident?',
    'We did not have an accident. Can we extend?',
    'I need a van. Please quote insurance with the excess in the event of an accident.',
    'Please include collision damage waiver and breakdown cover for my rental.',
    'Is there an excess in case of a collision?',
    'What do I pay if my rental car is damaged?',
    'אם הרכב השכור ניזוק כמה אני משלם?',
    'I accidentally selected the wrong date.',
    'Can I book a car with accident insurance?',
    'What if I have an accident?',
    'If we have a crash, is the excess refundable?',
    'I would like a quote.\nCoverage for damage to my rental car in the event of a collision.',
  ])('keeps a non-incident out of both safety gates: %s', async input => {
    expect(isRebuiltSafetyMessage(input)).toBe(false);
    const result = await conversation().send(input);
    expect(result.source).not.toBe('safety');
    expect(result.state.handoffKind).not.toBe('safety');
    expect(result.state.safetyAlertAt).toBeUndefined();
    expect(result.reply).not.toMatch(/גורמי החירום|emergency services|do not continue driving/iu);
  });

  it.each([
    'תאונה',
    'עברתי תאונה ואין נפגעים',
    'לא היתה תאונה אבל מישהו נכנס בי בחניה',
    'מה עושים במקרה של תאונה? עכשיו עשיתי תאונה',
    'אם אין תאונה הפיקדון חוזר? הרכב השכור נשרט עכשיו.',
    'אין תאונה, הרכב לא מניע',
    'לא עברתי תאונה אבל הרכב השכור ניזוק',
    'No accident, but my rental car was hit.',
    'Accident!',
    'No accident, but the car has a flat tire.',
    'I accidentally crashed my rental car.',
    'What if I have an accident? I just crashed.',
    'I had an accident and need to know the insurance excess.',
    'There was no collision, but someone hit my car.',
    'What is covered in the event of an accident? We just had a collision.',
    'My rental car was damaged. What is the excess in the event of an accident?',
    'Please send a quote. '.repeat(52) + 'I crashed my rental car.',
  ])('preserves immediate safety for a separate real report: %s', async input => {
    expect(isRebuiltSafetyMessage(input)).toBe(true);
    const result = await conversation().send(input);
    expect(result.source).toBe('safety');
    expect(result.escalate).toBe(true);
    expect(result.state.handoffKind).toBe('safety');
  });
});

it('clarifies an unspecified amount rather than promising a refund', async () => {
  const result = await conversation().send('אם אין תאונה אקבל את הכסף חזרה?');
  expect(result.reply).toMatch(/פיקדון.*השתתפות/);
  expect(result.escalate).toBe(false);
});

it('answers an insurance checklist without accident instructions', async () => {
  const result = await conversation().send('Please quote a van with insurance including theft and excess in the event of an accident. What is included? What is the mileage limit? Is delivery possible?');
  expect(result.reply).toMatch(/insurance|cover|excess/i);
  expect(result.reply).not.toMatch(/emergency services|do not continue driving/iu);
  expect(result.state.safetyAlertAt).toBeUndefined();
});

it('does not consume the emergency alert on a deposit enquiry', async () => {
  const chat = conversation();
  const policy = await chat.send('האם הפיקדון חוזר אם לא הייתה תאונה?');
  expect(policy.reply).toContain('פיקדון');
  expect(policy.state.safetyAlertAt).toBeUndefined();
  const incident = await chat.send('עכשיו עברתי תאונה ואין נפגעים');
  expect(incident.source).toBe('safety');
  expect(incident.escalate).toBe(true);
});
