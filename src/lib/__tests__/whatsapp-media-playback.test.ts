import { afterEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ download: vi.fn(), getBucket: vi.fn(), createBucket: vi.fn(), upload: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => ({ storage: { getBucket: mock.getBucket, createBucket: mock.createBucket, from: () => ({ download: mock.download, upload: mock.upload }) } }) }));
import { archiveReceivedMedia, encodeInboxMedia, fetchInboxMedia } from '@/lib/whatsapp-inbox-media';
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

describe('provider media recovery', () => {
  const phone = '972501234567';
  const id = 'wamid.synthetic';
  const link = 'https://api.ycloud.com/v2/whatsapp/media/download/123456?sig=fictional';
  const voice = { kind: 'audio' as const, link, mime: 'audio/ogg', caption: '', filename: '' };
  const photo = { kind: 'image' as const, link, caption: '', filename: '' };
  const ogg = new TextEncoder().encode('OggS0000OpusHead0123456789');
  const jpg = new Uint8Array([255,216,255,224,1,2,3,4]);
  function setup() {
    vi.stubEnv('WHATSAPP_YCLOUD_API_KEY', 'fictional-key');
    vi.stubEnv('WHATSAPP_YCLOUD_WEBHOOK_SECRET', 'fictional-secret');
    mock.getBucket.mockResolvedValue({ data: { public: false }, error: null });
    mock.download.mockResolvedValue({ data: null, error: { message: 'not archived' } });
    mock.upload.mockResolvedValue({ error: null });
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    return fetcher;
  }
  afterEach(() => {vi.unstubAllEnvs();vi.unstubAllGlobals();vi.clearAllMocks();});
  it('recovers Ogg voice bytes from provider, archives them, and satisfies Safari range requests', async () => {
    const fetcher = setup();
    fetcher.mockResolvedValueOnce(new Response(ogg, { headers: { 'Content-Type': 'application/octet-stream' } }));
    const result = await fetchInboxMedia(voice, phone, id, 'bytes=0-1');
    expect(result.status).toBe(206);
    expect(result.headers.get('content-type')).toBe('audio/ogg');
    expect(result.headers.get('content-range')).toBe('bytes 0-1/'+ogg.length);
    expect(result.headers.get('accept-ranges')).toBe('bytes');
    expect(result.headers.get('content-length')).toBe('2');
    expect(await result.text()).toBe('Og');
    expect(mock.upload).toHaveBeenCalledWith(expect.stringMatching(/^in\/[a-f0-9]{64}$/),expect.any(Blob),{contentType:'audio/ogg',upsert:false});
    expect(fetcher).toHaveBeenCalledWith(link,expect.objectContaining({headers:{'X-API-Key':'fictional-key'},redirect:'manual'}));
  });
  it('repairs older voice archives saved with generic MIME and permits downloading the original', async () => {
    const fetcher = setup();
    mock.download.mockResolvedValue({data:new Blob([ogg],{type:'application/octet-stream'}),error:null});
    const playback = await fetchInboxMedia(voice,phone,id,'bytes=0-1');
    expect(playback.headers.get('content-type')).toBe('audio/ogg');
    const download = await fetchInboxMedia(voice,phone,id,undefined,true);
    expect(download.headers.get('content-disposition')).toMatch(/attachment.*audio\.ogg/);
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(ogg);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('retries a temporarily unavailable photo and sniffs JPEG when the provider omits its MIME', async () => {
    const fetcher=setup();
    fetcher.mockResolvedValueOnce(new Response(null,{status:404})).mockResolvedValueOnce(new Response(jpg));
    const result=await fetchInboxMedia(photo,phone,id);
    expect(result.status).toBe(200);
    expect(result.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await result.arrayBuffer())).toEqual(jpg);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(mock.upload).toHaveBeenCalledOnce();
  });
  it('archives a signed inbound voice with MIME parameters', async () => {
    const fetcher=setup();
    fetcher.mockResolvedValueOnce(new Response(ogg,{headers:{'Content-Type':'audio/ogg; codecs=opus'}}));
    await archiveReceivedMedia(phone,id,encodeInboxMedia(phone,id,'audio',{link,mime_type:'audio/ogg; codecs=opus'})!);
    expect(mock.upload).toHaveBeenCalledWith(expect.any(String),expect.any(Blob),{contentType:'audio/ogg',upsert:false});
  });
  it('rejects an external redirect without passing the provider key onward', async () => {
    const fetcher=setup();
    fetcher.mockResolvedValueOnce(new Response(null,{status:302,headers:{location:'https://example.test/steal'}}));
    const result=await fetchInboxMedia(photo,phone,id);
    expect(result.status).toBe(502);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(mock.upload).not.toHaveBeenCalled();
  });
});
