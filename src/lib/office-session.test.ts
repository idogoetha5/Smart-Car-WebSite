import { mockOfficeStore } from '@/lib/office-test-store';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
beforeEach(() => {
  mockOfficeStore();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

import {
  OFFICE_SESSION_SECONDS,
  signAdminToken,
  signInboxToken,
  verifyAdminToken,
  verifyInboxToken,
} from './admin-auth';

describe('office session lifetime', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('keeps each role separate and expires both 30 days after sign-in', async () => {
    vi.stubEnv('ADMIN_COOKIE_SECRET', crypto.randomUUID());
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-20T12:00:00Z'));
    const admin = await signAdminToken({ agent: 'iPhone Safari', marker: crypto.randomUUID() });
    const inbox = await signInboxToken({ agent: 'iPhone Safari', marker: crypto.randomUUID() });
    const day = 86_400;
    expect(OFFICE_SESSION_SECONDS).toBe(30 * day);
    vi.advanceTimersByTime((30 * day - 1) * 1000);
    expect(await verifyAdminToken(admin)).toBe(true);
    expect(await verifyInboxToken(inbox)).toBe(true);
    expect(await verifyAdminToken(inbox)).toBe(false);
    expect(await verifyInboxToken(admin)).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(await verifyAdminToken(admin)).toBe(false);
    expect(await verifyInboxToken(inbox)).toBe(false);
  });
});

import { officeSession } from './admin-auth';
import { closeSessions, dismiss, monitor, overview, pulse } from './office-security';

it('distinguishes simultaneous sign-ins, deduplicates notices and revokes only one device', async () => {
  vi.stubEnv('ADMIN_COOKIE_SECRET', crypto.randomUUID());
  const browser = { agent: 'Macintosh Safari', marker: crypto.randomUUID() };
  const one = await signAdminToken(browser);
  const other = await signAdminToken(browser);
  const inbox = await signInboxToken({ ...browser, marker: crypto.randomUUID() });
  const current = (await officeSession(one, 'admin'))!;
  const target = (await officeSession(other, 'admin'))!;
  const list = await overview(current);
  expect(list.devices).toHaveLength(3);
  expect(list.alerts).toHaveLength(2);
  expect(JSON.stringify(list)).not.toContain(one);
  expect(await pulse(current)).toEqual(2);
  await dismiss(list.alerts.map((a) => a.id));
  expect(await pulse(current)).toEqual(0);
  await closeSessions([target]);
  expect(await verifyAdminToken(other)).toBe(false);
  expect(await verifyAdminToken(one)).toBe(true);
  expect(await verifyInboxToken(inbox)).toBe(true);
  expect((await overview(current)).devices).toHaveLength(2);
});
it('alerts once for a burst and never includes raw device data', async () => {
  vi.stubEnv('ADMIN_COOKIE_SECRET', crypto.randomUUID());
  const token = await signAdminToken({
    agent: 'iPhone Safari private-details',
    marker: crypto.randomUUID(),
  });
  const current = (await officeSession(token, 'admin'))!;
  for (let i = 0; i < 13; i++) await monitor(current, 'document');
  const list = await overview(current);
  expect(list.alerts).toHaveLength(2);
  expect(JSON.stringify(list)).not.toContain('private-details');
});
