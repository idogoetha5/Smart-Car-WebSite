import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rpc: vi.fn(), oldest: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => ({
    rpc: db.rpc,
    from: () => {
      const query = { select: () => query, eq: () => query, in: () => query, order: () => query, limit: () => query, maybeSingle: db.oldest };
      return query;
    },
  }),
}));
import { PhoneTurnPendingError, withSerializedPhoneTurn } from '@/lib/whatsapp-phone-turn';

const phone = '972501234567';
const busy = { data: [{ action: 'busy' }], error: null };
const now = new Date('2026-12-15T10:00:00Z');
const queued = (age: number) => ({ data: { created_at: new Date(now.getTime() - age).toISOString() }, error: null });

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  db.rpc.mockResolvedValue(busy);
  db.oldest.mockResolvedValue(queued(500));
});
afterEach(() => vi.useRealTimers());

describe('YCloud fresh durable FIFO contention', () => {
  it('retries acquisition without running the callback twice', async () => {
    db.rpc.mockResolvedValueOnce(busy).mockResolvedValueOnce({ data: [{ action: 'prepare', turn_token: 'owner' }], error: null }).mockResolvedValueOnce({ data: true, error: null });
    const run = vi.fn(async () => 'processed');
    const pending = withSerializedPhoneTurn(phone, 'id', false, run, { retryFreshBusy: true });
    await vi.advanceTimersByTimeAsync(350);
    expect(await pending).toBe('processed');
    expect(run).toHaveBeenCalledOnce();
    expect(db.rpc.mock.calls.map(([name]) => name)).toEqual(['claim_whatsapp_phone_turn', 'claim_whatsapp_phone_turn', 'release_whatsapp_phone_turn']);
  });

  it('defers only after two verified fresh busy claims, without running the callback', async () => {
    const run = vi.fn();
    const pending = withSerializedPhoneTurn(phone, 'id', false, run, { retryFreshBusy: true });
    const assertion = expect(pending).rejects.toBeInstanceOf(PhoneTurnPendingError);
    await vi.advanceTimersByTimeAsync(350);
    await assertion;
    expect(run).not.toHaveBeenCalled();
    expect(db.rpc).toHaveBeenCalledTimes(2);
  });

  it.each([queued(31_000), queued(-1000), { data: null, error: null }, { data: null, error: true }])('never silences stale or unverified contention', async row => {
    db.oldest.mockResolvedValue(row);
    const run = vi.fn();
    const failure = await withSerializedPhoneTurn(phone, 'id', false, run, { retryFreshBusy: true }).catch(error => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(PhoneTurnPendingError);
    expect(db.rpc).toHaveBeenCalledOnce();
    expect(run).not.toHaveBeenCalled();
  });

  it('alerts when the second claim is unavailable rather than a verified wait', async () => {
    db.rpc.mockResolvedValueOnce(busy).mockResolvedValueOnce({ data: null, error: true });
    const pending = withSerializedPhoneTurn(phone, 'id', false, vi.fn(), { retryFreshBusy: true });
    const assertion = expect(pending).rejects.toThrow('claim unavailable');
    await vi.advanceTimersByTimeAsync(350);
    await assertion;
  });

  it('does not defer alerts for safety incidents', async () => {
    const failure = await withSerializedPhoneTurn(phone, 'id', true, vi.fn(), { retryFreshBusy: true }).catch(error => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(PhoneTurnPendingError);
    expect(db.oldest).not.toHaveBeenCalled();
  });
});
