/** WhatsApp's supported media MIME types. Keep client and server in agreement. */
const MiB = 1024 * 1024;
export const INBOX_MEDIA_BUCKET = 'whatsapp-inbox-media';
export const INBOX_MEDIA_MAX_BYTES = 25 * MiB;
export type OutboundKind = 'image' | 'audio' | 'video' | 'document';
const types: Record<string, [OutboundKind, number]> = {
  'image/jpeg': ['image', 5 * MiB], 'image/png': ['image', 5 * MiB],
  'audio/aac': ['audio', 16 * MiB], 'audio/mp4': ['audio', 16 * MiB], 'audio/mpeg': ['audio', 16 * MiB], 'audio/ogg': ['audio', 16 * MiB], 'audio/amr': ['audio', 16 * MiB],
  'video/mp4': ['video', 16 * MiB], 'video/3gpp': ['video', 16 * MiB],
  'application/pdf': ['document', INBOX_MEDIA_MAX_BYTES], 'text/plain': ['document', INBOX_MEDIA_MAX_BYTES],
  'application/msword': ['document', INBOX_MEDIA_MAX_BYTES],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['document', INBOX_MEDIA_MAX_BYTES],
  'application/vnd.ms-excel': ['document', INBOX_MEDIA_MAX_BYTES],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['document', INBOX_MEDIA_MAX_BYTES],
  'application/vnd.ms-powerpoint': ['document', INBOX_MEDIA_MAX_BYTES],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['document', INBOX_MEDIA_MAX_BYTES],
};
export function validateInboxUpload(type: unknown, bytes: unknown, filename: unknown) {
  if (typeof type !== 'string' || typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes <= 0 || typeof filename !== 'string') return null;
  const mime = type.split(';')[0].trim().toLowerCase();
  const spec = Object.hasOwn(types, mime) ? types[mime] : undefined;
  if (!spec || bytes > spec[1]) return null;
  const name = filename.replace(/[\x00-\x1f\x7f/\\]/g, '_').trim().slice(0, 180);
  if (!name) return null;
  return { mime, bytes, filename: name, kind: spec[0] };
}
export const INBOX_FILE_ACCEPT = Object.keys(types).join(',');
