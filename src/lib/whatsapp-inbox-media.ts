import { createHmac, timingSafeEqual } from 'node:crypto';

const PREFIX = '[smartcar-media-v1]';
const types = ['image', 'sticker', 'audio', 'video', 'document'] as const;
export type InboxMediaKind = typeof types[number];
type Attachment = { kind: InboxMediaKind; link: string; caption: string; filename: string };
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
export function decodeInboxMedia(phone: string, messageId: string | null | undefined, body: string): Attachment | null {
  if (!messageId || !body.startsWith(PREFIX)) return null;
  const sig = body.slice(PREFIX.length, PREFIX.length + 64);
  const data = body.slice(PREFIX.length + 65);
  const expected = signature(phone, messageId, data);
  if (!expected || !/^[a-f0-9]{64}$/.test(sig) || !timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))) return null;
  try {
    const value = JSON.parse(data) as Attachment;
    if (!types.includes(value.kind) || !validLink(value.link) || typeof value.caption !== 'string' || typeof value.filename !== 'string') return null;
    return value;
  } catch { return null; }
}
export function inboxMediaView(phone: string, messageId: string | null | undefined, body: string) {
  const media = decodeInboxMedia(phone, messageId, body);
  return media ? { body: media.caption, media: { kind: media.kind, label: labels[media.kind], filename: media.filename } } : { body: body.startsWith(PREFIX) ? '[קובץ מצורף לא זמין]' : body };
}

const inlineTypes = /^(?:image\/(?:jpeg|png|webp|gif)|audio\/(?:mpeg|mp4|ogg|aac|wav|webm|amr)|video\/(?:mp4|webm|3gpp))$/i;
export async function fetchInboxMedia(media: Attachment): Promise<Response> {
  const key = process.env.WHATSAPP_YCLOUD_API_KEY;
  if (!key || !validLink(media.link)) return new Response('Media unavailable', { status: 404 });
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" };
  try {
    const upstream = await fetch(media.link, { headers: { 'X-API-Key': key }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!upstream.ok || !upstream.body) return new Response('Media unavailable', { status: 404, headers });
    const type = (upstream.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const limit = 25 * 1024 * 1024;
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
