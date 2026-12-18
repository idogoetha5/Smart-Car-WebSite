import { expect, it, vi } from 'vitest';
import { getRebuiltBotReply, type RebuildState, type RebuildStore } from '@/lib/whatsapp-rebuild';

function chat(locale: 'he' | 'en' = 'he', extras = false) {
  let state: RebuildState = {
    version: 2, phase: 'booking', step: extras ? 'rental_extras' : 'rental_age', locale,
    rentalExtrasAsked: extras,
    booking: { pickupDate: '2027-05-11', returnDate: '2027-05-16', pickupLocation: 'Haifa',
      returnLocation: 'Haifa', vehicleNeed: 'mini',
      ...(extras ? { customerName: 'Demo Example', driverAgeRange: '24-plus' } : {}) },
    history: [{ from: 'bot', text: extras ? 'תרצו להוסיף משהו?' : locale === 'he' ? 'בן כמה הנהג?' : 'How old is the driver?' }],
  };
  const readTurn = vi.fn(async () => null);
  const create = vi.fn(async () => 'unexpected');
  const store: RebuildStore = { isSimulation: true, loadState: async () => state,
    saveState: async (_phone, next) => { state = structuredClone(next); },
    activeBooking: async () => null, createRentalRequest: create, readTurn };
  return { send: (input: string) => getRebuiltBotReply('synthetic-intake', input, store), store, readTurn, create };
}

