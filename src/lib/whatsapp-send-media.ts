import { normalizeWhatsAppPhone } from '@/lib/rental-quote';
import type { SendWhatsAppResult } from '@/lib/whatsapp';
import { validateInboxUpload } from '@/lib/whatsapp-upload-types';

const notSent: SendWhatsAppResult = { ok: false, waMessageId: null, status: null, outcome: 'not_sent' };
export async function sendWhatsAppAttachment(to: string, file: Blob, filename: string, caption: string): Promise<SendWhatsAppResult> {
  const key = process.env.WHATSAPP_YCLOUD_API_KEY;
  const from = normalizeWhatsAppPhone(process.env.WHATSAPP_BUSINESS_PHONE ?? '');
  const recipient = normalizeWhatsAppPhone(to);
  const spec = validateInboxUpload(file.type, file.size, filename);
  if (process.env.WHATSAPP_TRANSPORT !== 'ycloud' || !key || !from || !recipient || !spec || caption.length > 1024 || spec.kind === 'audio' && caption) return notSent;
  let mediaId: string;
  try {
    const upload = new FormData();
    upload.set('file', new Blob([file], { type: spec.mime }), spec.filename);
    const result = await fetch('https://api.ycloud.com/v2/whatsapp/media/' + encodeURIComponent('+' + from) + '/upload', { method: 'POST', headers: { 'X-API-Key': key }, body: upload, redirect: 'error', signal: AbortSignal.timeout(25000) });
    if (!result.ok) return { ...notSent, status: result.status };
    const data = await result.json() as { id?: unknown };
    if (typeof data.id !== 'string' || !/^[0-9A-Za-z_-]{1,128}$/.test(data.id)) return notSent;
    mediaId = data.id;
  } catch { return notSent; }
  try {
    const res = await fetch('https://api.ycloud.com/v2/whatsapp/messages/sendDirectly', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
      body: JSON.stringify({ from: '+' + from, to: '+' + recipient, type: spec.kind, [spec.kind]: { id: mediaId, ...(caption ? { caption } : {}), ...(spec.kind === 'document' ? { filename: spec.filename } : {}) } }),
      redirect: 'error', signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return { ok: false, waMessageId: null, status: res.status, outcome: res.status >= 500 || res.status === 408 ? 'uncertain' : 'rejected' };
    const data = await res.json() as { id?: unknown; wamid?: unknown };
    const id = data.id ?? data.wamid;
    return typeof id === 'string' && id.length ? { ok: true, waMessageId: id, status: res.status, outcome: 'accepted' } : { ok: false, waMessageId: null, status: res.status, outcome: 'uncertain' };
  } catch { return { ok: false, waMessageId: null, status: null, outcome: 'uncertain' }; }
}
