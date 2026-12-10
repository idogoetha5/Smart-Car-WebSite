import { describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
const mock = vi.hoisted(() => ({ authenticated: false }));
vi.mock('@/lib/admin-auth', () => ({ verifyAdminToken: async () => mock.authenticated, verifyInboxToken: async () => false, verifyDriverToken: async () => false }));
vi.mock('next-intl/middleware', () => ({ default: () => () => NextResponse.next() }));
import { proxy } from '../../proxy';
describe('inbox microphone policy', () => {
  it('does not grant microphone access to a logged-out visitor', async () => {
    mock.authenticated = false;
    const result = await proxy(new NextRequest('https://example.test/he/admin/inbox'));
    expect(result.status).toBe(307);
    expect(result.headers.get('Permissions-Policy')).toBeNull();
  });
  it.each(['/he/admin/inbox', '/en/admin/inbox/972501234567'])('allows browser consent only on the authenticated inbox: %s', async path => {
    mock.authenticated = true;
    const result = await proxy(new NextRequest('https://example.test' + path));
    expect(result.headers.get('Permissions-Policy')).toBe('camera=(), microphone=(self), geolocation=()');
  });
  it.each(['/he/admin/bookings', '/he/admin/inbox-login', '/he/rental'])('leaves other pages under the original global policy: %s', async path => {
    mock.authenticated = true;
    const result = await proxy(new NextRequest('https://example.test' + path));
    expect(result.headers.get('Permissions-Policy')).toBeNull();
  });
});
