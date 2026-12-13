import { createHmac, timingSafeEqual } from 'node:crypto';
import { archivePath, privateInboxBucket, validArchivePath } from '@/lib/whatsapp-inbox-storage';
import { INBOX_MEDIA_MAX_BYTES } from '@/lib/whatsapp-upload-types';

const PREFIX = '[smartcar-media-v1]';
const types = ['image', 'sticker', 'audio', 'video', 'document'] as const;
export type InboxMediaKind = typeof types[number];
type Attachment = { kind: InboxMediaKind; link?: string; storagePath?: string; mime?: string; caption: string; filename: string };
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
export const MEDIA_PLACEHOLDERS = ['[הודעה לא טקסטואלית]', ...types.map(kind => '[' + labels[kind] + ' — הקובץ לא התקבל מהספק]')];
export function missingInboxMedia(kind: unknown): string | undefined {
  return types.includes(kind as InboxMediaKind) ? '[' + labels[kind as InboxMediaKind] + ' — הקובץ לא התקבל מהספק]' : undefined;
}
export function encodeInboxMedia(phone: string, messageId: string | undefined, kind: unknown, media: unknown): string | undefined {
  if (!messageId || !types.includes(kind as InboxMediaKind) || !media || typeof media !== 'object') return undefined;
  const m = media as { link?: unknown; caption?: unknown; filename?: unknown; mime_type?: unknown; mimeType?: unknown };
  if (!validLink(m.link)) return undefined;
  const data = JSON.stringify({ kind, link: m.link, mime: cleanMime(m.mime_type ?? m.mimeType), caption: typeof m.caption === 'string' ? m.caption.slice(0, 4096) : '', filename: typeof m.filename === 'string' ? m.filename.slice(0, 180) : '' });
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

const inlineTypes = /^(?:image\/(?:jpeg|png|webp|gif|avif)|audio\/(?:mpeg|mp4|ogg|aac|wav|webm|amr|x-wav)|video\/(?:mp4|webm|3gpp))$/i;
function cleanMime(value: unknown): string {
  return typeof value === 'string' && /^[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[^\r\n]{0,40})?$/i.test(value.trim()) ? value.split(';')[0].trim().toLowerCase() : '';
}
function detectMime(bytes: Uint8Array, reported: string, declared?: string): string {
  const prefix = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes[0] === 137 && prefix(1,4) === 'PNG') return 'image/png';
  if (prefix(0,4) === 'RIFF' && prefix(8,12) === 'WEBP') return 'image/webp';
  if (prefix(0,3) === 'GIF') return 'image/gif';
  if (prefix(0,4) === 'OggS') return prefix(0,Math.min(128,bytes.length)).includes('OpusHead') || reported === 'audio/ogg' || declared === 'audio/ogg' ? 'audio/ogg' : 'application/ogg';
  if (prefix(0,4) === 'RIFF' && prefix(8,12) === 'WAVE') return 'audio/wav';
  if (prefix(0,3) === 'ID3') return 'audio/mpeg';
  if (prefix(4,8) === 'ftyp' && (reported.startsWith('audio/') || declared?.startsWith('audio/'))) return 'audio/mp4';
  if (prefix(4,8) === 'ftyp') return 'video/mp4';
  if (prefix(0,5) === '%PDF-') return 'application/pdf';
  // Never promote mislabeled HTML or arbitrary bytes into an inline document.
  if (reported && reported !== 'application/octet-stream' && reported !== 'binary/octet-stream') return reported;
  return 'application/octet-stream';
}
const EXT: Record<string,string> = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif','audio/ogg':'ogg','application/ogg':'ogg','audio/mp4':'m4a','audio/mpeg':'mp3','audio/aac':'aac','audio/amr':'amr','audio/wav':'wav','audio/x-wav':'wav','audio/webm':'webm','video/mp4':'mp4','video/webm':'webm','video/3gpp':'3gp','application/pdf':'pdf'};
const privateHeaders = { 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', 'Content-Security-Policy':"default-src 'none'; sandbox" };
function mediaFilename(media: Attachment, mime: string) {
  const safe = (media.filename || '').replace(/[\x00-\x1f\x7f/\\]/g,'_').trim();
  return safe || media.kind + '.' + (EXT[mime] || 'bin');
}
function mediaResponse(file: Blob, media: Attachment, range?: string | null, download = false): Response {
  const type = cleanMime(file.type);
  const inline = !download && media.kind !== 'document' && inlineTypes.test(type);
  const headers: Record<string,string> = { ...privateHeaders,
    'Content-Type': inline ? type : 'application/octet-stream',
    'Content-Disposition': (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(mediaFilename(media,type)),
    'Accept-Ranges':'bytes', 'Content-Length':String(file.size),
  };
  if (range && !download) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    const start = match?.[1] ? Number(match[1]) : match?.[2] ? Math.max(0,file.size-Number(match[2])) : NaN;
    const end = match?.[1] && match[2] ? Math.min(file.size-1,Number(match[2])) : file.size-1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= file.size || start > end) return new Response(null,{status:416,headers:{...privateHeaders,'Content-Range':'bytes */'+file.size}});
    headers['Content-Range'] = `bytes ${start}-${end}/${file.size}`;
    headers['Content-Length'] = String(end-start+1);
    return new Response(file.slice(start,end+1).stream(),{status:206,headers});
  }
  return new Response(file.stream(),{headers});
}
type MediaDownload = { file: Blob } | { status: number; reason: string };
async function downloadProviderFile(media: Attachment): Promise<MediaDownload> {
  const key = process.env.WHATSAPP_YCLOUD_API_KEY;
  if (!key || !validLink(media.link)) return {status:404,reason:'missing_provider_reference'};
  // Never follow a redirect to an arbitrary host or forward credentials there.
  // A same-origin redirect to the documented media endpoint is safe.
  const deadline = Date.now() + 14_000;
  for (let attempt=0; attempt<3; attempt++) {
    try {
      let url = media.link;
      let upstream: Response | undefined;
      for (let hop=0; hop<3; hop++) {
        upstream = await fetch(url,{headers:{'X-API-Key':key},redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(Math.max(1, Math.min(5000,deadline-Date.now())))});
        if (![301,302,303,307,308].includes(upstream.status)) break;
        const location=upstream.headers.get('location');
        const next=location ? new URL(location,url).href : '';
        if (!validLink(next)) return {status:502,reason:'provider_redirect_blocked'};
        await upstream.body?.cancel().catch(()=>undefined);
        url=next;
      }
      if (!upstream?.ok || !upstream.body) {
        const status=upstream?.status ?? 502;
        await upstream?.body?.cancel().catch(()=>undefined);
        if (attempt<2 && (status===404 || status===408 || status===429 || status>=500)) {
          await new Promise(resolve=>setTimeout(resolve,attempt===0?250:750)); continue;
        }
        return {status:status===404?404:502,reason:'provider_http_'+status};
      }
      if (Number(upstream.headers.get('content-length')) > INBOX_MEDIA_MAX_BYTES) {
        await upstream.body.cancel().catch(()=>undefined);return {status:413,reason:'file_too_large'};
      }
      const reader=upstream.body.getReader(); const chunks: Uint8Array[]=[];let size=0;
      try {
        for (;;) {const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
          if(size>INBOX_MEDIA_MAX_BYTES){await reader.cancel();return {status:413,reason:'file_too_large'};}chunks.push(value);
        }
      } finally {reader.releaseLock();}
      if(!size) return {status:502,reason:'empty_provider_file'};
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
      const type=detectMime(bytes,cleanMime(upstream.headers.get('content-type')),media.mime);
      if (type==='application/json'||type==='text/html') return {status:502,reason:'provider_returned_non_media'};
      return {file:new Blob([bytes],{type})};
    } catch {
      if(attempt<2){await new Promise(resolve=>setTimeout(resolve,250));continue;}
      return {status:502,reason:'provider_network_failure'};
    }
  }
  return {status:502,reason:'provider_unavailable'};
}
async function saveArchive(phone: string,messageId: string,file: Blob) {
  try {
    const bucket=await privateInboxBucket();
    const {error}=await bucket.upload(archivePath(phone,messageId),file,{contentType:file.type,upsert:false});
    if(error && !/already exists|duplicate/i.test(error.message)) console.warn('[whatsapp-media] private archive upload failed');
  } catch {console.warn('[whatsapp-media] private archive unavailable');}
}
/** Best-effort archive; an unsuccessful download remains retrievable through
 * the stored provider reference and is retried whenever a representative opens it. */
