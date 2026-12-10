import { describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ download: vi.fn(), getBucket: vi.fn(), createBucket: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => ({ storage: { getBucket: mock.getBucket, createBucket: mock.createBucket, from: () => ({ download: mock.download }) } }) }));
import { fetchInboxMedia } from '@/lib/whatsapp-inbox-media';
import { privateInboxBucket } from '@/lib/whatsapp-inbox-storage';
describe('private media playback', () => {
  it('never uses a pre-existing public bucket', async () => {
    mock.getBucket.mockResolvedValue({ data: { public: true }, error: null });
    await expect(privateInboxBucket()).rejects.toThrow('Private media unavailable');
    expect(mock.createBucket).not.toHaveBeenCalled();
  });
  it('returns an authenticated range response for seeking in a stored voice file', async () => {
    mock.getBucket.mockResolvedValue({ data: { public: false }, error: null });
    mock.download.mockResolvedValue({ data: new Blob(['0123456789'], { type: 'audio/mp4' }), error: null });
    const media = { kind: 'audio' as const, storagePath: 'out/972501234567/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', caption: '', filename: 'voice.m4a' };
    const result = await fetchInboxMedia(media, undefined, undefined, 'bytes=2-5');
    expect(result.status).toBe(206);
    expect(result.headers.get('content-range')).toBe('bytes 2-5/10');
    expect(result.headers.get('cache-control')).toContain('no-store');
    expect(await result.text()).toBe('2345');
    expect((await fetchInboxMedia(media, undefined, undefined, 'bytes=99-100')).status).toBe(416);
  });
});
