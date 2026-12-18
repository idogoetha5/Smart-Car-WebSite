import { describe, expect, it, vi, onTestFinished } from 'vitest';
import { getRebuiltBotReply, isRebuiltSafetyMessage, type RebuildState, type RebuildStore } from '@/lib/whatsapp-rebuild';
import type { BotReading } from '@/lib/whatsapp-rebuild-gemini';

const base: BotReading = { route: 'explore', direction: 'none', reply: 'אפשר להתאים לכם רכב של SmartCar. לאילו תאריכים תצטרכו אותו?', fields: {}, source: 'gemini', model: 'gemini-3.5-flash-lite' };

function memory(reading: (message: string) => BotReading | null = () => base) {
  let state: RebuildState | null = null;
  const create = vi.fn(async () => 'SIM-123');
  const readTurn = vi.fn(async (message: string) => reading(message));
  const store: RebuildStore = {
    isSimulation: true,
    loadState: async () => state,
    saveState: async (_phone, next) => { state = structuredClone(next); },
    activeBooking: async () => null,
    createRentalRequest: create,
    readTurn,
  };
  const send = (message: string) => getRebuiltBotReply('fictional', message, store);
  return { send, create, readTurn, state: () => state };
}

describe('replacement SmartCar conversation core', () => {
  it('keeps a proposed pickup day and duration without asking the customer to confirm them again', async () => {
    // Replay the original November conversation; its December dates must remain future.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-27T10:00:00Z'));
    onTestFinished(() => { vi.useRealTimers(); });
    let state: RebuildState | null = { version: 2, phase: 'explore', step: 'menu', locale: 'he',
      booking: { passengers: 2, datePreference: 'approximate: בתחילת דצמבר' },
      history: [{ from: 'customer', text: 'אני מחפש רכב קטן וחסכוני לזוג לארבעה ימים בתחילת דצמבר.' }, { from: 'bot', text: 'באיזה יום בתחילת דצמבר תרצו להתחיל?' }] };
    const first = { ...base, route: 'book' as const, groundedContext: true,
      reply: 'מעולה, רשמתי את ההצעה לאיסוף מהרצליה ב־3 בדצמבר ולהחזרה באותו מקום אחרי ארבעה ימים. מהו גיל הנהג?' };
    const readTurn = vi.fn().mockResolvedValueOnce(first);
    const store: RebuildStore = { isSimulation: true, loadState: async () => state,
      saveState: async (_phone, next) => { state = structuredClone(next); }, activeBooking: async () => null,
      createRentalRequest: async () => 'SIM', readTurn,
      rewordTurn: async () => ({ ...base, rephrased: true, reply: 'מעולה, רשמתי את הבקשה מ־3 בדצמבר עד 7 בדצמבר עם איסוף והחזרה בהרצליה. בן כמה הנהג? מספיקה קבוצת הגיל 21–23 או 24 ומעלה.' }) };
    const turn = await getRebuiltBotReply('fictional', 'נניח שמ־3 בדצמבר, נאסוף בהרצליה ונחזיר גם שם אחרי ארבעה ימים.', store);
    expect(turn.state.booking.pickupDate).toBe('2026-12-03');
    expect(turn.state.booking.returnDate).toBe('2026-12-07');
    expect(turn.state.booking.pickupLocation).toBe('הרצליה');
    expect(turn.state.booking.returnLocation).toBe('הרצליה');
    expect(turn.reply).not.toContain('האם זה יום האיסוף');
    expect(turn.reply).toMatch(/גיל|בן כמה/);
    expect(turn.notes).toContain('reworded');
  });
  it('retains a couple as two passengers in an economical rental enquiry', async () => {
    const chat = memory(() => ({ ...base, route: 'explore', direction: 'compact', reply: 'רכב קטן יכול להתאים לזוג. באיזה יום בתחילת דצמבר תרצו לאסוף?', fields: { passengers: { value: '2', evidence: 'לזוג' } } }));
    const turn = await chat.send('מחפש רכב הכי פשוט וחסכוני לזוג לארבעה ימים בתחילת דצמבר. מה כדאי לקחת?');
    expect(turn.state.booking.passengers).toBe(2);
    expect(turn.state.booking.datePreference).toContain('בתחילת דצמבר');
  });
  it('counts five adults and a child as six passengers', async () => {
    const chat = memory(() => ({ ...base, route: 'book', direction: 'seven_seat', reply: 'I can help with a seven-seat car for six passengers. How old is the driver?', fields: { passengers: { value: '6', evidence: 'five adults and a child' } } }));
    const turn = await chat.send('We are five adults and a child, looking for a seven-seat minivan Dec 10 to 16, pickup and return at Ben Gurion Airport. Can you help us with that?');
    expect(turn.state.booking.passengers).toBe(6);
    const hebrew = memory(() => ({ ...base, route: 'book', reply: 'אפשר לבדוק רכב שבעה מקומות. בן כמה הנהג?' }));
    expect((await hebrew.send('אנחנו חמישה מבוגרים וילד, רוצים רכב שבעה מקומות')).state.booking.passengers).toBe(6);
  });
  it('retains an exact driver age and rejects a rewording that changes 37 to 24', async () => {
    let state: RebuildState | null = {
      version: 2, phase: 'booking', step: 'rental_age', locale: 'en',
      booking: { pickupDate: '2026-12-10', returnDate: '2026-12-16', pickupLocation: 'Ben Gurion Airport', returnLocation: 'Ben Gurion Airport', vehicleNeed: 'seven-seat car' },
      history: [{ from: 'bot', text: 'How old is the driver?' }],
    };
    const store: RebuildStore = {
      isSimulation: true, loadState: async () => state,
      saveState: async (_phone, next) => { state = structuredClone(next); },
      activeBooking: async () => null, createRentalRequest: async () => 'SIM',
      readTurn: async () => null,
      rewordTurn: async () => ({ ...base, reply: 'Got it, 24. What name should I put on the request?', rephrased: true }),
    };
    const turn = await getRebuiltBotReply('fictional', '37', store);
    expect(turn.state.booking).toMatchObject({ driverAge: 37, driverAgeRange: '24-plus' });
    expect(turn.reply).toContain('37');
    expect(turn.reply).not.toMatch(/Got it, 24/);
  });
  it('does not save an age introduction as the customer name', async () => {
    let state: RebuildState | null = {
      version: 2, phase: 'booking', step: 'rental_age', locale: 'en',
      booking: { passengers: 6, pickupDate: '2026-12-10', returnDate: '2026-12-16', pickupLocation: 'Ben Gurion Airport', returnLocation: 'Ben Gurion Airport', vehicleNeed: 'seven-seat car' },
      history: [{ from: 'bot', text: 'How old is the driver? The driver age group is enough: 21–23 or 24 and over.' }],
    };
    const store: RebuildStore = { isSimulation: true, loadState: async () => state,
      saveState: async (_phone, next) => { state = structuredClone(next); }, activeBooking: async () => null,
      createRentalRequest: async () => 'SIM', readTurn: async () => null };
    const turn = await getRebuiltBotReply('fictional', "I'm 37.", store);
    expect(turn.state.booking).toMatchObject({ passengers: 6, driverAge: 37, driverAgeRange: '24-plus' });
    expect(turn.state.booking.customerName).toBeUndefined();
    expect(turn.state.step).toBe('rental_name');
    expect(turn.reply).toMatch(/name/i);
    expect(turn.reply).not.toMatch(/add anything/i);
  });
  it('keeps a child age in the request summary when a child seat is added', async () => {
    let state: RebuildState | null = {
      version: 2, phase: 'booking', step: 'rental_extras', locale: 'en', rentalExtrasAsked: true,
      booking: { passengers: 6, pickupDate: '2026-12-10', returnDate: '2026-12-16', pickupLocation: 'Ben Gurion Airport', returnLocation: 'Ben Gurion Airport', vehicleNeed: 'seven-seat car', driverAgeRange: '24-plus', driverAge: 37, customerName: 'Alex Demo' },
      history: [{ from: 'bot', text: 'Would you like to add anything, for example a child seat?' }],
    };
    const store: RebuildStore = { isSimulation: true, loadState: async () => state,
      saveState: async (_phone, next) => { state = structuredClone(next); }, activeBooking: async () => null,
      createRentalRequest: async () => 'SIM', readTurn: async () => null };
    const turn = await getRebuiltBotReply('fictional', 'Please add one child seat. The child is five.', store);
    expect(turn.state.booking.childAgeYears).toBe(5);
    expect(turn.reply).toContain('Child age: 5');
    expect(turn.reply).toContain('1 child seat');
    expect(turn.escalate).toBe(true);
  });
  it('asks the driver age once when Gemini already uses an age request sentence', async () => {
    let state: RebuildState | null = { version: 2, phase: 'explore', step: 'menu', locale: 'en',
      booking: { passengers: 6, pickupDate: '2026-12-10', returnDate: '2026-12-16', pickupLocation: 'Ben Gurion Airport', returnLocation: 'Ben Gurion Airport', vehicleNeed: 'seven-seat car' }, history: [] };
    const store: RebuildStore = { isSimulation: true, loadState: async () => state,
      saveState: async (_phone, next) => { state = structuredClone(next); }, activeBooking: async () => null,
      createRentalRequest: async () => 'SIM', readTurn: async () => ({ ...base, route: 'book', direction: 'seven_seat', groundedContext: true,
        reply: "We can help with a seven-seat vehicle. To complete your request, please let us know the driver's age." }) };
    const turn = await getRebuiltBotReply('fictional', 'Please start the rental request for this seven-seat car.', store);
    expect((turn.reply.match(/age/gi) ?? []).length).toBe(1);
    expect(turn.reply).toMatch(/How old is the driver/);
  });
  it('does not sell the retired Highway 6 package and hands off the complete rental enquiry', async () => {
    let state: RebuildState | null = {
      version: 2, phase: 'booking', step: 'rental_extras', locale: 'en', rentalExtrasAsked: true,
      booking: { pickupDate: '2027-02-02', returnDate: '2027-02-08', pickupLocation: 'Ben Gurion Airport', returnLocation: 'Ben Gurion Airport', vehicleNeed: 'luxury SUV', driverAgeRange: '24-plus', customerName: 'Test Customer' },
      history: [{ from: 'bot', text: 'Before I pass the details to a representative, would you like to add anything? For example an additional driver.' }],
    };
    const store: RebuildStore = { isSimulation: true, loadState: async () => state, saveState: async (_phone, next) => { state = structuredClone(next); }, activeBooking: async () => null, createRentalRequest: async () => 'SIM', readTurn: async message => ({ ...base, route: 'book', reply: /airport terminal/i.test(message)
      ? 'Yes, a SmartCar representative can meet you directly at the airport terminal by prior arrangement. The agreement and payment details are finalised with a SmartCar representative.'
      : 'The representative will confirm the extra price.' }) };
    const airport = await getRebuiltBotReply('fictional-tourist', 'No, thank you. Can the representative meet us at the airport terminal with the car?', store);
    expect(airport.escalate).toBe(false);
    expect(airport.state.step).toBe('rental_extras');
    const turn = await getRebuiltBotReply('fictional-tourist', "I'm not sure if we would like to add the Highway 6 package. Could you show its extra price separately?", store);
    expect(turn.escalate).toBe(true);
    expect(turn.state.handedOff).toBe(true);
    expect(turn.state.booking.tollPackageUndecided).toBeUndefined();
    expect(turn.state.booking.tollPackage).toBeUndefined();
    expect(turn.reply).toMatch(/do not offer a toll-road package/i);
    expect(turn.reply).toMatch(/tolls are paid by the renter/i);
    expect(turn.reply).toMatch(/passed this to a SmartCar representative/i);
    expect(turn.reply).not.toMatch(/would you like to add anything|remains open/i);
  });
  it('keeps a contact question open so the next rental request receives a reply', async () => {
    const chat = memory(message => message === 'יוצרים קשר?'
      ? { ...base, route: 'human', reply: 'בטח, אנחנו כאן. במה אפשר לעזור?', needsRepresentative: true, groundedContext: true }
      : { ...base, route: 'book', reply: 'בשמחה, נבדוק רכב מתאים. לאיזה תאריך תחזירו אותו?', needsRepresentative: false, groundedContext: true });
    const contact = await chat.send('יוצרים קשר?');
    expect(contact.escalate).toBe(false);
    expect(contact.state.handedOff).not.toBe(true);
    expect(contact.reply).not.toMatch(/העברתי|נציג/);
    const rental = await chat.send('לא דחוף, אבל אני רוצה לסגור רכב ל 23.12 מנתבג');
    expect(rental.reply).toMatch(/רכב|תאריך/);
    expect(rental.escalate).toBe(false);
    expect(rental.state.handedOff).not.toBe(true);
  });
  it('answers a parking question at the branch and hands a return arrival to a representative', async () => {
    const chat = memory(() => ({ ...base, route: 'social', reply: 'איך אפשר לעזור לך היום?', groundedContext: true }));
    await chat.send('אני פה');
    const parking = await chat.send('איפה חונים?');
    expect(parking.reply).toMatch(/חניה|לחניה/);
    expect(parking.reply).toMatch(/באיזה סניף/);
    expect(parking.reply).not.toMatch(/איך אפשר לעזור לך היום/);
    const returning = await chat.send('להחזרת רכב');
    expect(returning.escalate).toBe(true);
    expect(returning.state.handoffKind).toBe('service_issue');
    expect(returning.reply).toMatch(/09-9509757/);
    expect(returning.reply).not.toMatch(/איך אפשר לעזור לך היום/);
  });
  it('does not invent a parking bay for a return at an unspecified branch', async () => {
    const chat = memory(() => ({ ...base, route: 'policy', reply: 'אפשר לחנות בכל חניה.', groundedContext: true }));
    const turn = await chat.send('אני פה להחזרת רכב, איפה אפשר לחנות?');
    expect(turn.escalate).toBe(true);
    expect(turn.reply).toMatch(/נציג SmartCar/);
    expect(turn.reply).toMatch(/09-9509757/);
    expect(turn.reply).not.toMatch(/בכל חניה/);
  });
  it('does not treat arrival from London as a chosen Ben Gurion pickup', async () => {
    const chat = memory(() => ({ ...base, reply: 'A family car is a starting point; we can check stroller fit for a specific model. Where would you like to pick up?', fields: {
      pickupLocation: { value: 'Ben Gurion Airport', evidence: 'flying in from London' },
    } }));
    const turn = await chat.send('Hi, we are flying in from London next month with two children and a stroller. We need a car for roughly a week. What would you recommend?');
    expect(turn.state.booking.pickupLocation).toBeUndefined();
    expect(turn.reply).not.toMatch(/surcharge for pickup or return at Ben Gurion Airport/);
  });
  it.each(['Can you start the rental request?', 'Please start the rental request.'])('starts a tourist rental request (%s) and retains the selected car', async request => {
    let state: RebuildState | null = {
      version: 2, phase: 'explore', step: 'menu', locale: 'en',
      booking: { pickupDate: '2026-12-12', returnDate: '2026-12-19' },
      history: [
        { from: 'customer', text: 'We have two big suitcases and need a rental car.' },
        { from: 'bot', text: 'A family car generally offers more room. Would you like home or hotel delivery?' },
      ],
    };
    const store: RebuildStore = {
      isSimulation: true, loadState: async () => state,
      saveState: async (_phone, next) => { state = structuredClone(next); },
      activeBooking: async () => null, createRentalRequest: async () => 'SIM',
      readTurn: async () => ({ ...base, reply: request.startsWith('Please')
        ? 'We will arrange your family car pickup and return at Ben Gurion Airport from December 12 to 19.'
        : 'We can certainly have the car ready at Ben Gurion Airport for your dates.' }),
    };
    const result = await getRebuiltBotReply('fictional-tourist', `No delivery, please. We will pick up at Ben Gurion Airport and return it there. A family car sounds good. ${request}`, store);
    expect(result.state.phase).toBe('booking');
    expect(result.state.booking.vehicleNeed).toBe('family car');
    expect(result.state.booking.pickupLocation).toBe('Ben Gurion Airport');
    expect(result.state.booking.returnLocation).toBe('Ben Gurion Airport');
    expect(result.reply).not.toMatch(/(?:will|can certainly) have .*car ready/i);
    expect(result.reply).not.toMatch(/will arrange .*car pickup/i);
    expect(result.state.completedRequestId).toBeUndefined();
  });

  it('answers both airport surcharge and insurance before a tourist confirms a ready rental request', async () => {
    let state: RebuildState | null = {
      version: 2, phase: 'booking', step: 'rental_confirm', locale: 'en',
      booking: {
        pickupDate: '2026-12-12', returnDate: '2026-12-19', pickupLocation: 'Ben Gurion Airport',
        returnLocation: 'Ben Gurion Airport', vehicleNeed: 'family car', driverAgeRange: '24-plus',
        customerName: 'Laura Bennett', passengers: 2, luggage: 2,
      },
      history: [{ from: 'bot', text: 'Note: pickup or return at Ben Gurion Airport carries a surcharge. Reply “I confirm” to send the request.' }],
    };
    const store: RebuildStore = {
      isSimulation: true, loadState: async () => state,
      saveState: async (_phone, next) => { state = structuredClone(next); },
      activeBooking: async () => null, createRentalRequest: async () => 'SIM',
      readTurn: async () => ({ ...base, reply: 'A representative will provide the final price.' }),
    };
    const result = await getRebuiltBotReply('fictional-tourist', 'Before I confirm, how much is the airport surcharge and does the rental include insurance?', store);
    expect(result.reply).toMatch(/Ben Gurion.*surcharge/);
    expect(result.reply).toMatch(/Every rental includes basic cover/);
    expect(result.reply).toMatch(/excess/);
    expect(result.state.booking.customerName).toBe('Laura Bennett');
    expect(result.state.step).toBe('rental_confirm');
    expect(result.state.completedRequestId).toBeUndefined();
  });

  it('keeps the consent summary after a name, age, airport-fee and insurance answer in one turn', async () => {
    let state: RebuildState | null = {
      version: 2, phase: 'booking', step: 'rental_age', locale: 'en',
      booking: {
        pickupDate: '2026-12-12', returnDate: '2026-12-19', pickupLocation: 'Ben Gurion Airport',
        returnLocation: 'Ben Gurion Airport', vehicleNeed: 'family car',
      },
      history: [{ from: 'bot', text: 'There is a surcharge at Ben Gurion Airport. How old is the driver?' }],
    };
    const store: RebuildStore = {
      isSimulation: true, loadState: async () => state,
      saveState: async (_phone, next) => { state = structuredClone(next); },
      activeBooking: async () => null, createRentalRequest: async () => 'SIM',
      readTurn: async () => ({ ...base, reply: 'The airport fee depends on the request.' }),
    };
    const result = await getRebuiltBotReply('fictional-tourist', 'I am 34. The rental should be under Laura Bennett. Is the airport surcharge already included in the price, and what insurance comes with the car?', store);
    expect(result.state.booking.customerName).toBe('Laura Bennett');
    expect(result.state.booking.driverAgeRange).toBe('24-plus');
    expect(result.reply).toMatch(/Ben Gurion.*surcharge/);
    expect(result.reply).toMatch(/full price including it/);
    expect(result.reply).toMatch(/Every rental includes basic cover/);
    expect(result.state.step).toBe('rental_extras');
    expect(result.reply).toMatch(/add anything/i);
    expect(result.reply).not.toMatch(/Yes, there is a surcharge for pickup or return/);
    expect(result.state.completedRequestId).toBeUndefined();
  });

  it('pauses unknown English dates and never loops after the customer asks it to stop', async () => {
    const chat = memory(() => null);
    await chat.send('We are two adults with a baby. I do not know the dates yet.');
    const result = await chat.send('I still do not know the dates. Please stop asking for dates.');
    expect(result.reply).not.toMatch(/What dates|Which exact|How many/i);
  });

  it('routes British flat tyre wording to immediate safety handoff', async () => {
    const result = await memory(() => null).send('My rental car has a flat tyre and I am in a safe car park.');
    expect(result.source).toBe('safety');
    expect(result.escalate).toBe(true);
    expect(result.reply).not.toMatch(/send the booking reference/i);
  });

  it('reads a budget correction after thanks instead of swallowing it as a social closing', async () => {
    const chat = memory(() => null);
    await chat.send('אני רוצה לקנות רכב קטן, תקציב 60000, תעבירו לנציג');
    const result = await chat.send('תודה, התקציב עכשיו 55000 במקום 60000');
    expect(result.reply).toContain('העדכון האחרון');
    expect(result.state.history.at(-2)?.text).toContain('55000');
    const pending = await chat.send('לא התחייבתי פה לעסקה נכון?');
    expect(pending.reply).toContain('לא אושרו');
  });
  it('keeps corrected route and dates through an insurance detour and accepts a name without email', async () => {
    const chat = memory(() => null);
    await chat.send('אני רוצה לשכור רכב קטן מ-10/12 עד 14/12, איסוף מהרצליה והחזרה בתל אביב. אני בן 31.');
    const correction = await chat.send('רגע, בעצם אני מעדיף רכב משפחתי והחזרה בהרצליה במקום תל אביב. מה עם ביטוח?');
    expect(correction.state.booking.returnLocation).toBe('הרצליה');
    const result = await chat.send('בעצם התאריכים השתנו: 11/12 עד 16/12. השם הוא דניאל בדיקה ואין לי מייל.');
    expect(result.state.booking.customerName).toBe('דניאל בדיקה');
    expect(result.state.booking.pickupDate).toMatch(/-12-11$/);
    expect(result.state.booking.returnDate).toMatch(/-12-16$/);
    expect(result.state.step).toBe('rental_extras');
  });

  it('accepts an English age statement before asking the age question', async () => {
    const chat = memory(() => null);
    const result = await chat.send('I want to rent a compact car 10/12-14/12, pickup in Herzliya and return in Tel Aviv. I am 35.');
    expect(result.state.booking.driverAgeRange).toBe('24-plus');
    expect(result.state.step).toBe('rental_name');
  });
  it('uses Gemini to understand a rental message but keeps its business reply out of the customer response', async () => {
    const chat = memory(() => ({
      ...base,
      reply: 'אפשר להבטיח לכם מחיר של 99 ש״ח ורכב פנוי היום.',
    }));
    const result = await chat.send('אני מחפש רכב להשכרה לשבוע');
    expect(chat.readTurn).toHaveBeenCalled();
    expect(result.source).toBe('local');
    expect(result.reply).not.toContain('99');
    expect(result.reply).not.toContain('פנוי היום');
    expect(result.reply).toContain('תאריכים');
  });

  it('keeps a Hebrew couple, two children and two suitcases as four travellers and two bags', async () => {
    const result = await memory(() => base).send('אנחנו זוג עם שני ילדים ושתי מזוודות');
    expect(result.state.booking.passengers).toBe(4);
    expect(result.state.booking.luggage).toBe(2);
  });

  it('qualifies luggage space when seven seats and four bags are requested', async () => {
    const chat = memory(() => ({ ...base, direction: 'family', reply: 'משפחתית תתאים לכם מצוין. לאילו תאריכים?', fields: { passengers: { value: '7', evidence: '7 מקומות' } } }));
    const result = await chat.send('אני צריך 7 מקומות ו-4 מזוודות');
    expect(result.state.booking.vehicleNeed).toBe('רכב שבעה מקומות');
    expect(result.state.booking.luggage).toBe(4);
    expect(result.state.booking.passengers).toBeUndefined();
    expect(result.reply).toContain('שבעה מקומות');
    expect(result.reply).toContain('נוודא');
    expect(result.reply).not.toContain('משפחתית תתאים');
    expect(result.reply).not.toContain('7 נוסעים');
  });

  it('does not turn a family trip into a chosen SUV or repeat a strong model claim', async () => {
    const chat = memory(() => ({ ...base, direction: 'suv', reply: 'רכב פנאי (SUV) יהיה בחירה מצוינת בזכות הישיבה הגבוהה והנוחות בדרכים מתפתלות. באיזה תאריכים תרצו לצאת לטיול?' }));
    const advice = await chat.send('איזה רכב כדאי לי לטיול משפחתי בצפון?');
    expect(advice.state.booking.vehicleNeed).toBeUndefined();
    expect(advice.reply).toContain('משפחתי');
    expect(advice.reply).not.toContain('בחירה מצוינת');
  });

  it('answers a foreign-licence question with the required documents', async () => {
    const result = await memory(() => null).send('יש לי רישיון זר, אפשר לשכור?');
    expect(result.reply).toContain('רישיון בינלאומי');
  });

  it('passes an explicit test-drive request to a representative', async () => {
    const result = await memory(() => null).send('אני רוצה נסיעת מבחן לרכב למכירה');
    expect(result.escalate).toBe(true);
    expect(result.reply).toContain('כפוף לזמינות');
  });

  it('does not approve a border crossing or paid passenger use', async () => {
    const border = await memory(() => null).send('אפשר להיכנס לירדן עם הרכב?');
    expect(border.escalate).toBe(true);
    expect(border.reply).toContain('צריך לבדוק');
    const paid = await memory(() => null).send('אני צריך רכב להסיע נוסעים בתשלום');
    expect(paid.escalate).toBe(true);
    expect(paid.reply).toContain('תנאי השימוש');
  });

  it('answers home delivery, young-driver price and EV charging without unrelated price copy', async () => {
    const delivery = await memory(() => null).send('אתם מביאים את הרכב אליי הביתה?');
    expect(delivery.reply).toContain('מסירה לכתובת');
    const young = await memory(() => null).send('אני בן 22, אפשר לשכור ומה המחיר?');
    expect(young.reply).toContain('מגיל 21');
    expect(young.reply).toContain('המחיר המדויק');
    const ev = await memory(() => null).send('ברכב חשמלי איך מטעינים וכמה עולה?');
    expect(ev.reply).toContain('הטעינה');
    expect(ev.reply).not.toContain('המחיר המדויק תלוי בתאריכים');
  });

  it('completes a natural need statement without leaving the customer in advice', async () => {
    const chat = memory(() => base);
    const started = await chat.send('אני צריך רכב קטן מ-15/11 עד 18/11');
    expect(started.state.phase).toBe('booking');
    expect(started.state.booking.pickupDate).toMatch(/-11-15$/);
    expect(started.reply).toContain('מאיפה');
    await chat.send('איסוף מהרצליה והחזרה בתל אביב');
    await chat.send('24+');
    await chat.send('נועה כהן');
    const summary = await chat.send('noa@example.invalid');
    expect(summary.state.step).toBe('rental_extras');
    const confirmed = await chat.send('לא, בלי תוספות');
    expect(confirmed.reply).toContain('תל אביב');
    expect(confirmed.state.handedOff).toBe(true);
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('extracts the return city before a driver-age clause in a full request', async () => {
    const chat = memory(() => base);
    const started = await chat.send('אני רוצה לשכור רכב משפחתי 15/11-18/11 איסוף מהרצליה החזרה בתל אביב נהג בן 24');
    expect(started.state.booking.returnLocation).toBe('תל אביב');
    expect(started.state.booking.driverAgeRange).toBe('24-plus');
    expect(started.reply).toContain('שם');
  });

  it('keeps approximate timing after the customer says dates are unknown', async () => {
    const chat = memory(() => base);
    await chat.send('מחפש רכב פנאי להשכרה');
    await chat.send('לא יודע תאריכים כרגע');
    const vague = await chat.send('אולי בחודש הבא');
    expect(vague.state.booking.pickupDate).toBeUndefined();
    expect(vague.state.booking.datePreference).toContain('בחודש הבא');
    expect(vague.reply).toContain('התאריכים המדויקים');
  });

  it('explains underage eligibility and pauses rather than repeating a missing date', async () => {
    const age = memory(() => base);
    await age.send('אני רוצה לשכור רכב קטן 15/11-18/11 איסוף מהרצליה החזרה בתל אביב');
    await age.send('אני בן 20');
    const explanation = await age.send('אני לא מבין');
    expect(explanation.reply).toContain('בן 20');
    expect(explanation.reply).not.toContain('בחרו 21–23');
    const otherDriver = await age.send('אחותי בת 25 תנהג');
    expect(otherDriver.state.booking.driverAgeRange).toBe('24-plus');

    const dates = memory(() => base);
    await dates.send('אני צריך רכב קטן להשכרה');
    await dates.send('לא יודע תאריך');
    const acknowledged = await dates.send('כן');
    expect(acknowledged.reply).toContain('כשתדעו');
    expect(acknowledged.reply).not.toContain('כתבו את תאריך האיסוף');
  });

  it('starts a rental from natural Hebrew wording and keeps all details', async () => {
    const chat = memory(() => base);
    const started = await chat.send('רוצה לשכור רכב קטן 15/11-18/11 איסוף מהרצליה החזרה בתל אביב, נהג בן 24');
    expect(started.state.phase).toBe('booking');
    expect(started.state.booking.pickupLocation).toBe('הרצליה');
    expect(started.state.booking.returnLocation).toBe('תל אביב');
    expect(started.state.booking.driverAgeRange).toBe('24-plus');
    expect(started.reply).toContain('שם');
  });

  it('starts an English rental with stated passenger and luggage needs', async () => {
    const chat = memory(message => ({ ...base, fields: message.includes('rental car') ? { vehicleNeed: { value: 'rental car', evidence: 'rental car' } } : {} }));
    const started = await chat.send('Hi, I need a rental car for five people and three bags');
    expect(started.state.phase).toBe('booking');
    expect(started.state.booking.passengers).toBe(5);
    expect(started.state.booking.luggage).toBe(3);
    expect(started.state.booking.vehicleNeed).toBe('car for 5 passengers and 3 bags');
    expect(started.reply).toContain('date');
    const dates = await chat.send('12/11-16/11');
    expect(dates.state.booking.pickupDate).toMatch(/-11-12$/);
    expect(dates.reply).toContain('pick');
  });

  it('reads a natural Hebrew date range and never treats the age group as a date', async () => {
    const chat = memory(message => ({ ...base, fields: message.trim() === '24+' ? { pickupDate: { value: '2026-11-24', evidence: '24' } } : message.includes('5 אנשים') ? { vehicleNeed: { value: '5 אנשים ו-3 מזוודות', evidence: '5 אנשים ו-3 מזוודות' } } : {} }));
    const started = await chat.send('אני רוצה לשכור רכב ל-5 אנשים ו-3 מזוודות, 12/11 עד 16/11, איסוף בהרצליה והחזרה בתל אביב');
    expect(started.state.booking.pickupDate).toMatch(/-11-12$/);
    expect(started.state.booking.returnDate).toMatch(/-11-16$/);
    expect(started.state.booking.vehicleNeed).toBe('רכב ל־5 נוסעים ול־3 מזוודות');
    expect(started.reply).toContain('קבוצת הגיל');
    const age = await chat.send('24+');
    expect(age.state.booking.pickupDate).toMatch(/-11-12$/);
    expect(age.state.booking.driverAgeRange).toBe('24-plus');
    expect(age.reply).toContain('שם');
    const missingDates = memory(message => ({ ...base, fields: message.trim() === '24+' ? { pickupDate: { value: '2026-11-24', evidence: '24' } } : {} }));
    await missingDates.send('אני רוצה לשכור רכב קטן');
    const prematureAge = await missingDates.send('24+');
    expect(prematureAge.state.booking.driverAgeRange).toBe('24-plus');
    expect(prematureAge.state.booking.pickupDate).toBeUndefined();
  });

  it('pauses when rental dates are unknown instead of asking again', async () => {
    const chat = memory(() => base);
    await chat.send('אני מחפש רכב קטן להשכרה');
    await chat.send('כן, תתקדמו');
    const unknown = await chat.send('אני לא יודע תאריך עדיין');
    expect(unknown.reply).toContain('כשתדעו');
    const vague = await chat.send('אולי בשבוע הבא');
    expect(vague.reply).toContain('כשתדעו');
    const unsure = await chat.send('גם לא בטוח');
    expect(unsure.reply).toContain('כשתדעו');
    expect(unsure.state.booking.pickupDate).toBeUndefined();
  });

  it('moves a cancellation request from policy advice to reference and handoff', async () => {
    const chat = memory(() => null);
    const policy = await chat.send('איך מבטלים הזמנה?');
    expect(policy.reply).toContain('72 שעות');
    const request = await chat.send('אני רוצה לבטל את ההזמנה שלי');
    expect(request.reply).toContain('מספר ההזמנה');
    expect(request.reply).not.toContain('72 שעות');
    const handoff = await chat.send('מספר הזמנה 123456');
    expect(handoff.escalate).toBe(true);
    expect(handoff.reply).toContain('בקשת הביטול');
    const cancellationChat = memory(() => null);
    await cancellationChat.send('אני רוצה לבטל את ההזמנה שלי');
    const notChange = await cancellationChat.send('מספר ההזמנה הוא 123456. אני רוצה לבטל ולא לשנות תאריך.');
    expect(notChange.escalate).toBe(true);
    expect(notChange.reply).toContain('בקשת הביטול');
    expect(notChange.reply).not.toContain('בקשת השינוי');
  });

  it('keeps family needs and both cities without claiming a seven-seat fit', async () => {
    const chat = memory(() => ({ ...base, direction: 'seven_seat', reply: 'רכב בעל 7 מקומות יתאים לכם מצוין, ויעניק לכם מרחב נוח לכל הנוסעים והציוד. באיזה תאריכים תרצו לצאת לדרך?' }));
    const advice = await chat.send('אנחנו חמישה עם שלוש מזוודות, איזה רכב יתאים?');
    expect(advice.state.booking.passengers).toBe(5);
    expect(advice.state.booking.luggage).toBe(3);
    expect(advice.reply).toContain('נוודא לפי הדגם');
    expect(advice.reply).not.toMatch(/יתאים לכם מצוין|יהיה מעולה/);
    await chat.send('אני צריך אותו 12/11-16/11');
    const locations = await chat.send('איסוף מהרצליה והחזרה בתל אביב');
    expect(locations.state.booking.pickupLocation).toBe('הרצליה');
    expect(locations.state.booking.returnLocation).toBe('תל אביב');
    expect(locations.state.booking.vehicleNeed).toContain('5 נוסעים ול־3 מזוודות');
    expect(locations.reply).toContain('קבוצת הגיל');
    await chat.send('24+');
    const extras = await chat.send('רותם לוי');
    expect(extras.state.step).toBe('rental_extras');
    const summary = await chat.send('לא, בלי תוספות');
    expect(summary.reply).not.toContain('ליצירת קשר');
    expect(summary.reply).not.toContain('לשלוח את סיכום');
    expect(summary.reply).toContain('נוסעים: 5');
    expect(summary.reply).toContain('מזוודות: 3');
  });

  it('moves leasing forward on a natural yes and answers sale inventory without repeating', async () => {
    const leasing = memory(() => null);
    await leasing.send('מחפש ליסינג פרטי לשנתיים, 20 אלף קמ בשנה, רכב קטן');
    await leasing.send('כמה זה עולה בחודש?');
    const advanced = await leasing.send('כן, תתקדמו');
    expect(advanced.escalate).toBe(false);
    const handoff = await leasing.send('תעבירו את הפנייה לנציג');
    expect(handoff.escalate).toBe(true);
    const sale = memory(() => null);
    const first = await sale.send('רוצה לקנות רכב משפחתי עד 80 אלף שקל');
    const inventory = await sale.send('מה יש לכם?');
    expect(inventory.reply).not.toBe(first.reply);
    expect(inventory.reply).toContain('דגמים');
  });

  it.each(['כן, תתקדמו', 'כן תודה', 'סבבה'])('accepts natural approval to advance sales: %s', async approval => {
    const sale = memory(() => null);
    await sale.send('אני רוצה לקנות רכב משפחתי עד 80 אלף שקל');
    const advanced = await sale.send(approval);
    expect(advanced.escalate).toBe(true);
    expect(advanced.state.handedOff).toBe(true);
  });

  it('moves a rental date invitation into a real request on a natural approval', async () => {
    const chat = memory(() => base);
    await chat.send('מה המחיר להשכרה?');
    const advanced = await chat.send('כן, תתקדמו');
    expect(advanced.state.phase).toBe('booking');
    expect(advanced.reply).toContain('תאריך');
  });

  it('acknowledges a reference and answers callback timing after service handoff', async () => {
    const chat = memory(() => null);
    await chat.send('יש לי הזמנה קיימת ואני צריך לשנות את יום ההחזרה');
    const reference = await chat.send('מספר הזמנה 123456');
    expect(reference.reply).toContain('קיבלנו את מספר ההזמנה');
    const timing = await chat.send('מתי חוזרים אליי?');
    expect(timing.reply).toContain('בהקדם');
    expect(timing.reply).not.toBe(reference.reply);
  });

  it('remembers approximate dates without skipping to locations or repeating the date question', async () => {
    const chat = memory(message => ({ ...base, reply: message === 'מה אתם מציעים?' ? base.reply : 'רשמתי את התאריך. מאיפה תרצו לאסוף את הרכב?' }));
    await chat.send('מה אתם מציעים?');
    const first = await chat.send('מעוד שבוע');
    expect(first.state.booking.pickupDate).toBeUndefined();
    expect(first.reply).toContain('מאיזה יום ועד איזה יום');
    expect(first.reply).not.toContain('מאיפה');
    const second = await chat.send('עוד חודש');
    expect(second.state.booking.datePreference).toContain('מעוד שבוע עד עוד חודש');
    expect(second.state.booking.returnDate).toBeUndefined();
    expect(second.reply).not.toMatch(/מאיפה|באילו תאריכים/);
    const exact = await chat.send('2/11-26/11');
    expect(exact.state.booking.pickupDate).toMatch(/-11-02$/);
    expect(exact.state.booking.returnDate).toMatch(/-11-26$/);
    expect(exact.reply).toContain('מאיפה');
  });

  it('uses the SmartCar name and answers direct identity questions truthfully', async () => {
    const chat = memory(() => ({ ...base, reply: 'אני בוט של SmartCar. במה אוכל לעזור?' }));
    const opener = await chat.send('מחפש רכב קטן בעיר');
    expect(opener.reply).not.toMatch(/אני בוט|עוזר דיגיטלי/);
    const name = await chat.send('איך קוראים לך?');
    expect(name.reply).toContain('SmartCar');
    expect(name.reply).not.toContain('בוט');
    const identity = await chat.send('אתה בוט?');
    expect(identity.reply).toContain('העוזר הדיגיטלי של SmartCar');
  });

  it.each([
    'רכב קטן ייתן לך חסכון בדלק. באילו תאריכים תרצה אותו?',
    'רכב קטן מציע צריכת דלק מעולה. באילו תאריכים תרצה אותו?',
    'לסוף השבוע אני ממליץ על קטגוריית רכבים קומפקטיים. אילו תאריכים?',
  ])('does not publish unsupported fuel or vehicle claims: %s', async draftedReply => {
    const chat = memory(() => ({ ...base, direction: 'compact', reply: draftedReply }));
    const answer = await chat.send('צריך רכב לסוף שבוע');
    expect(answer.reply).not.toMatch(/חסכון בדלק|צריכת דלק מעולה|קטגוריית רכבים קומפקטיים/);
    expect(answer.reply).toContain('תאריכים');
  });

  it.each([
    'אילו תאריכים תרצה לבדוק?',
    'לאילו תאריכים תצטרכו את הרכב?',
    'באיזה תאריכים תרצה שההשכרה תתחיל ותסתיים?',
    'באילו תאריכים ומאיזה סניף תרצו את הרכב?',
    'איזה תאריך תרצה לאסוף את הרכב?',
  ])('leaves free-form date advice after yes instead of repeating it: %s', async prompt => {
    const chat = memory(() => ({ ...base, reply: prompt }));
    await chat.send('מחפש רכב קטן לסוף שבוע');
    const accepted = await chat.send('כן');
    expect(accepted.state.phase).toBe('booking');
    expect(accepted.reply).toContain('תאריך');
    const repeated = await chat.send('כן');
    expect(repeated.reply).toContain('כתבו את תאריך האיסוף');
    const later = await chat.send('כן');
    expect(later.reply).toContain('כשתדעו את תאריך האיסוף');
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('does not turn a vague next-week availability question into an invented exact date', async () => {
    const chat = memory(() => ({ ...base, fields: { pickupDate: { value: '2026-11-01', evidence: 'בשבוע הבא' } } }));
    const answer = await chat.send('יש רכב בשבוע הבא?');
    expect(answer.state.booking.pickupDate).toBeUndefined();
  });

  it('does not accept or repeat invented dates for an unspecified weekend in a month', async () => {
    const chat = memory(() => ({ ...base, reply: 'לזוג עם שתי מזוודות שנוסע לסוף השבוע שבין 4 ל־6 בדצמבר, רכב קומפקטי יכול להתאים. איפה תרצו לאסוף?',
      fields: {
        pickupDate: { value: '2026-12-04', evidence: 'לסוף שבוע בדצמבר' },
        returnDate: { value: '2026-12-06', evidence: 'לסוף שבוע בדצמבר' },
      } }));
    const answer = await chat.send('שלום, אני ואשתי צריכים רכב לסוף שבוע בדצמבר. אני בן 23, לא נהג חדש. מה תמליצו לזוג עם שתי מזוודות?');
    expect(answer.state.booking.pickupDate).toBeUndefined();
    expect(answer.state.booking.returnDate).toBeUndefined();
    expect(answer.reply).not.toMatch(/4 ל־6 בדצמבר/u);
  });

  it('answers common policy questions and escalates a car that will not start', async () => {
    const cancellation = await memory(() => null).send('איך מבטלים הזמנה?');
    expect(cancellation.reply).toContain('72 שעות');
    const age = await memory(() => null).send('אני בן 22, יכול לשכור?');
    expect(age.reply).toContain('מגיל 21');
    const discount = await memory(() => null).send('אפשר הנחה?');
    expect(discount.reply).toContain('הטבות');
    const installments = await memory(() => null).send('אפשר לשלם בתשלומים על רכב?');
    expect(installments.reply).toContain('אפשרויות התשלום');
    const breakdown = await memory(() => null).send('הרכב ששכרתי לא התניע');
    expect(breakdown.state.handoffKind).toBe('safety');
    expect(breakdown.escalate).toBe(true);
  });

  it('uses sales preferences already given when asked about available models', async () => {
    const chat = memory(() => null);
    await chat.send('אני רוצה לקנות רכב משפחתי עד 80 אלף שקל');
    const models = await chat.send('איזה דגמים זמינים?');
    expect(models.reply).toContain('לסוג הרכב ולתקציב שציינת');
    expect(models.reply).not.toMatch(/איזה סוג רכב|מה התקציב/);
    const accepted = await chat.send('כן');
    expect(accepted.escalate).toBe(true);
  });

  it('answers leasing price in customer language and handles a direct test-drive request', async () => {
    const leasing = memory(() => null);
    await leasing.send('אני מחפש ליסינג פרטי לשנתיים');
    const price = await leasing.send('כמה זה עולה בחודש?');
    expect(price.reply).toContain('התשלום החודשי תלוי');
    expect(price.reply).not.toMatch(/אי אפשר להבטיח|להעביר לצוות|כדי שיבדוק/);
    const sale = memory(() => ({ ...base, route: 'explore', reply: 'באיזה סניף תרצה לקבוע נסיעת מבחן?' }));
    const drive = await sale.send('אני רוצה לקבוע נסיעת מבחן לרכב משפחתי');
    expect(drive.escalate).toBe(true);
    expect(drive.reply).toContain('לאישור התור');
  });

  it('remembers a numeric date range from a WhatsApp-style short answer', async () => {
    const chat = memory(() => null);
    await chat.send('אני רוצה לשכור רכב');
    const vehicle = await chat.send('ג׳יפ');
    expect(vehicle.reply).toContain('רשמתי רכב פנאי');
    expect(vehicle.state.booking.vehicleNeed).toBe('רכב פנאי');
    const dates = await chat.send('15/11-26/11');
    expect(dates.state.booking.pickupDate).toMatch(/-11-15$/);
    expect(dates.state.booking.returnDate).toMatch(/-11-26$/);
    expect(dates.reply).toContain('מאיפה');
    const price = await chat.send('כמה זה יעלה?');
    expect(price.reply).not.toMatch(/באתר|מלאי|אין לי/);
  });

  it('normalizes a model-extracted SUV to customer-facing Hebrew', async () => {
    const chat = memory(message => message === 'ג׳יפ'
      ? { ...base, fields: { vehicleNeed: { value: 'suv', evidence: 'ג׳יפ' } } }
      : null);
    await chat.send('אני רוצה לשכור רכב');
    const vehicle = await chat.send('ג׳יפ');
    expect(vehicle.state.booking.vehicleNeed).toBe('רכב פנאי');
    expect(vehicle.reply).toContain('רשמתי רכב פנאי');
  });

  it.each([
    'אין לי גישה למלאי כרגע. מאיפה תרצו לאסוף?',
    'המחיר באתר הוא הערכה, לא הצעה סופית. מה התאריכים?',
    'זה כיוון לבדיקה, הצוות צריך לבדוק. מה התאריכים?',
    'המודל לא יודע מה המחיר כרגע. מה התאריכים?',
    'זו בדיקה פנימית לפני שנוכל לענות. מה התאריכים?',
  ])('does not expose internal process wording drafted by Gemini: %s', async draftedReply => {
    const chat = memory(() => ({ ...base, reply: draftedReply }));
    const result = await chat.send('אני מחפש רכב פנאי לטיול');
    expect(result.reply).not.toMatch(/אין לי גישה|המחיר באתר|כיוון לבדיקה|הצוות צריך לבדוק/);
    expect(result.reply).toContain('SmartCar');
  });

  it('remembers useful consultation details when the customer later asks to proceed', async () => {
    const chat = memory(() => base);
    const advice = await chat.send('אני מחפש רכב פנאי');
    expect(advice.state.phase).toBe('explore');
    expect(advice.state.booking.vehicleNeed).toBe('רכב פנאי');
    const details = await chat.send('אני צריך אותו מ-10 עד 13 בנובמבר, איסוף בתל אביב והחזרה באותו מקום');
    expect(details.state.booking).toMatchObject({ vehicleNeed: 'רכב פנאי', pickupLocation: 'תל אביב', returnLocation: 'תל אביב' });
    expect(details.state.booking.pickupDate).toMatch(/-11-10$/);
    expect(details.state.booking.returnDate).toMatch(/-11-13$/);
    const proceed = await chat.send('בוא נתקדם');
    expect(proceed.state.phase).toBe('booking');
    expect(proceed.state.step).toBe('rental_age');
    expect(proceed.reply).not.toMatch(/תאריך|מאיפה|איזה סוג רכב/);
  });

  it('finishes the rental after a vehicle-only opener and short answers', async () => {
    const chat = memory(() => ({ ...base, reply: 'רכב פנאי הוא בחירה נוחה. באילו תאריכים תרצה לאסוף את הרכב?' }));
    const first = await chat.send('אני רוצה רכב פנאי');
    expect(first.state.phase).toBe('booking');
    expect(first.state.booking.vehicleNeed).toBe('רכב פנאי');
    expect(first.reply).toBe('באיזה תאריך תרצו לאסוף את הרכב?');
    expect((await chat.send('כן')).reply).toContain('כתבו את תאריך האיסוף');
    expect((await chat.send('10 בנובמבר')).state.booking.pickupDate).toMatch(/-11-10$/);
    expect((await chat.send('13 בנובמבר')).state.booking.returnDate).toMatch(/-11-13$/);
    expect((await chat.send('תל אביב')).state.booking.pickupLocation).toBe('תל אביב');
    expect((await chat.send('אותו מקום')).state.booking.returnLocation).toBe('תל אביב');
    expect((await chat.send('24+')).state.step).toBe('rental_name');
    expect((await chat.send('דני בדיקה')).state.step).toBe('rental_extras');
    expect((await chat.send('לא, בלי תוספות')).escalate).toBe(true);
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('moves past the exact repeated yes pattern reported by the owner', async () => {
    const offer = 'בסדר גמור, ללא ציוד נוסף. האם נמשיך לבדיקת זמינות לרכב פנאי (SUV) לתאריכים שבחרת?';
    const chat = memory(() => ({ ...base, reply: offer }));
    const first = await chat.send('אני מחפש רכב פנאי לסוף שבוע');
    expect(first.reply).not.toContain('לתאריכים שבחרת');
    const next = await chat.send('כן');
    expect(next.state.phase).toBe('booking');

    const direct = memory(() => ({ ...base, reply: 'האם נמשיך לבדיקת זמינות לרכב פנאי (SUV)?' }));
    await direct.send('אני מחפש רכב פנאי לסוף שבוע');
    const accepted = await direct.send('נו כן');
    expect(accepted.state.phase).toBe('booking');
    expect(accepted.state.booking.vehicleNeed).toBe('רכב פנאי');
    expect(accepted.reply).toContain('תאריך');
    expect(accepted.reply).not.toMatch(/האם נמשיך|האם תרצה/);
    expect(direct.readTurn).toHaveBeenCalledOnce();
  });

  it.each([
    'האם נמשיך לבדיקת זמינות לרכב פנאי לתאריכים שבחרת?',
    'האם תרצה שנתקדם בהזמנה?',
    'האם תרצה שנתחיל להסדיר את פרטי ההזמנה הסופיים?',
    'האם תרצה שנתחיל לאסוף את הפרטים הנדרשים להשלמת ההזמנה?',
  ])('advances after yes to a booking offer: %s', async offer => {
    let state: RebuildState = { version: 2, phase: 'explore', step: 'menu', locale: 'he', booking: {}, history: [{ from: 'bot', text: offer }] };
    const readTurn = vi.fn(async () => ({ ...base, reply: 'האם תרצה שנתקדם בהזמנה?' }));
    const store: RebuildStore = { isSimulation: true, loadState: async () => state, saveState: async (_phone, next) => { state = next; }, activeBooking: async () => null, createRentalRequest: async () => 'SIM-123', readTurn };
    const result = await getRebuiltBotReply('fictional', 'כן', store);
    expect(result.state.phase).toBe('booking');
    expect(result.reply).toContain('תאריך');
    expect(result.reply).not.toContain('האם תרצה');
    expect(readTurn).not.toHaveBeenCalled();
  });

  it('never asks for pickup hour even when Gemini drafts that question', async () => {
    const chat = memory(() => ({ ...base, reply: 'מעולה! באיזו שעה תרצה לאסוף את הרכב?' }));
    const result = await chat.send('אני מחפש רכב לסוף שבוע');
    expect(result.reply).not.toMatch(/שעה|שעת איסוף/);
    expect(result.reply).toContain('תאריכים');
  });

  it('records a short pickup city when it answers the previous question', async () => {
    const chat = memory(() => null);
    const first = await chat.send('אני רוצה לשכור רכב קטן מ-10 עד 13 בנובמבר');
    expect(first.reply).toContain('מאיפה');
    const city = await chat.send('תל אביב');
    expect(city.state.booking.pickupLocation).toBe('תל אביב');
    expect(city.reply).toContain('להחזיר');
  });

  it('completes a guided request from separate short date and city answers without Gemini', async () => {
    const chat = memory(() => null);
    expect((await chat.send('אני רוצה לשכור רכב קטן')).state.step).toBe('rental_dates');
    expect((await chat.send('10 בנובמבר')).state.booking.pickupDate).toMatch(/-11-10$/);
    expect((await chat.send('13 בנובמבר')).state.booking.returnDate).toMatch(/-11-13$/);
    expect((await chat.send('תל אביב')).state.booking.pickupLocation).toBe('תל אביב');
    expect((await chat.send('אותו מקום')).state.booking.returnLocation).toBe('תל אביב');
    expect((await chat.send('24+')).state.step).toBe('rental_name');
    const summary = await chat.send('דני בדיקה');
    expect(summary.state.step).toBe('rental_extras');
    expect(chat.create).not.toHaveBeenCalled();
    const complete = await chat.send('לא, בלי תוספות');
    expect(complete.escalate).toBe(true);
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('recovers a previously stalled conversation after an unnecessary time question', async () => {
    let state: RebuildState = { version: 2, phase: 'explore', step: 'menu', locale: 'he', booking: {}, history: [
      { from: 'bot', text: 'האם נמשיך לבדיקת זמינות לרכב פנאי?' },
      { from: 'customer', text: 'כן' },
      { from: 'bot', text: 'באיזו שעה תרצה לאסוף את הרכב?' },
    ] };
    const readTurn = vi.fn(async () => null);
    const store: RebuildStore = { isSimulation: true, loadState: async () => state, saveState: async (_phone, next) => { state = next; }, activeBooking: async () => null, createRentalRequest: async () => 'SIM-123', readTurn };
    const recovered = await getRebuiltBotReply('fictional', '9', store);
    expect(recovered.state.phase).toBe('booking');
    expect(recovered.reply).toContain('אין צורך בשעת איסוף');
    expect(recovered.reply).toContain('תאריך');
    expect(readTurn).not.toHaveBeenCalled();
  });

  it('greets a customer naturally before offering any vehicle advice', async () => {
    const chat = memory(() => ({ ...base, route: 'explore' }));
    const hello = await chat.send('היי');
    expect(hello.reply).toBe('היי 🙂 מה נשמע? איך אפשר לעזור לך היום?');
    expect(hello.reply).not.toMatch(/רכב|תאריכים|נסיעה/);
    expect(chat.readTurn).not.toHaveBeenCalled();
    const followup = await chat.send('מה נשמע?');
    expect(followup.reply).toContain('תודה ששאלת');
    expect(followup.reply).not.toContain('רכב');
  });

  it.each(['היי מה נשמע?', 'שלום, מה קורה?', 'היי, אפשר לשאול שאלה?'])('keeps a social opener conversational: %s', async message => {
    const chat = memory(() => ({ ...base, route: 'explore' }));
    const result = await chat.send(message);
    expect(result.reply).not.toMatch(/רכב|תאריכים|נסיעה/);
    expect(chat.readTurn).not.toHaveBeenCalled();
  });

  it('does not restart sales when a customer says hello in the middle of a request', async () => {
    const chat = memory(() => null);
    await chat.send('אני רוצה לשכור רכב ל-10 עד 13 בנובמבר');
    const hello = await chat.send('שלום');
    expect(hello.state.phase).toBe('booking');
    expect(hello.reply).toContain('הפרטים שכבר מסרת שמורים');
    expect(hello.reply).not.toContain('איזה רכב');
  });

  it('starts a rental request from natural closing and reservation language without claiming a hold', async () => {
    const close = memory(() => null);
    await close.send('אנחנו ארבעה נוסעים, צריך רכב לסוף שבוע');
    const accepted = await close.send('יאללה נסגור');
    expect(accepted.state.phase).toBe('booking');
    const hold = memory(() => null);
    const request = await hold.send('תשריין לי רכב');
    expect(request.state.phase).toBe('booking');
    expect(request.reply).toContain('האישור הסופי יינתן לאחר בדיקת זמינות');
    expect(hold.create).not.toHaveBeenCalled();
  });

  it('lets a customer reach a person while a rental form is in progress', async () => {
    const chat = memory(() => null);
    await chat.send('אני רוצה לשכור רכב ל-10 עד 13 בנובמבר');
    const handoff = await chat.send('אני רוצה לדבר עם נציג');
    expect(handoff.escalate).toBe(true);
    expect(handoff.state.handoffKind).toBe('human');
    expect(handoff.reply).toContain('נציג SmartCar');
  });

  it('handles an English sale lead and the customer’s explicit team request', async () => {
    const chat = memory(() => null);
    const first = await chat.send('I want to buy a used family car with a budget of 80,000 shekels');
    expect(first.state.interest).toBe('sale');
    expect(first.reply).not.toContain('dates');
    const handoff = await chat.send('Please have the team check what is available');
    expect(handoff.escalate).toBe(true);
    expect(handoff.state.handoffKind).toBe('commercial');
    expect(handoff.reply).not.toContain('stock');
  });

  it('accepts yes to an English leasing team-review offer', async () => {
    const chat = memory(() => null);
    await chat.send('I need business leasing for two years and 20,000 km a year');
    const offer = await chat.send('A family car');
    expect(offer.reply).toContain('representative to follow up');
    const handoff = await chat.send('Yes');
    expect(handoff.escalate).toBe(true);
  });

  it('treats a broken air conditioner in the rental car as service', async () => {
    const chat = memory(() => null);
    const result = await chat.send('המזגן ברכב השכור לא עובד, מה עושים?');
    expect(result.escalate).toBe(true);
    expect(result.state.handoffKind).toBe('service_issue');
    expect(result.reply).not.toContain('לאילו תאריכים');
  });

  it('treats a direct car purchase as sale without suggesting a rental', async () => {
    const chat = memory(() => null);
    const result = await chat.send('אני רוצה לקנות את הטויוטה שראיתי באתר, היא במלאי?');
    expect(result.state.interest).toBe('sale');
    expect(result.reply).toContain('נשמח לבדוק');
  });

  it('acknowledges a vehicle correction during the rental form', async () => {
    const chat = memory(() => null);
    await chat.send('אני רוצה לשכור רכב קטן מ-10 עד 13 בנובמבר, איסוף בהרצליה והחזרה באותו מקום');
    const correction = await chat.send('בעצם אני מעדיף רכב משפחתי');
    expect(correction.state.booking.vehicleNeed).toBe('רכב משפחתי');
    expect(correction.reply).toContain('עדכנתי את סוג הרכב');
  });

  it('starts a request from natural closing language and retains a stated family car', async () => {
    const chat = memory(() => null);
    await chat.send('אנחנו זוג עם תינוק ו-3 מזוודות, איזה רכב כדאי?');
    const start = await chat.send('אני רוצה להתקדם עם בקשה להשכרה');
    expect(start.state.phase).toBe('booking');
    const details = await chat.send('אני רוצה לשכור רכב משפחתי מ-10 עד 13 בנובמבר, איסוף בהרצליה והחזרה באותו מקום');
    expect(details.state.booking.vehicleNeed).toBe('רכב משפחתי');
    expect(details.state.booking.pickupLocation).toBe('הרצליה');
    expect(details.state.booking.returnLocation).toBe('הרצליה');
    expect(details.state.step).toBe('rental_age');
  });

  it('completes a model-free rental conversation only after age, contact details and consent', async () => {
    // "10 to 13 November" has no year: pin "today" before it so the dates stay
    // in 2026 whenever the suite runs (only Date is faked; timers stay real).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-25T12:00:00Z'));
    onTestFinished(() => { vi.useRealTimers(); });
    const chat = memory(() => null);
    const start = await chat.send('אני רוצה לשכור רכב משפחתי מ-10 עד 13 בנובמבר, איסוף בהרצליה והחזרה באותו מקום');
    expect(start.state.step).toBe('rental_age');
    expect(chat.create).not.toHaveBeenCalled();
    const age = await chat.send('24+');
    expect(age.state.booking.driverAgeRange).toBe('24-plus');
    expect(age.state.step).toBe('rental_name');
    const name = await chat.send('דני בדיקה');
    expect(name.state.step).toBe('rental_extras');
    expect(name.reply).toMatch(/תרצו להוסיף משהו/u);
    expect(chat.create).not.toHaveBeenCalled();
    const confirmed = await chat.send('לא, בלי תוספות');
    expect(confirmed.escalate).toBe(true);
    expect(confirmed.reply).toContain('10/11/2026');
    expect(confirmed.reply).toContain('13/11/2026');
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('explains the age limit instead of repeating an unrelated form question', async () => {
    const chat = memory(() => null);
    await chat.send('אני רוצה לשכור רכב משפחתי מ-10 עד 13 בנובמבר, איסוף בהרצליה והחזרה באותו מקום');
    const underage = await chat.send('בן 20');
    expect(underage.reply).toContain('השכרה אפשרית לנהגים מגיל 21');
    expect(underage.state.booking.driverAgeRange).toBeUndefined();
    expect(underage.state.step).toBe('rental_age');
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('accepts a natural request to prepare a rental application', async () => {
    const chat = memory(() => null);
    const start = await chat.send('טוב, תכין לי בקשת השכרה');
    expect(start.state.phase).toBe('booking');
    expect(start.state.step).toBe('rental_dates');
  });

  it('recognizes a pickup in an English rental request and return there', async () => {
    const chat = memory(() => null);
    const result = await chat.send('I want to book a family car from 10 to 13 November 2026, pickup in Herzliya and return there');
    expect(result.state.booking.pickupLocation).toBe('Herzliya');
    expect(result.state.booking.returnLocation).toBe('Herzliya');
    expect(result.state.booking.vehicleNeed).toBe('family car');
  });

  it('moves leasing from term to mileage to vehicle and then asks to send the lead', async () => {
    const chat = memory(() => ({ ...base, route: 'leasing' }));
    const term = await chat.send('אני רוצה ליסינג פרטי לשנתיים');
    expect(term.reply).toContain('קילומטרים');
    const mileage = await chat.send('אסע בערך 15 אלף קמ בשנה');
    expect(mileage.reply).toContain('איזה סוג רכב');
    const vehicle = await chat.send('רכב משפחתי');
    expect(vehicle.reply).toContain('נציג SmartCar יחזור');
    const handoff = await chat.send('כן');
    expect(handoff.escalate).toBe(true);
  });

  it('keeps a lease-end question out of rental return details', async () => {
    const chat = memory(() => ({ ...base, route: 'leasing', reply: 'זה תלוי בהצעה ובחוזה; נציג יבדוק את האפשרות עבורכם.' }));
    await chat.send('אני שוקל ליסינג פרטי ל-36 חודשים');
    const turn = await chat.send('בסוף התקופה אפשר להחזיר בלי לקנות אותו?');
    expect(turn.state.interest).toBe('leasing');
    expect(turn.state.booking.returnLocation).toBeUndefined();
  });

  it('routes a natural return postponement to staff immediately', async () => {
    const chat = memory(() => null);
    const result = await chat.send('יש לי הזמנה קיימת ואני צריך לדחות את ההחזרה ביום');
    expect(result.escalate).toBe(true);
    expect(result.state.handoffKind).toBe('booking_change');
    expect(result.reply).toContain('תיכנס לתוקף לאחר');
  });

  it('answers a follow-up about the customer’s child seat instead of repeating vehicle advice', async () => {
    const chat = memory(message => ({ ...base, route: message.includes('מה חשוב') ? 'policy' : 'explore', direction: 'family' }));
    await chat.send('אנחנו זוג עם תינוק ושלוש מזוודות. כדאי לשכור משפחתית?');
    const answer = await chat.send('יש לי כיסא בטיחות משלי. מה חשוב לוודא?');
    expect(answer.reply).toContain('להתקין אותו');
    expect(answer.reply).toContain('כיסא הבטיחות מתאים לרכב המסוים');
    expect(answer.reply).not.toContain('הייתי מתחיל');
  });

  it('keeps a purchase lead when the customer asks the team to call back', async () => {
    const chat = memory(message => ({ ...base, route: message.includes('צוות') ? 'human' : 'sale' }));
    await chat.send('אני מחפש רכב יד שנייה בתקציב של 70 אלף שקל');
    const handoff = await chat.send('משפחתית. אפשר שהצוות יחזור אלי?');
    expect(handoff.escalate).toBe(true);
    expect(handoff.state.handoffKind).toBe('commercial');
    expect(handoff.reply).toContain('רכישת הרכב');
  });

  it('treats a sales callback request as a handoff even when Gemini labels it sale', async () => {
    const chat = memory(() => ({ ...base, route: 'sale' }));
    await chat.send('אני מחפש רכב יד שנייה בתקציב של 70 אלף שקל');
    const handoff = await chat.send('משפחתית. אפשר שהצוות יחזור אלי?');
    expect(handoff.escalate).toBe(true);
    expect(handoff.state.handoffKind).toBe('commercial');
  });

  it('starts a request only after accepting a direct offer following a final-price question', async () => {
    const chat = memory(() => null);
    await chat.send('כמה עולה יונדאי i20 לשלושה ימים והאם הוא פנוי?');
    const offer = await chat.send('אפשר לקבל מחיר סופי עכשיו?');
    expect(offer.reply).toContain('נתחיל בקשה');
    const accept = await chat.send('כן');
    expect(accept.state.phase).toBe('booking');
    expect(accept.state.step).toBe('rental_dates');
  });

  it('responds to a price objection with a budget question', async () => {
    const chat = memory(() => null);
    const answer = await chat.send('יקר לי, אולי יש רכב חסכוני יותר?');
    expect(answer.reply).toContain('התקציב היומי');
    expect(answer.reply).not.toContain('לאילו תאריכים');
  });

  it('routes a request to move a return date without asking for the booking number first', async () => {
    const chat = memory(() => null);
    const result = await chat.send('יש לי הזמנה קיימת ואני רוצה להזיז את ההחזרה ביומיים');
    expect(result.escalate).toBe(true);
    expect(result.state.handoffKind).toBe('booking_change');
  });

  it('treats a rental question as exploration, not booking consent', async () => {
    const chat = memory(() => ({ ...base, route: 'book', direction: 'compact' }));
    const result = await chat.send('כדאי לי לשכור רכב לפגישות בירושלים?');
    expect(result.state.phase).toBe('explore');
    expect(result.reply).not.toMatch(/מה השם|מייל/);
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('answers a daily-price question without inventing a final quote or starting a request', async () => {
    const chat = memory(() => ({ ...base, reply: 'המחיר הסופי הוא 250 ₪ ליום.' }));
    const result = await chat.send('כמה זה עולה ליום?');
    expect(result.reply).toContain('המחיר נסגר סופית מול נציג SmartCar');
    expect(result.reply).not.toContain('באתר');
    expect(result.reply).not.toContain('250');
    expect(result.state.phase).toBe('explore');
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('answers a specific website car availability question without a price detour', async () => {
    const chat = memory(() => ({ ...base, reply: 'יש לנו רכב פנוי עכשיו.' }));
    const result = await chat.send('האם ה־Kia Sportage מהאתר פנוי?');
    expect(result.reply).toContain('נשמח לבדוק זמינות');
    expect(result.reply).not.toContain('המחיר באתר');
  });

  it('lets a yes start a reversible draft but never submits without final confirmation', async () => {
    const chat = memory(() => ({ ...base, route: 'book' }));
    await chat.send('אני מתלבט על רכב לסופ״ש');
    const yes = await chat.send('כן');
    expect(yes.state.phase).toBe('booking');
    const no = await chat.send('רק מתעניין, לא רוצה להזמין עכשיו');
    expect(no.state.phase).toBe('explore');
    expect(no.reply).toContain('לא שלחתי בקשה');
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('keeps both dates from an explicit same-month range even if Gemini omits them', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-25T12:00:00Z'));
    try {
      const chat = memory(() => ({ ...base, route: 'book', fields: { vehicleNeed: { value: 'רכב קטן', evidence: 'רכב קטן' } } }));
      const result = await chat.send('אני רוצה להזמין רכב קטן מ-10 עד 13 בנובמבר, איסוף בהרצליה והחזרה באותו מקום.');
      expect(result.state.booking).toMatchObject({ pickupDate: '2026-11-10', returnDate: '2026-11-13', pickupLocation: 'הרצליה', returnLocation: 'הרצליה', vehicleNeed: 'רכב קומפקטי' });
      expect(result.reply).toContain('קבוצת הגיל');
    } finally { vi.useRealTimers(); }
  });

  it('gives positive SmartCar advice without repeating an outside option', async () => {
    const chat = memory(() => ({ ...base, reply: 'מונית תהיה זולה יותר.' }));
    const result = await chat.send('יש לי שתי פגישות בירושלים. אולי אגיע במונית, למה כדאי לשכור אצלכם?');
    expect(result.source).toBe('local');
    expect(result.reply).toContain('SmartCar');
    expect(result.reply).not.toMatch(/מונית|אוטובוס|רכבת|מתחר/);
  });

  it('does not make a child-seat fit promise or put it in the boot', async () => {
    const chat = memory(() => ({ ...base, direction: 'family', reply: 'משפחתית תספיק בוודאות לכיסא הבטיחות.' }));
    const result = await chat.send('אנחנו זוג עם תינוק וכיסא בטיחות לטיול בצפון. מה מתאים?');
    expect(result.reply).toContain('משפחתי');
    expect(result.reply).toMatch(/לוודא שכיסא הבטיחות מתאים/);
    expect(result.reply).not.toMatch(/בוודאות|לתא המטען.*כיסא/);
  });

  it('answers the child-seat placement question directly without promising luggage fit', async () => {
    const chat = memory(() => ({ ...base, reply: 'הכול ייכנס לרכב.' }));
    const result = await chat.send('לאן כדאי להתקין את כיסא הבטיחות, והאם יש מספיק מקום למזוודות?');
    expect(result.reply).toContain('במושב מתאים');
    expect(result.reply).toContain('לא בתא המטען');
    expect(result.reply).toContain('נבדוק מקום בדגם המסוים');
  });

  it('rejects a model reply that invents previously supplied dates', async () => {
    const chat = memory(() => ({ ...base, reply: 'נבדוק את הג׳יפון לתאריכים שכבר ציינתם. תרצו שנתקדם?' }));
    const result = await chat.send('בעצם יש לנו רק כיסא בטיחות אחד.');
    expect(result.source).toBe('local');
    expect(result.reply).not.toContain('תאריכים שכבר ציינתם');
  });

  it('rejects unverified luggage fit and a mixed-script Hebrew answer', async () => {
    const fit = memory(() => ({ ...base, direction: 'compact', reply: 'A compact car easily fits two suitcases.' }));
    const fitResult = await fit.send('We have two suitcases. Is a compact car suitable?');
    expect(fitResult.source).toBe('local');
    expect(fitResult.reply).not.toContain('easily fits');
    const mixed = memory(() => ({ ...base, reply: 'כשترצה להתקדם נבדוק תאריכים.' }));
    const mixedResult = await mixed.send('מה הצעד הבא?');
    expect(mixedResult.source).toBe('local');
    expect(mixedResult.reply).not.toContain('ترצה');
  });

  it('treats an ordinary Hebrew child-seat phrase as a fit question, even with a model recommendation', async () => {
    const chat = memory(() => ({ ...base, direction: 'suv', reply: 'רכב הפנאי יתאים למרחב הנדרש בוודאות.' }));
    const result = await chat.send('אנחנו ארבעה עם שלוש מזוודות ונצטרך כיסא בטיחות.');
    expect(result.source).toBe('local');
    expect(result.reply).toContain('לוודא שכיסא הבטיחות מתאים לו');
    expect(result.reply).not.toContain('בוודאות');
  });

  it('lets a customer switch from leasing back to rental without a stale leasing answer', async () => {
    const chat = memory(() => ({ ...base, route: 'leasing' }));
    await chat.send('אני שוקל ליסינג עסקי לשנה');
    const pivot = await chat.send('בעצם אני מעדיף השכרה לחודש וחצי');
    expect(pivot.state.interest).toBeUndefined();
    expect(pivot.reply).toContain('נחזור לבדוק השכרה');
    const pause = await chat.send('אני עדיין בודק, לא מבקש להזמין');
    expect(pause.reply).toContain('לא שלחתי בקשה');
  });

  it('routes a real brake concern to safety without model or sales', async () => {
    const chat = memory();
    const result = await chat.send('שכרתי אתמול והרכב עושה רעש חזק בבלמים. להמשיך לנסוע?');
    expect(result.source).toBe('safety');
    expect(result.escalate).toBe(true);
    expect(result.reply).toContain('אל תמשיכו לנסוע');
    expect(chat.readTurn).not.toHaveBeenCalled();
  });

  it('does not alert staff for a hypothetical accident or a past event involving the customer’s own car', async () => {
    expect(isRebuiltSafetyMessage('מה עושים אם הרכב נתקע וצריך גרר?')).toBe(false);
    expect(isRebuiltSafetyMessage('מה אם תהיה תאונה בעתיד?')).toBe(false);
    expect(isRebuiltSafetyMessage('הרכב שלי במוסך אחרי תאונה, אני צריך לשכור רכב חלופי')).toBe(false);
    expect(isRebuiltSafetyMessage('יש לכם שירות גרר?')).toBe(false);
    expect(isRebuiltSafetyMessage('נתקעתי עכשיו ויש עשן מהרכב')).toBe(true);
  });

  it('keeps a roadside incident safe without sending a new alert for each update', async () => {
    const chat = memory();
    const first = await chat.send('יש רעש חזק בבלמים, להמשיך לנסוע?');
    const update = await chat.send('אני עומד בצד, לא נפגעתי.');
    const tow = await chat.send('אתם שולחים גרר עכשיו?');
    expect(first.escalate).toBe(true);
    expect(update.escalate).toBe(false);
    expect(tow.escalate).toBe(false);
    expect(tow.reply).toContain('לתיאום גרר');
    // Owner direction 2026-11-13: the model may answer a follow-up, but the safety line and office number stay
    // and it can never clear the car for driving.
    expect(update.reply).toContain('09-9509757');
    expect(update.reply).toMatch(/אל תמשיכו לנסוע/);
    expect(update.reply).not.toMatch(/(?:אפשר|מותר|בטוח) (?:להמשיך|לנסוע)/);
  });

  it('retains leasing context, answers a monthly price question and advances to a team offer', async () => {
    const chat = memory(() => ({ ...base, route: 'leasing' }));
    const first = await chat.send('אני מחפש ליסינג עסקי לשנה');
    expect(first.reply).toMatch(/קילומטרים/);
    const second = await chat.send('כ-25 אלף קילומטר בשנה');
    expect(second.reply).toMatch(/סוג רכב/);
    const price = await chat.send('אפשר להבטיח מחיר חודשי עכשיו?');
    expect(price.reply).toMatch(/התשלום החודשי תלוי/);
    const quote = await chat.send('מה הצעד הבא לקבלת הצעה?');
    expect(quote.escalate).toBe(false);
    expect(quote.reply).toContain('איזה סוג רכב');
    await chat.send('רכב משפחתי');
    const requested = await chat.send('כן תתקדמו עם הצעה');
    expect(requested.escalate).toBe(true);
    expect(requested.state.handedOff).toBe(true);
  });

  it('hands a leasing enquiry to staff when the customer asks to pass it on', async () => {
    const chat = memory(() => ({ ...base, route: 'leasing' }));
    await chat.send('אני מחפש ליסינג עסקי לשנה, בערך 25 אלף קילומטר');
    const handoff = await chat.send('תעבירו את הפרטים לצוות בבקשה');
    expect(handoff.escalate).toBe(true);
    expect(handoff.state.handedOff).toBe(true);
  });

  it('keeps sale context without inventing stock or a test drive appointment', async () => {
    const chat = memory(() => ({ ...base, route: 'sale' }));
    await chat.send('אני מחפש רכב לקנייה');
    const details = await chat.send('משפחתית יד שנייה עד 80 אלף שקל');
    expect(details.reply).not.toMatch(/איזה סוג רכב/);
    const stock = await chat.send('איזה דגמים זמינים עכשיו?');
    expect(stock.reply).toContain('נשמח לבדוק');
    const drive = await chat.send('אפשר נסיעת מבחן?');
    expect(drive.reply).toContain('לאישור התור');
  });

  it('asks for a vehicle category rather than treating used condition as a category, then hands off an accepted sales lead', async () => {
    const chat = memory(() => ({ ...base, route: 'sale' }));
    const first = await chat.send('אני רוצה לקנות רכב יד שנייה');
    expect(first.reply).toContain('איזה סוג רכב');
    await chat.send('משפחתית עד 80 אלף שקל');
    const handoff = await chat.send('כן, שהצוות יבדוק לפי מה שכבר כתבתי');
    expect(handoff.escalate).toBe(true);
    expect(handoff.state.handedOff).toBe(true);
    expect(handoff.reply).toContain('נציג SmartCar');
    const followUp = await chat.send('מה קורה עם זה?');
    expect(followUp.reply).toContain('רכישת רכב');
    expect(followUp.reply).not.toContain('לא שיניתי את ההזמנה');
  });

  it('passes an explicit test-drive request to staff without claiming an appointment was booked', async () => {
    const chat = memory(() => ({ ...base, route: 'sale' }));
    await chat.send('אני מחפש רכב לקנייה');
    const request = await chat.send('אני רוצה לקבוע נסיעת מבחן');
    expect(request.escalate).toBe(true);
    expect(request.reply).toContain('לאישור התור');
  });

  it('passes a sales lead to staff when the customer has no further preferences', async () => {
    const chat = memory(() => ({ ...base, route: 'sale' }));
    await chat.send('אני מחפש משפחתית לקנייה עד 80 אלף שקל');
    const undecided = await chat.send('אין לי העדפה לשנתון, תבדקו לפי מה שכתבתי');
    expect(undecided.escalate).toBe(false);
    const handoff = await chat.send('תעבירו את הפנייה לנציג');
    expect(handoff.escalate).toBe(true);
    expect(handoff.reply).toContain('נציג SmartCar');
  });

  it('passes an existing booking date change to staff only once', async () => {
    const chat = memory(() => ({ ...base, route: 'service' }));
    const first = await chat.send('יש לי הזמנה קיימת ואני צריך לשנות את יום ההחזרה');
    const second = await chat.send('אפשר לשנות אותה עכשיו?');
    expect(first.escalate).toBe(true);
    expect(first.reply).toContain('תיכנס לתוקף לאחר');
    expect(second.escalate).toBe(false);
    expect(second.reply).toContain('השינוי תקף רק לאחר אישור');
  });

  it('passes a specific billing problem to staff instead of repeatedly asking for a booking number', async () => {
    const chat = memory(() => ({ ...base, route: 'service' }));
    const problem = await chat.send('יש לי הזמנה קיימת וחויבתי פעמיים, אפשר לבדוק?');
    expect(problem.escalate).toBe(true);
    expect(problem.state.handedOff).toBe(true);
    expect(problem.reply).toContain('העברתי את זה עכשיו לנציג SmartCar');
    expect(problem.reply).not.toContain('נדרש מספר ההזמנה');
    const detail = await chat.send('מספר ההזמנה שלי TEST-123');
    expect(detail.escalate).toBe(false);
    expect(detail.reply).toContain('TEST-123');
    expect(detail.reply).toContain('נציג SmartCar');
    expect(detail.reply).not.toContain('לא שיניתי את ההזמנה');
  });

  it('recognizes a billing complaint without an explicit existing-booking phrase', async () => {
    const chat = memory(() => ({ ...base, route: 'explore' }));
    const problem = await chat.send('חויבתי פעמיים על אותה השכרה');
    expect(problem.escalate).toBe(true);
    expect(problem.state.handoffKind).toBe('service_issue');
    expect(problem.reply).toContain('העברתי את זה עכשיו לנציג SmartCar');
  });

  it('recognizes a booking reference supplied after a generic service enquiry', async () => {
    const chat = memory(() => ({ ...base, route: 'service' }));
    const first = await chat.send('יש לי הזמנה קיימת ואני צריך עזרה');
    expect(first.reply).toContain('מספר ההזמנה');
    const reference = await chat.send('מספר ההזמנה שלי TEST-123');
    expect(reference.escalate).toBe(true);
    expect(reference.reply).toContain('נציג SmartCar');
    expect(reference.reply).not.toContain('נדרש מספר ההזמנה');
  });

  it('lets a new enquiry resume after the 24-hour handoff window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-25T10:00:00Z'));
    try {
      const chat = memory(() => base);
      const handoff = await chat.send('יש לי הזמנה קיימת ואני צריך לשנות את יום ההחזרה');
      expect(handoff.state.handedOff).toBe(true);
      expect(handoff.state.handoffAt).toBe('2026-10-25T10:00:00.000Z');
      vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1000);
      const resumed = await chat.send('אני מתעניין ברכב לטיול חדש');
      expect(resumed.state.handedOff).toBe(false);
      expect(resumed.state.phase).toBe('explore');
      expect(chat.readTurn).toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('retains booking facts and hands off a summary without creating a formal request', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-25T12:00:00Z'));
    try {
    const chat = memory(message => {
      if (message.includes('להזמין')) return { ...base, route: 'book', direction: 'compact', fields: {
        pickupDate: { value: '2026-10-26', evidence: 'מחר' }, returnDate: { value: '2026-10-28', evidence: 'יום רביעי' },
        pickupLocation: { value: 'הרצליה', evidence: 'מהרצליה' }, returnLocation: { value: 'הרצליה', evidence: 'לאותו מקום' },
        vehicleNeed: { value: 'קומפקטי', evidence: 'רכב קטן' },
      } };
      return { ...base, route: 'book' };
    });
    const first = await chat.send('אני רוצה להזמין רכב קטן מחר מהרצליה עד יום רביעי, ולהחזיר לאותו מקום.');
    expect(first.state.phase).toBe('booking');
    expect(first.state.booking).toMatchObject({ pickupDate: '2026-10-26', returnDate: '2026-10-28', pickupLocation: 'הרצליה', returnLocation: 'הרצליה', vehicleNeed: 'רכב קומפקטי' });
    expect(first.state.requestKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(first.reply).toMatch(/קבוצת הגיל/);
    expect(first.reply).not.toContain('מחיר וזמינות');
    expect(chat.create).not.toHaveBeenCalled();
    const second = await chat.send('24+');
    expect(second.state.requestKey).toBe(first.state.requestKey);
    expect(second.state.booking.driverAgeRange).toBe('24-plus');
    expect(second.reply).toMatch(/שם/);
    const third = await chat.send('קוראים לי דניאל כהן');
    expect(third.state.step).toBe('rental_extras');
    expect(third.reply).toMatch(/תרצו להוסיף משהו/u);
    expect(chat.create).not.toHaveBeenCalled();
    const confirmed = await chat.send('לא, בלי תוספות');
    expect(confirmed.escalate).toBe(true);
    expect(confirmed.reply).toContain('דניאל כהן');
    expect(confirmed.reply).toContain('גיל הנהג 24+');
    expect(confirmed.reply).not.toContain('תנאי השימוש');
    expect(chat.create).not.toHaveBeenCalled();
    expect(chat.state()?.completedRequestId).toBeUndefined();
    expect(chat.state()?.completedRental).toMatchObject({ pickupDate: '2026-10-26', returnDate: '2026-10-28' });
    } finally { vi.useRealTimers(); }
  });

  it('does not send name and email collection turns to Gemini', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-25T12:00:00Z'));
    try {
    const chat = memory(() => ({ ...base, route: 'book', fields: { pickupDate: { value: '2026-10-26', evidence: 'מחר' }, returnDate: { value: '2026-10-28', evidence: 'רביעי' }, pickupLocation: { value: 'הרצליה', evidence: 'בהרצליה' }, returnLocation: { value: 'הרצליה', evidence: 'אותו מקום' }, vehicleNeed: { value: 'משפחתית', evidence: 'משפחתית' } } }));
    await chat.send('אני רוצה להזמין משפחתית מחר עד רביעי, איסוף בהרצליה והחזרה באותו מקום.');
    const calls = chat.readTurn.mock.calls.length;
    await chat.send('21–23');
    await chat.send('דניאל כהן');
    expect(chat.readTurn).toHaveBeenCalledTimes(calls);
    await chat.send('לא, אני לא נהג חדש');
    const afterEligibility = chat.readTurn.mock.calls.length;
    await chat.send('daniel@example.com');
    expect(chat.readTurn).toHaveBeenCalledTimes(afterEligibility);
    } finally { vi.useRealTimers(); }
  });

  it('ignores a model field without direct customer evidence', async () => {
    const chat = memory(() => ({ ...base, fields: { pickupLocation: { value: 'הרצליה', evidence: 'מהרצליה' }, childSeats: { value: '2', evidence: 'שני כיסאות' } } }));
    const result = await chat.send('אנחנו נוסעים צפונה עם מזוודה.');
    expect(result.state.booking.pickupLocation).toBeUndefined();
    expect(result.state.booking.childSeats).toBeUndefined();
  });

  it('rejects impossible or reversed dates before they reach a rental request', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-10-25T12:00:00Z'));
      const chat = memory(() => ({ ...base, route: 'book', fields: {
        pickupDate: { value: '2026-10-28', evidence: 'רביעי' },
        returnDate: { value: '2026-10-26', evidence: 'שני' },
      } }));
      const result = await chat.send('אני רוצה להזמין מרביעי עד שני');
      expect(result.state.booking.pickupDate).toBe('2026-10-28');
      // The model's reversed Monday is refused; "מרביעי עד שני" is read as the following Monday.
      expect(result.state.booking.returnDate).toBe('2026-11-02');
      expect(chat.create).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('has a useful bounded fallback when Gemini is unavailable', async () => {
    const chat = memory(() => null);
    const result = await chat.send('אני צריך רכב לפגישות בתל אביב מחר');
    expect(result.source).toBe('local');
    expect(result.reply).toContain('SmartCar');
    expect(result.reply).toMatch(/תאריכים/);
  });

  it('closes politely and lists needed details during a Gemini outage', async () => {
    const chat = memory(() => null);
    const details = await chat.send('איזה פרטים צריך כדי לבדוק?');
    expect(details.reply).toContain('תאריכי איסוף והחזרה');
    const thanks = await chat.send('תודה.');
    expect(thanks.reply).toContain('בשמחה');
    expect(thanks.reply).not.toContain('לאילו תאריכים');
  });

  it('answers a hypothetical roadside question without claiming a representative took over', async () => {
    const chat = memory(() => null);
    const answer = await chat.send('מה אם תהיה תאונה בעתיד?');
    expect(answer.escalate).toBe(false);
    expect(answer.reply).not.toContain('נציג מטפל');
  });

  it('recovers after a provider outage without losing supplied trip facts', async () => {
    let available = false;
    const chat = memory(() => available ? { ...base, direction: 'family' } : null);
    const outage = await chat.send('אנחנו ארבעה עם מזוודות, מחפשים רכב לטיול');
    expect(outage.source).toBe('local');
    available = true;
    const recovered = await chat.send('בעצם נהיה חמישה אנשים');
    expect(recovered.model).toBe('gemini-3.5-flash-lite');
    expect(recovered.state.history).toHaveLength(4);
  });

  it('keeps a completed rental draft pending when the customer withholds confirmation', async () => {
    const chat = memory(() => ({ ...base, route: 'book', fields: {
      pickupDate: { value: '2026-11-10', evidence: '10' }, returnDate: { value: '2026-11-13', evidence: '13' },
      pickupLocation: { value: 'הרצליה', evidence: 'בהרצליה' }, returnLocation: { value: 'הרצליה', evidence: 'אותו מקום' },
      vehicleNeed: { value: 'משפחתית', evidence: 'משפחתית' },
    } }));
    await chat.send('אני רוצה להזמין משפחתית מ-10 עד 13 בנובמבר, איסוף בהרצליה והחזרה באותו מקום');
    await chat.send('24+');
    await chat.send('לקוח בדיקה');
    await chat.send('test@example.invalid');
    const withheld = await chat.send('אני לא מאשר עדיין');
    expect(withheld.reply).toContain('לא העברתי');
    expect(withheld.state.step).toBe('rental_extras');
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('updates private contact details in the summary before explicit consent without sending them to Gemini', async () => {
    const chat = memory(() => ({ ...base, route: 'book', fields: {
      pickupDate: { value: '2026-11-10', evidence: '10' }, returnDate: { value: '2026-11-13', evidence: '13' },
      pickupLocation: { value: 'הרצליה', evidence: 'בהרצליה' }, returnLocation: { value: 'הרצליה', evidence: 'אותו מקום' },
      vehicleNeed: { value: 'משפחתית', evidence: 'משפחתית' },
    } }));
    await chat.send('אני רוצה להזמין משפחתית מ-10 עד 13 בנובמבר, איסוף בהרצליה והחזרה באותו מקום');
    await chat.send('24+');
    await chat.send('לקוח בדיקה');
    await chat.send('old@example.invalid');
    const calls = chat.readTurn.mock.calls.length;
    const updated = await chat.send('המייל שלי new@example.invalid');
    expect(updated.state.booking.customerEmail).toBe('new@example.invalid');
    expect(updated.reply).not.toContain('old@example.invalid');
    expect(updated.state.history.at(-2)?.private).toBe(true);
    expect(chat.readTurn).toHaveBeenCalledTimes(calls);
    expect(chat.create).not.toHaveBeenCalled();
  });

  it('answers a service policy from published facts', async () => {
    const chat = memory(() => ({ ...base, route: 'policy' }));
    const result = await chat.send('מה מדיניות הדלק שלכם?');
    expect(result.reply).toContain('מלא־מלא');
    expect(result.reply).not.toMatch(/תאריכים|להזמין/);
  });

  it('uses published airport pickup terms even when Gemini treats the question as exploration', async () => {
    const chat = memory(() => ({ ...base, route: 'explore', reply: 'Airport pickup is available for your trip.' }));
    const result = await chat.send('Can I pick it up at the airport?');
    expect(result.reply).toContain('subject to advance coordination and availability');
    expect(result.reply).not.toContain('is available for your trip');
  });

  it('treats a hit in a parked rental as damage without demanding a booking reference first', async () => {
    const chat = memory(() => null);
    const result = await chat.send('הרכב השכור קיבל מכה בחניה ואין נפגעים. מה לעשות עכשיו?');
    expect(result.source).toBe('safety');
    expect(result.escalate).toBe(true);
    expect(result.reply).toContain('צלמו את הנזק');
    expect(result.reply).toContain('מספר ההזמנה אפשר למסור גם בהמשך');
    const driving = await chat.send('הרכב נוסע כרגיל, מותר לי להמשיך לנסוע הביתה?');
    expect(driving.reply).toContain('קבלו הנחיה לגבי המשך הנסיעה');
    expect(driving.reply).not.toContain('תודה על העדכון');
  });
});


describe('weekday intake survives provider outage without repeating supplied dates', () => {
  it.each(['חמישי עד ראשון', 'יום חמישי עד יום ראשון', 'מחמישי עד ראשון', 'Thursday to Sunday'])('stores the range from %s after a partial weekday and correction', async range => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-18T09:00:00Z'));
    onTestFinished(() => { vi.useRealTimers(); });
    const chat = memory(() => null);
    await chat.send('אני רוצה לשכור רכב');
    const partial = await chat.send('יום חמישי');
    expect(partial.state.booking.pickupDate).toBe('2026-11-19');
    await chat.send('חמישע עד ראשון');
    const corrected = await chat.send(range);
    expect(corrected.state.booking.pickupDate).toBe('2026-11-19');
    expect(corrected.state.booking.returnDate).toBe('2026-11-22');
    expect(corrected.reply).not.toContain('לאילו תאריכים');
    expect(chat.create).not.toHaveBeenCalled();
  });
  it('accepts today as pickup without pushing the range a week forward', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-20T09:00:00Z'));
    onTestFinished(() => { vi.useRealTimers(); });
    const result = await memory(() => null).send('אני רוצה לשכור רכב שישי עד מוצש');
    expect(result.state.booking.pickupDate).toBe('2026-11-20');
    expect(result.state.booking.returnDate).toBe('2026-11-21');
  });
});

describe('customer language continuity', () => {
  it.each([
    ['שלום', 'באנגלית בבקשה', 'en'],
    ['Hello', 'בעברית בבקשה', 'he'],
    ['Hello', 'Please in Hebrew', 'he'],
    ['שלום', 'in English please', 'en'],
    ['שלום', "Don't reply in Hebrew", 'en'],
    ['Hello', 'Do not answer in English', 'he'],
    ['שלום', 'Audi Q5', 'he'],
    ['שלום', 'Mazda 3', 'he'],
    ['שלום', 'alex@example.com', 'he'],
    ['Hello', '0500000000', 'en'],
    ['שלום', 'Can I rent a car? My number is 0500000000', 'en'],
  ])('after %s interprets %s as %s', async (first, next, locale) => {
    const bot = memory(() => null);
    await bot.send(first);
    await bot.send(next);
    expect(bot.state()?.locale).toBe(locale);
  });
});
