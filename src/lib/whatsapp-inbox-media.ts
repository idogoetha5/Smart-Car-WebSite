import { createHmac, timingSafeEqual } from 'node:crypto';
import { archivePath, privateInboxBucket, validArchivePath } from '@/lib/whatsapp-inbox-storage';
import { INBOX_MEDIA_MAX_BYTES } from '@/lib/whatsapp-upload-types';

const PREFIX = '[smartcar-media-v1]';
const types = ['image', 'sticker', 'audio', 'video', 'document'] as const;
export type InboxMediaKind = typeof types[number];
type Attachment = { kind: InboxMediaKind; link?: string; storagePath?: string; caption: string; filename: string };
const labels: Record<InboxMediaKind, string> = { image: 'תמונה', sticker: 'מדבקה', audio: 'הודעה קולית / שמע', video: 'סרטון', document: 'מסמך' };

function validLink(link: unknown): link is string {
  if (typeof link !== 'string' || link.length > 4096) return false;
  try {
    const url = new URL(link);
    return url.origin === 'https://api.ycloud.com' && !url.username && !url.password && !url.hash
      && /^\/v2\/whatsapp\/media\/download\/\d{5,30}$/.test(url.pathname);
  } catch { return false; }
}
function signature(phone: string, messageId: string, data: string): string | undefined {
  const secret = process.env.WHATSAPP_YCLOUD_WEBHOOK_SECRET;
  if (!secret) return undefined;
  return createHmac('sha256', secret).update(JSON.stringify([phone, messageId, data])).digest('hex');
}
export function encodeInboxMedia(phone: string, messageId: string | undefined, kind: unknown, media: unknown): string | undefined {
  if (!messageId || !types.includes(kind as InboxMediaKind) || !media || typeof media !== 'object') return undefined;
  const m = media as { link?: unknown; caption?: unknown; filename?: unknown };
  if (!validLink(m.link)) return undefined;
  const data = JSON.stringify({ kind, link: m.link, caption: typeof m.caption === 'string' ? m.caption.slice(0, 4096) : '', filename: typeof m.filename === 'string' ? m.filename.slice(0, 180) : '' });
  const sig = signature(phone, messageId, data);
  return sig ? PREFIX + sig + ':' + data : undefined;
}
export function encodeInboxStoredMedia(phone: string, messageId: string, kind: InboxMediaKind, storagePath: string, caption: string, filename: string): string | undefined {
  if (!validArchivePath(storagePath) || !storagePath.startsWith('out/' + phone + '/') || !types.includes(kind)) return undefined;
  const data = JSON.stringify({ kind, storagePath, caption: caption.slice(0, 1024), filename: filename.slice(0, 180) });
  const sig = signature(phone, messageId, data);
  return sig ? PREFIX + sig + ':' + data : undefined;
}
export function decodeInboxMedia(phone: string, messageId: string | null | undefined, body: string): Attachment | null {
  if (!messageId || !body.startsWith(PREFIX)) return null;
  const sig = body.slice(PREFIX.length, PREFIX.length + 64);
  const data = body.slice(PREFIX.length + 65);
  const expected = signature(phone, messageId, data);
  if (!expected || !/^[a-f0-9]{64}$/.test(sig) || !timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))) return null;
  try {
    const value = JSON.parse(data) as Attachment;
    if (!types.includes(value.kind) || !(validLink(value.link) || validArchivePath(value.storagePath) && value.storagePath.startsWith('out/' + phone + '/')) || typeof value.caption !== 'string' || typeof value.filename !== 'string') return null;
    return value;
  } catch { return null; }
}
export function inboxMediaView(phone: string, messageId: string | null | undefined, body: string) {
  const media = decodeInboxMedia(phone, messageId, body);
  return media ? { body: media.caption, media: { kind: media.kind, label: labels[media.kind], filename: media.filename } } : { body: body.startsWith(PREFIX) ? '[קובץ מצורף לא זמין]' : body };
}

