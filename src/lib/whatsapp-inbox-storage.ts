import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/server';
import { INBOX_MEDIA_BUCKET, INBOX_MEDIA_MAX_BYTES, validateInboxUpload } from '@/lib/whatsapp-upload-types';

export function validArchivePath(path: unknown): path is string {
  return typeof path === 'string' && /^(?:in\/[a-f0-9]{64}|out\/\d{9,15}\/[a-f0-9-]{36})$/.test(path);
}
export function archivePath(phone: string, messageId: string): string {
  return 'in/' + createHash('sha256').update(JSON.stringify([phone, messageId])).digest('hex');
}
/** Never use a public bucket, even if one happens to exist with this name. */
export async function privateInboxBucket() {
  const storage = createAdminClient().storage;
  let bucket = await storage.getBucket(INBOX_MEDIA_BUCKET);
  if (bucket.error) {
    await storage.createBucket(INBOX_MEDIA_BUCKET, { public: false, fileSizeLimit: INBOX_MEDIA_MAX_BYTES });
    bucket = await storage.getBucket(INBOX_MEDIA_BUCKET);
  }
  if (bucket.error || !bucket.data || bucket.data.public) throw new Error('Private media unavailable');
  return storage.from(INBOX_MEDIA_BUCKET);
}

type UploadSpec = NonNullable<ReturnType<typeof validateInboxUpload>>;
type Ticket = UploadSpec & { phone: string; path: string; expires: number };
function sign(data: string) {
  const secret = process.env.WHATSAPP_YCLOUD_WEBHOOK_SECRET;
  return secret ? createHmac('sha256', secret).update('inbox-upload-v1:' + data).digest('hex') : null;
}
export function makeUploadTicket(phone: string, spec: UploadSpec) {
  if (!/^\d{9,15}$/.test(phone)) throw new Error('Invalid phone');
  const value: Ticket = { ...spec, phone, path: 'out/' + phone + '/' + randomUUID(), expires: Date.now() + 15 * 60_000 };
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  const signature = sign(payload);
  if (!signature) throw new Error('Media unavailable');
  return { path: value.path, ticket: payload + '.' + signature };
}
export function readUploadTicket(phone: string, ticket: unknown): Ticket | null {
  if (typeof ticket !== 'string' || ticket.length > 2000) return null;
  const [payload, actual, extra] = ticket.split('.');
  if (!payload || !actual || extra || !/^[a-f0-9]{64}$/.test(actual)) return null;
  const expected = sign(payload);
  if (!expected || !timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'))) return null;
  try {
    const value = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Ticket;
    const spec = validateInboxUpload(value.mime, value.bytes, value.filename);
    if (!spec || spec.kind !== value.kind || value.phone !== phone || !validArchivePath(value.path) || !value.path.startsWith('out/' + phone + '/') || !Number.isFinite(value.expires) || value.expires < Date.now()) return null;
    return value;
  } catch { return null; }
}
