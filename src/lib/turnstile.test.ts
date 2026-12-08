import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyTurnstile } from './turnstile';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Turnstile server validation', () => {
  it('accepts a successful verification on the company domain', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({ success: true, hostname: 'www.smartcar.co.il' }) }));
    expect(await verifyTurnstile('fictional-test-value')).toBe(true);
  });
  it('rejects a failed provider response and logs only an approved diagnostic', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({ success: false, 'error-codes': ['timeout-or-duplicate', 'untrusted-provider-text'] }) }));
    expect(await verifyTurnstile('fictional-test-value')).toBe(false);
    expect(warn).toHaveBeenCalledWith('[turnstile] verification rejected', ['timeout-or-duplicate']);
  });
  it('fails closed if the verification service is unavailable', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network unavailable')));
    expect(await verifyTurnstile('fictional-test-value')).toBe(false);
  });
});
