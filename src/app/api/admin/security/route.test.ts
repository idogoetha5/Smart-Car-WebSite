import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mockOfficeStore } from '@/lib/office-test-store';
import { signAdminToken, signInboxToken, verifyAdminToken, verifyInboxToken } from '@/lib/admin-auth';
import { audit } from '@/lib/office-audit';
import { GET, POST } from './route';
import { GET as status } from './status/route';
import { DELETE as logout } from '../login/route';

const jar = vi.hoisted(() => new Map<string, { value: string }>());
vi.mock('next/headers', () => ({ cookies: async () => jar }));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: async () => ({ success: true }) }));
const browser = () => ({ marker: crypto.randomUUID(), agent: 'iPhone Safari' });
const site = 'https://example.invalid';
const change = (data: object, origin = site) =>
  POST(
    new Request(site + '/api/admin/security', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    }),
  );
beforeEach(() => {
  mockOfficeStore();
  vi.stubEnv('ADMIN_COOKIE_SECRET', crypto.randomUUID());
});
afterEach(() => {
  jar.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('exposes no admin data or controls to an inbox session', async () => {
  expect((await status()).status).toBe(401);
  jar.set('inbox_auth', { value: await signInboxToken(browser()) });
  expect(await (await status()).json()).toEqual({ role: 'inbox', alerts: 0 });
  expect((await GET()).status).toBe(401);
  expect((await change({ action: 'read', ids: [crypto.randomUUID()] })).status).toBe(401);
});
it('authorizes only a different session for remote sign out and respects concurrent alerts', async () => {
  const first = await signAdminToken(browser());
  jar.set('admin_auth', { value: first });
  const response = await GET();
  expect(response.headers.get('cache-control')).toContain('no-store');
  const seen = await response.json();
  const second = await signAdminToken(browser());
  const { devices } = await (await GET()).json();
  expect(devices[0].current).toBe(true);
  expect((await change({ action: 'revoke', id: devices[0].id })).status).toBe(409);
  const body = { action: 'revoke', id: devices[1].id };
  expect((await change(body, 'https://other.invalid')).status).toBe(403);
  expect(await verifyAdminToken(second)).toBe(true);
  expect((await change(body)).status).toBe(200);
  expect(await verifyAdminToken(second)).toBe(false);
  expect(await verifyAdminToken(first)).toBe(true);
  expect((await change({ action: 'read', ids: [seen.alerts[0].id] })).status).toBe(200);
  expect((await (await status()).json()).alerts).toBe(1);
  await audit('שינוי הזמנה', 'private-booking-id');
  const result = await (await GET()).json();
  expect(result.devices).toHaveLength(1);
  expect(JSON.stringify(result)).not.toContain('private-booking-id');
  expect(result.history).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ action: 'שינוי הזמנה', reference: expect.stringMatching(/^\d{6}$/) }),
    ]),
  );
});
it('revokes both credentials on local sign out', async () => {
  const admin = await signAdminToken(browser()),
    inbox = await signInboxToken(browser());
  jar.set('admin_auth', { value: admin });
  jar.set('inbox_auth', { value: inbox });
  expect((await logout()).status).toBe(200);
  expect(jar.size).toBe(0);
  expect(await verifyAdminToken(admin)).toBe(false);
  expect(await verifyInboxToken(inbox)).toBe(false);
});