it.each(['מעל 30', 'אני מעל 40', '\u200fמעל 24', '35+', 'over 25', 'I am over 30', '40 and over'])('accepts a clear older group without inventing an age or name: %s', async input => {
  const turn = await chat(/[a-z]/i.test(input) ? 'en' : 'he').send(input);
  expect(turn.state.booking.driverAgeRange).toBe('24-plus');
  expect(turn.state.booking.driverAge).toBeUndefined();
  expect(turn.state.booking.customerName).toBeUndefined();
  expect(turn.state.step).toBe('rental_name');
  expect(turn.reply.match(/\?/g)).toHaveLength(1);
});
it.each(['\u200f32', '32.', 'גיל הנהג 32', '32 years old', 'I’m 32', 'בן 32'])('keeps the exact age from a direct answer: %s', async input => {
  const turn = await chat(/[a-z]/i.test(input) ? 'en' : 'he').send(input);
  expect(turn.state.booking.driverAge).toBe(32);
  expect(turn.state.step).toBe('rental_name');
});
it.each(['מעל 21', '22+', 'over 18', '30 ימים', '28/12', 'הנהג הנוסף בן 35', 'my daughter is 27'])('does not guess the group: %s', async input => {
  const turn = await chat().send(input);
  expect(turn.state.booking.driverAgeRange).toBeUndefined();
  expect(turn.state.booking.customerName).toBeUndefined();
});
it('moves on after a name with WhatsApp direction marks and accepts a short decline', async () => {
  const c = chat();
  await c.send('31');
  const name = await c.send('\u200fטל בדיקה\u200e');
  expect(name.state.booking.customerName).toBe('טל בדיקה');
  expect(name.state.step).toBe('rental_extras');
  expect(name.reply).not.toMatch(/איזה שם|בן כמה/);
  const end = await c.send('לא צריך תודה');
  expect(end.escalate).toBe(true);
  expect(c.create).not.toHaveBeenCalled();
});
it.each(['די עם השאלות תעביר אותי לנציג עכשיו', 'אפשר בן אדם אמיתי בבקשה?', 'נציג אנושי דחוף', 'תן לי לדבר עם מישהו', 'Can I speak with a live agent please?', 'just a human please', 'stop asking questions, connect me to an agent'])('passes a direct request without another question: %s', async input => {
  for (const extras of [false, true]) {
    const c = chat(/[a-z]/i.test(input) ? 'en' : 'he', extras);
    const turn = await c.send(input);
    expect(turn.escalate).toBe(true);
    expect(turn.state.handoffKind).toBe('human');
    expect(turn.reply).not.toContain('?');
    expect(c.readTurn).not.toHaveBeenCalled();
    expect(c.create).not.toHaveBeenCalled();
  }
});
it.each(['אל תעביר אותי לנציג', 'לא רוצה נציג', 'לפני שתעביר לנציג יש לי שאלה', 'don’t connect me to an agent', 'No agent please'])('respects a deferral: %s', async input => {
  expect((await chat().send(input)).escalate).not.toBe(true);
});
it('does not let rewording replace the next question or ask two at once', async () => {
  const c = chat();
  c.store.rewordTurn = async () => ({ source: 'gemini', route: 'book', direction: 'none', fields: {}, model: 'fixture',
    rephrased: true, reply: 'רשמתי 38. בן כמה הנהג? על איזה שם לרשום את הבקשה?' });
  const turn = await c.send('38');
  expect(turn.reply).not.toContain('בן כמה');
  expect(turn.reply).toContain('שם');
});
it('offers a human instead of asking the same field a third time and waits for consent', async () => {
  const c = chat();
  await c.send('לא בטוח');
  const offer = await c.send('כבר כתבתי לך');
  expect(offer.reply).toContain('נציג');
  expect(offer.reply).not.toMatch(/בן כמה|קבוצת הגיל/);
  expect(offer.escalate).not.toBe(true);
  expect((await c.send('כן')).escalate).toBe(true);
  expect(c.create).not.toHaveBeenCalled();
});
it('keeps one question when rewording tries to switch back to age', async () => {
  const c = chat();
  c.store.rewordTurn = async () => ({ source: 'gemini', route: 'book', direction: 'none', fields: {}, model: 'fixture',
    rephrased: true, reply: 'רשמתי שהנהג בן 38. מה גיל הנהג שיירשם בבקשה?' });
  expect((await c.send('38')).reply).toContain('שם');
});
it('does not treat a decline of the human offer as declining extras', async () => {
  const c = chat('he', true);
  await c.send('כבר עניתי');
  const result = await c.send('לא');
  expect(result.escalate).not.toBe(true);
  expect(result.state.handedOff).not.toBe(true);
});
it('does not ask three times even without a complaint or treat thanks as consent', async () => {
  const c = chat();
  await c.send('לא יודע כרגע');
  const turn = await c.send('אבדוק אחר כך');
  expect(turn.reply).not.toMatch(/בן כמה|גיל הנהג/);
  expect((await c.send('תודה')).escalate).not.toBe(true);
});
it('keeps the correct main driver age when another driver is also mentioned', async () => {
  const turn = await chat().send('אני בן 36 אבל הנהגת הראשית בת 22');
  expect(turn.state.booking).toMatchObject({ driverAge: 22, driverAgeRange: '21-23' });
});
it('answers the minimum age rule and does not treat a young driver as 24+', async () => {
  const c = chat();
  const under = await c.send('20.');
  expect(under.reply).toContain('21');
  expect(under.state.booking.driverAgeRange).toBeUndefined();
  const young = await c.send('בת 22');
  expect(young.state.booking.driverAgeRange).toBe('21-23');
  expect((await c.send('אור בדיקה')).state.step).toBe('rental_new_driver');
});
it('handles a real incident before a request for a person', async () => {
  const turn = await chat().send('עברתי תאונה עכשיו תעבירו אותי לנציג');
  expect(turn.state.handoffKind).toBe('safety');
});
it.each([
  ['עשרים ושלוש', 23], ['בן שלושים ושתיים', 32], ['בת עשרים וארבע', 24],
  ['forty-one', 41], ['twenty three', 23], ['אני בן שלושים', 30],
] as const)('recognizes the age when written in words: %s', async (input, age) => {
  const turn = await chat(/[a-z]/i.test(input) ? 'en' : 'he').send(input);
  expect(turn.state.booking.driverAge).toBe(age);
  expect(turn.state.booking.customerName).toBeUndefined();
  expect(turn.state.step).toBe('rental_name');
});
it.each(['שנינו מעל 30', 'מעל גיל 24', 'מעל שלושים', 'we are both over 40'])('records only a group for %s', async input => {
  const turn = await chat(/[a-z]/i.test(input) ? 'en' : 'he').send(input);
  expect(turn.state.booking.driverAgeRange).toBe('24-plus');
  expect(turn.state.booking.driverAge).toBeUndefined();
  expect(turn.state.booking.customerName).toBeUndefined();
});
