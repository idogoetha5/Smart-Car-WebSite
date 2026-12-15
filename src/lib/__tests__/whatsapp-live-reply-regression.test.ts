import { describe, it, expect, vi, onTestFinished } from 'vitest';
import { getRebuiltBotReply, type RebuildState, type RebuildStore } from '@/lib/whatsapp-rebuild';
import { namedCatalogueVehicle } from '@/lib/vehicle-search-metadata';
import type { BotReading } from '@/lib/whatsapp-rebuild-gemini';

const base: BotReading = { route: 'explore', direction: 'none', fields: {}, reply: '', source: 'gemini', model: 'fixture' };
function memory(initial: RebuildState, rewrite?: RebuildStore['rewordTurn']) {
  let state = structuredClone(initial);
  const store: RebuildStore = { isSimulation: true, loadState: async () => state, saveState: async (_phone, next) => { state = structuredClone(next); }, activeBooking: async () => null, createRentalRequest: vi.fn(async () => 'SIM'), readTurn: async () => null, rewordTurn: rewrite };
  return (message: string) => getRebuiltBotReply('fictional', message, store);
}
const start: RebuildState = { version: 2, phase: 'explore', step: 'menu', locale: 'he', booking: {}, history: [] };

describe('December 15 live conversation regressions (synthetic replay)', () => {
  it('rejects rephrased compacted date ranges instead of sending a digit blob', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15T09:00:00Z')); onTestFinished(() => { vi.useRealTimers(); });
    const reword = vi.fn(async (_input: string, context: Parameters<NonNullable<RebuildStore['rewordTurn']>>[1]) => ({ ...base, rephrased: true, reply: context.applicationReply!.replace(/17\.12[–-]19\.12/u, '17121912') }));
    const send = memory({ ...start, booking: { pickupDate: '2026-12-17', returnDate: '2026-12-19', driverAge: 44, driverAgeRange: '24-plus' }, history: [{ from: 'bot', text: 'האם תרצו להוסיף נהג נוסף או כיסא ילדים להשכרה?' }] }, reword);
    const turn = await send('נהג נוסף בן 41');
    expect(reword).toHaveBeenCalled();
    expect(reword.mock.calls[0][1].applicationReply).toMatch(/17\.12[–-]19\.12/u);
    expect(turn.reply).not.toContain('17121912');
  });
  it('preserves a model requested by name in a quote enquiry instead of asking for the car type again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15T09:00:00Z')); onTestFinished(() => { vi.useRealTimers(); });
    const send = memory(start);
    const turn = await send('אהלן, מעוניין בהצעת מחיר לקיה סלטוס שכירות מיום חמישי הקרוב עד שבת עם שליחות בתל אביב איסוף והחזרה. תודה');
    expect(turn.state.booking.vehicleNeed).toMatch(/קיה סלטוס/);
    expect(turn.state.booking.pickupLocation).toBe('מסירה עד הבית (תל אביב)');
    expect(turn.state.booking.returnLocation).toBe('איסוף מהבית (תל אביב)');
    expect(turn.reply).not.toMatch(/איזה (?:סוג )?רכב (?:תרצו|מתאים לכם)/u);
  });
  it('recognizes a named model without inventing a choice between two different models', () => {
    expect(namedCatalogueVehicle('הצעת מחיר לטויוטה יאריס קרוס')?.name).toBe('טויוטה יאריס קרוס');
    expect(namedCatalogueVehicle('טויוטה יאריס וטויוטה יאריס קרוס')).toBeUndefined();
    expect(namedCatalogueVehicle('Kia Seltos')?.name).toBe('Kia Seltos');
  });
  it('handles colloquial affirmative כע as the same return place, never a literal city', async () => {
    const send = memory({ ...start, phase: 'booking', step: 'rental_locations', booking: { pickupDate: '2027-01-27', returnDate: '2027-01-30', pickupLocation: 'אזור בני ברק' }, history: [{ from: 'bot', text: 'להחזיר גם באזור בני ברק?' }] });
    const turn = await send('כע');
    expect(turn.state.booking.returnLocation).toBe('אזור בני ברק');
  });
});