const inlineTypes = /^(?:image\/(?:jpeg|png|webp|gif)|audio\/(?:mpeg|mp4|ogg|aac|wav|webm|amr)|video\/(?:mp4|webm|3gpp))$/i;
async function fetchProviderMedia(media: Attachment): Promise<Response> {
  const key = process.env.WHATSAPP_YCLOUD_API_KEY;
  if (!key || !validLink(media.link)) return new Response('Media unavailable', { status: 404 });
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" };
  try {
    const upstream = await fetch(media.link, { headers: { 'X-API-Key': key }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!upstream.ok || !upstream.body) return new Response('Media unavailable', { status: 404, headers });
    const type = (upstream.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const limit = INBOX_MEDIA_MAX_BYTES;
    if (Number(upstream.headers.get('content-length')) > limit) return new Response('File too large', { status: 413, headers });
    let bytes = 0;
    const body = upstream.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > limit) controller.error(new Error('File too large'));
      else controller.enqueue(chunk);
    } }));
    const inline = media.kind !== 'document' && inlineTypes.test(type);
    return new Response(body, { headers: { ...headers, 'Content-Type': inline ? type : 'application/octet-stream', 'Content-Disposition': inline ? 'inline' : "attachment; filename*=UTF-8''" + encodeURIComponent(media.filename || 'attachment') } });
  } catch { return new Response('Media unavailable', { status: 502, headers }); }
}

/** Archive new provider attachments without exposing them publicly. A failed
 * archive does not prevent the normal webhook or provider-based retrieval. */
export async function archiveReceivedMedia(phone: string, messageId: string, body: string) {
  const media = decodeInboxMedia(phone, messageId, body);
  if (!media?.link) return;
  try {
    const response = await fetchProviderMedia(media);
    if (!response.ok) return;
    const file = await response.blob();
    if (!file.size || file.size > INBOX_MEDIA_MAX_BYTES) return;
    const bucket = await privateInboxBucket();
    await bucket.upload(archivePath(phone, messageId), file, { contentType: file.type, upsert: false });
  } catch { /* Provider fallback remains available. */ }
}
export async function fetchInboxMedia(media: Attachment, phone?: string, messageId?: string, range?: string | null): Promise<Response> {
  const path = media.storagePath ?? (phone && messageId ? archivePath(phone, messageId) : undefined);
  if (path) {
    try {
      const bucket = await privateInboxBucket();
      const { data: file } = await bucket.download(path);
      if (file && file.size > 0 && file.size <= INBOX_MEDIA_MAX_BYTES) {
        const type = file.type.split(';')[0].trim().toLowerCase();
        const inline = media.kind !== 'document' && inlineTypes.test(type);
        const headers: Record<string, string> = {
          'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
          'Content-Type': inline ? type : 'application/octet-stream',
          'Content-Disposition': inline ? 'inline' : "attachment; filename*=UTF-8''" + encodeURIComponent(media.filename || 'attachment'),
          'Accept-Ranges': 'bytes', 'Content-Length': String(file.size),
        };
        // Safari's native audio/video player needs byte-range support for
        // seeking and sometimes for initial playback.
        if (range) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(range);
          const start = match?.[1] ? Number(match[1]) : match?.[2] ? Math.max(0, file.size - Number(match[2])) : NaN;
          const end = match?.[1] && match[2] ? Math.min(file.size - 1, Number(match[2])) : file.size - 1;
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= file.size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + file.size, 'Cache-Control': 'private, no-store' } });
          headers['Content-Range'] = `bytes ${start}-${end}/${file.size}`;
          headers['Content-Length'] = String(end - start + 1);
          return new Response(file.slice(start, end + 1).stream(), { status: 206, headers });
        }
        return new Response(file.stream(), { headers });
      }
    } catch { /* Fall back to provider media when an archival copy is unavailable. */ }
  }
  return fetchProviderMedia(media);
}
