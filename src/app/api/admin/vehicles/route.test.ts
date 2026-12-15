import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), insert: vi.fn(), revalidate: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'test-session' }) }) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));
vi.mock('@/lib/admin-auth', () => ({ verifyAdminToken: mocks.auth }));
vi.mock('@/lib/driver-route-auth', () => ({ requireManagerOrAdmin: async () => ({ ok: true }) }));
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => ({
  from: () => ({ insert: mocks.insert }),
}) }));
import { POST } from './route';

const fixture = {
  make: 'Test', model: 'SUV', year: 2026, category: 'LUXURY', fuel_type: 'GASOLINE',
  transmission: 'AUTOMATIC', price_per_day: 1200, display_price_per_day: 1200,
  minimum_daily_price: 1200, seats: 5, doors: 5, deposit_amount: 3000,
  image_urls: Array.from({ length: 6 }, (_, i) => 'https://example.invalid/photo-' + i + '.webp'),
  is_available: true, total_units: 1, unauthorized_column: 'ignored',
};
const request = (body: unknown) => new Request('https://example.invalid/api/admin/vehicles', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue(true);
  mocks.insert.mockImplementation((payload: Record<string, unknown>) => ({
    select: () => ({ single: async () => typeof payload.price_per_month !== 'number'
      ? { data: null, error: { message: 'price_per_month is NOT NULL' } }
      : { data: { id: 'synthetic', ...payload }, error: null } }),
  }));
});
describe('admin vehicle creation', () => {
  it.each([0, 36000])('persists the explicitly supplied monthly value %s, price floor and all gallery images', async (monthly) => {
    const res = await POST(request({ ...fixture, price_per_month: monthly }));
    expect(res.status).toBe(200);
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({
      price_per_month: monthly, minimum_daily_price: 1200, display_price_per_day: 1200,
      image_urls: fixture.image_urls,
    }));
    expect(mocks.insert.mock.calls[0][0]).not.toHaveProperty('unauthorized_column');
    expect(mocks.revalidate).toHaveBeenCalledWith('/', 'layout');
  });
  it('supplies a zero monthly value if an older client omits it', async () => {
    expect((await POST(request(fixture))).status).toBe(200);
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ price_per_month: 0 }));
  });
  it.each([-1, '1000'])('rejects invalid monthly values %s without writing', async (monthly) => {
    expect((await POST(request({ ...fixture, price_per_month: monthly }))).status).toBe(400);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it('does not permit unauthenticated inserts', async () => {
    mocks.auth.mockResolvedValue(false);
    expect((await POST(request(fixture))).status).toBe(401);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});