export async function archiveReceivedMedia(phone: string,messageId: string,body: string) {
  const media=decodeInboxMedia(phone,messageId,body);
  if(!media?.link)return;
  const result=await downloadProviderFile(media);
  if('file' in result)await saveArchive(phone,messageId,result.file);
  else console.warn('[whatsapp-media] archive deferred',media.kind,result.reason);
}
export async function fetchInboxMedia(media: Attachment,phone?: string,messageId?: string,range?: string|null,download=false): Promise<Response> {
  const path=media.storagePath??(phone&&messageId?archivePath(phone,messageId):undefined);
  if(path){
    try{
      const bucket=await privateInboxBucket();
      const {data:file}=await bucket.download(path);
      if(file&&file.size>0&&file.size<=INBOX_MEDIA_MAX_BYTES){
        // Repair older archives whose provider response was octet-stream.
        const head=new Uint8Array(await file.slice(0,128).arrayBuffer());
        const type=detectMime(head,cleanMime(file.type),media.mime);
        const corrected=type!==file.type?new Blob([file],{type}):file;
        return mediaResponse(corrected,media,range,download);
      }
    }catch{/* Provider fallback below. */}
  }
  const result=await downloadProviderFile(media);
  if('file' in result){
    if(phone && messageId && !media.storagePath) await saveArchive(phone,messageId,result.file);
    return mediaResponse(result.file,media,range,download);
  }
  console.warn('[whatsapp-media] retrieval failed',media.kind,result.reason);
  return new Response('Media unavailable: '+result.reason,{status:result.status,headers:privateHeaders});
}
