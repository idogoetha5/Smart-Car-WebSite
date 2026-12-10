import { describe, expect, it } from 'vitest';
import { getRebuiltBotReply, type RebuildState, type RebuildStore } from '@/lib/whatsapp-rebuild';
function fixture(locale: 'he' | 'en', phase: RebuildState['phase'] = 'booking', step: RebuildState['step'] = 'rental_vehicle', prompt = '') {
  let state: RebuildState = { version: 2, phase, step, locale, booking: { pickupDate: '2027-01-10', returnDate: '2027-01-14', pickupLocation: 'Tel Aviv', returnLocation: 'Tel Aviv' }, history: prompt ? [{ from: 'bot', text: prompt }] : [] };
  const store: RebuildStore = { isSimulation: true, loadState: async () => state, saveState: async (_, next) => { state = structuredClone(next); }, activeBooking: async () => null, createRentalRequest: async () => { throw new Error('must not create an order'); }, readTurn: async () => null };
  return (input: string) => getRebuiltBotReply('fictional', input, store);
}
describe('priority handoff and conversation memory', () => {
  it.each(['תעביר לנציג', 'לדבר עם נציג', 'נציג בבקשה', 'שיחזרו אלי בבקשה רק בוואטספ והיום', 'סיימתי', 'זה הכל'])('passes incomplete intake to a human: %s', async input => {
    const turn = await fixture('he')(input);
    expect(turn.escalate).toBe(true);
    expect(turn.state.handedOff).toBe(true);
    expect(turn.state.booking.pickupDate).toBe('2027-01-10');
    expect(turn.reply).not.toContain('?');
  });
  it.each(['Transfer me to an agent', 'Please pass this on', 'I was told it is confirmed', "that's all"])('does not restart intake: %s', async input => {
    const turn = await fixture('en')(input);
    expect(turn.escalate).toBe(true);
    expect(turn.reply).not.toContain('?');
  });
  it.each(['חשמלי', 'רכב מסחרי', 'ג׳אקו 7 בלבד'])('remembers the actual vehicle preference: %s', async input => {
    const turn = await fixture('he')(input);
    expect(turn.state.booking.vehicleNeed).toMatch(/חשמלי|מסחרי|Jaecoo 7/);
    expect(turn.state.step).not.toBe('rental_vehicle');
  });
  it('accepts an explicit same-day rental instead of changing the date or place', async () => {
    const turn = await fixture('he', 'booking', 'rental_dates', 'באיזה תאריך תחזירו את הרכב?')('אני רוצה אותו ליום אחד לקחת בבוקר ולהחזיר בסביבות חמש בערב');
    expect(turn.state.booking.returnDate).toBe('2027-01-10');
    expect(turn.state.booking.returnLocation).toBe('Tel Aviv');
    expect(turn.reply).not.toMatch(/באיזה תאריך תחזירו/);
  });
  it('accepts the same date when explicitly answering the return-date question', async () => {
    const turn = await fixture('he', 'booking', 'rental_dates', 'באיזה תאריך תחזירו את הרכב?')('10.01.2027');
    expect(turn.state.booking.returnDate).toBe('2027-01-10');
  });
  it('keeps the established conversation language for an English model and a short acknowledgement', async () => {
    const turn = await fixture('he', 'booking', 'rental_vehicle', 'איזה רכב תרצו?')('Jaecoo 7');
    expect(turn.state.locale).toBe('he');
    expect(turn.reply).toMatch(/[א-ת]/u);
    const short = await fixture('he', 'booking', 'rental_vehicle', 'איזה רכב תרצו?')('OK');
    expect(short.state.locale).toBe('he');
  });
  it('does not assume Hebrew when an English customer says they do not speak Hebrew', async () => {
    const turn = await fixture('en', 'explore', 'menu', 'How can I help?')("I don't speak Hebrew");
    expect(turn.state.locale).toBe('en');
    expect(turn.reply).not.toMatch(/[א-ת]/u);
  });
  it('accepts a numeric age when the last question was about age even outside intake', async () => {
    const turn = await fixture('en', 'explore', 'menu', "What is the driver's age?")('76');
    expect(turn.state.booking.driverAgeRange).toBe('24-plus');
  });
});
