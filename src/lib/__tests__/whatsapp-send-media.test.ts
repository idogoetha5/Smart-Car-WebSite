import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendWhatsAppAttachment } from '@/lib/whatsapp-send-media';
import { validateInboxUpload } from '@/lib/whatsapp-upload-types';
import { makeUploadTicket, readUploadTicket } from '@/lib/whatsapp-inbox-storage';
import { encodeInboxStoredMedia, decodeInboxMedia, inboxMediaView } from '@/lib/whatsapp-inbox-media';
beforeEach(() => {
  vi.stubEnv('WHATSAPP_TRANSPORT', 'ycloud');
  vi.stubEnv('WHATSAPP_YCLOUD_API_KEY', 'fixture-key');
  vi.stubEnv('WHATSAPP_BUSINESS_PHONE', '972501234567');
  vi.stubEnv('WHATSAPP_YCLOUD_WEBHOOK_SECRET', 'fixture-secret');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe('authorized media transmission', () => {
  it.each([['image/jpeg', 'image', 'photo.jpg'], ['audio/mp4', 'audio', 'recording.m4a'], ['video/mp4', 'video', 'clip.mp4'], ['application/pdf', 'document', 'quote.pdf']])('uploads %s and uses its provider media ID', async (mime, kind, filename) => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ id: '123456' })).mockResolvedValueOnce(Response.json({ id: 'fixture-send-id' }));
    vi.stubGlobal('fetch', fetch);
    const result = await sendWhatsAppAttachment('972501234568', new Blob(['fixture'], { type: mime }), filename, '');
    expect(result).toMatchObject({ ok: true, waMessageId: 'fixture-send-id' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][0]).toContain('/media/%2B972501234567/upload');
    expect(fetch.mock.calls[0][1].body.get('file').type).toBe(mime);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({ type: kind, [kind]: { id: '123456' } });
  });
  it('never calls send after upload fails', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response('', { status: 400 }));
    vi.stubGlobal('fetch', fetch);
    expect((await sendWhatsAppAttachment('972501234568', new Blob(['fixture'], { type: 'image/png' }), 'photo.png', '')).outcome).toBe('not_sent');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('returns uncertain rather than retrying an ambiguous send', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ id: '123456' })).mockRejectedValueOnce(new Error('timeout'));
    vi.stubGlobal('fetch', fetch);
    expect((await sendWhatsAppAttachment('972501234568', new Blob(['fixture'], { type: 'audio/mp4' }), 'voice.m4a', '')).outcome).toBe('uncertain');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('rejects unsupported formats and size limits without provider calls', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    expect(validateInboxUpload('image/jpeg', 6 * 1024 * 1024, 'large.jpg')).toBeNull();
    expect(validateInboxUpload('text/html', 100, 'unsafe.html')).toBeNull();
    expect(validateInboxUpload('audio/ogg;codecs=opus', 100, 'voice.ogg')?.kind).toBe('audio');
    expect((await sendWhatsAppAttachment('972501234568', new Blob(['fixture'], { type: 'text/html' }), 'page.html', '')).ok).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('binds the upload ticket and the archived message to the intended conversation', () => {
    const spec = validateInboxUpload('image/png', 100, 'photo.png')!;
    const { path, ticket } = makeUploadTicket('972501234568', spec);
    expect(readUploadTicket('972501234568', ticket)?.path).toBe(path);
    expect(readUploadTicket('972501234569', ticket)).toBeNull();
    expect(readUploadTicket('972501234568', ticket + 'x')).toBeNull();
    const body = encodeInboxStoredMedia('972501234568', 'fixture-send-id', 'image', path, 'caption', 'photo.png')!;
    expect(decodeInboxMedia('972501234568', 'fixture-send-id', body)?.storagePath).toBe(path);
    expect(decodeInboxMedia('972501234569', 'fixture-send-id', body)).toBeNull();
    expect(JSON.stringify(inboxMediaView('972501234568', 'fixture-send-id', body))).not.toContain(path);
  });
});
