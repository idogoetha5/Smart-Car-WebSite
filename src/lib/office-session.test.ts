import { afterEach, describe, expect, it, vi } from 'vitest';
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
    const admin = await signAdminToken();
    const inbox = await signInboxToken();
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
