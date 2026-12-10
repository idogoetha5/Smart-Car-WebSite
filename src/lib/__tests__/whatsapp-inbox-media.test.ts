import { describe, expect, it, vi } from 'vitest';
import { encodeInboxMedia, decodeInboxMedia, inboxMediaView } from '@/lib/whatsapp-inbox-media';
import { inboxDay, inboxTime } from '@/lib/whatsapp-inbox-format';
describe('private WhatsApp attachments', () => {
  it('binds the attachment to the signed message and never returns its provider link to the UI', () => {
    vi.stubEnv('WHATSAPP_YCLOUD_WEBHOOK_SECRET', 'synthetic-test-secret');
    try {
      const link = 'https://api.ycloud.com/v2/whatsapp/media/download/123456?sig=fictional';
      const body = encodeInboxMedia('123456789', 'wamid.fixture', 'image', { link, caption: 'test photo' })!;
      expect(decodeInboxMedia('123456789', 'wamid.fixture', body)?.link).toBe(link);
      expect(decodeInboxMedia('123456780', 'wamid.fixture', body)).toBeNull();
      expect(decodeInboxMedia('123456789', 'wamid.other', body)).toBeNull();
      expect(decodeInboxMedia('123456789', 'wamid.fixture', body.replace('test photo', 'different'))).toBeNull();
      expect(JSON.stringify(inboxMediaView('123456789', 'wamid.fixture', body))).not.toContain(link);
      expect(encodeInboxMedia('123456789', 'wamid.fixture', 'image', { link: 'https://example.test/evil' })).toBeUndefined();
    } finally { vi.unstubAllEnvs(); }
  });
  it('groups by Israeli calendar day and displays Israeli time even on a UTC machine', () => {
    expect(inboxDay('2026-12-09T23:30:00Z')).toBe('2026-12-10');
    expect(inboxTime('2026-12-09T23:30:00Z')).toBe('01:30');
    expect(inboxTime('2026-07-01T12:00:00Z')).toBe('15:00');
  });
});
