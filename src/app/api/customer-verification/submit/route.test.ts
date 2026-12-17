import { beforeEach, describe, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({ filesError: false, files: ['front.jpg', 'back.jpg'], stored: vi.fn(), encrypt: vi.fn(() => 'fixture-encrypted') }));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: async () => ({ success: true }) }));
vi.mock('@/lib/customer-verification/crypto', () => ({ encryptionConfigured: () => true, encryptCard: fixture.encrypt }));
vi.mock('@/lib/customer-verification/provider', () => ({ cvvCollectionEnabled: () => false, checkCardWithProvider: vi.fn() }));
vi.mock('@/lib/customer-verification/server', () => ({ clientIp: () => 'fixture-ip', CV_BUCKET: 'fixture-bucket', NO_STORE: { 'Cache-Control': 'no-store' }, openVerificationByToken: async () => ({ id: 'fixture-id', locale: 'en', customer_name: 'Fixture' }) }));
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => ({ storage: { from: () => ({ list: async () => fixture.filesError ? { data: null, error: { message: 'fixture-unavailable' } } : { data: fixture.files.map(name => ({ name })), error: null } }) }, from: () => ({ update: fixture.stored }) }) }));
import { POST } from './route';

// Synthetic, non-routable values; all persistence, provider, encryption and network calls are mocked.
const data = { t: 'fixture-only', lang: 'en', email: 'fixture@example.invalid', address: 'Test Address', licenseFront: 'fixture-id/front.jpg', licenseBack: 'fixture-id/back.jpg', cardNumber: '00000000', expMonth: '12', expYear: String((new Date().getFullYear() + 2) % 100), holderIdType: 'passport', holderId: 'TEST1234', consent: true };
const send = (overrides = {}) => POST(new Request('https://example.invalid/api/customer-verification/submit', { method: 'POST', body: JSON.stringify({ ...data, ...overrides }) }));
beforeEach(() => { fixture.filesError = false; fixture.files = ['front.jpg', 'back.jpg']; fixture.encrypt.mockClear(); fixture.stored.mockClear(); });
describe('licence and card verification storage recovery', () => {
  it('reports a storage outage as retryable instead of asking customer to retake photos', async () => {
    fixture.filesError = true;
    const response = await send(); expect(response.status).toBe(503); expect(await response.json()).toEqual({ error: 'server' });
    expect(fixture.stored).not.toHaveBeenCalled(); expect(fixture.encrypt).not.toHaveBeenCalled();
  });
  it('still refuses to submit when an image truly is missing', async () => {
    fixture.files = ['front.jpg'];
    const response = await send(); expect(response.status).toBe(400); expect(await response.json()).toEqual({ error: 'invalid', fields: ['license'] });
    expect(fixture.stored).not.toHaveBeenCalled(); expect(fixture.encrypt).not.toHaveBeenCalled();
  });
  it('still refuses malformed card details and missing consent before storing anything', async () => {
    const response = await send({ cardNumber: '123', consent: false }); expect(response.status).toBe(400); expect((await response.json()).fields).toEqual(expect.arrayContaining(['cardNumber', 'consent']));
    expect(fixture.stored).not.toHaveBeenCalled(); expect(fixture.encrypt).not.toHaveBeenCalled();
  });
});
