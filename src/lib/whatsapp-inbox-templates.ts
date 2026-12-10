import { normalizeWhatsAppPhone } from '@/lib/rental-quote';
import type { SendWhatsAppResult } from '@/lib/whatsapp';
import type { InboxTemplate } from '@/lib/whatsapp-new-chat';

function providerConfig() {
  const key = process.env.WHATSAPP_YCLOUD_API_KEY;
  const sender = normalizeWhatsAppPhone(process.env.WHATSAPP_BUSINESS_PHONE ?? '');
  if (process.env.WHATSAPP_TRANSPORT !== 'ycloud' || !key || !sender) throw new Error('Template provider unavailable');
  return { key, sender };
}
type ProviderComponent = { type?: string; format?: string; text?: string; };
type ProviderTemplate = { name?: string; language?: string; status?: string; category?: string; wabaId?: string; components?: ProviderComponent[] };
export function supportedInboxTemplate(value: ProviderTemplate): InboxTemplate | null {
  if (value.status !== 'APPROVED' || value.category !== 'UTILITY' || !value.name || !/^[a-z0-9_]{1,512}$/.test(value.name) || !value.language || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(value.language) || !Array.isArray(value.components)) return null;
  const components = value.components;
  // Only text-based utility templates with positional body parameters are
  // offered. Do not silently omit required button/media/header parameters.
  if (components.some(c => !['BODY','HEADER','FOOTER'].includes(c.type ?? '') || c.type === 'HEADER' && c.format !== 'TEXT' || c.type !== 'BODY' && /\{\{/.test(c.text ?? ''))) return null;
  const body = components.find(c => c.type === 'BODY')?.text;
  if (!body || body.length > 4096) return null;
  const matches = [...body.matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1]));
  if (/\{\{/.test(body.replace(/\{\{\d+\}\}/g, ''))) return null;
  const count = matches.length ? Math.max(...matches) : 0;
  if (count > 12 || Array.from({length:count}, (_, i) => i + 1).some(i => !matches.includes(i))) return null;
  return { name: value.name, language: value.language, body, header: components.find(c => c.type === 'HEADER')?.text, footer: components.find(c => c.type === 'FOOTER')?.text, parameterCount: count };
}
async function getProviderPage<T>(path: string, params: URLSearchParams, key: string): Promise<T[]> {
  const response = await fetch('https://api.ycloud.com/v2/whatsapp/' + path + '?' + params.toString(), { headers: { 'X-API-Key': key }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Provider list unavailable');
  const json = await response.json() as { items?: T[] };
  if (!Array.isArray(json.items)) throw new Error('Provider list invalid');
  return json.items;
}
export async function listInboxTemplates(): Promise<InboxTemplate[]> {
  const { key, sender } = providerConfig();
  let waba: string | undefined;
  for (let page = 1; page <= 5 && !waba; page++) {
    const phones = await getProviderPage<{ phoneNumber?: string; wabaId?: string }>('phoneNumbers', new URLSearchParams({ page: String(page), limit: '100' }), key);
    waba = phones.find(p => normalizeWhatsAppPhone(p.phoneNumber ?? '') === sender)?.wabaId;
    if (phones.length < 100) break;
  }
  if (!waba) throw new Error('Business account unavailable');
  const templates: InboxTemplate[] = [];
  for (let page = 1; page <= 5; page++) {
    const results: ProviderTemplate[] = await getProviderPage<ProviderTemplate>('templates', new URLSearchParams({ page: String(page), limit: '100', 'filter.wabaId': waba, 'filter.status': 'APPROVED' }), key);
    for (const candidate of results) {
      if (candidate.wabaId !== waba) continue;
      const supported = supportedInboxTemplate(candidate);
      if (supported) templates.push(supported);
    }
    if (results.length < 100) break;
  }
  return templates;
}
export function validTemplateValues(template: InboxTemplate, values: unknown): values is string[] {
  return Array.isArray(values) && values.length === template.parameterCount && values.every(value => typeof value === 'string' && value.trim().length > 0 && value.length <= 256 && !/[\r\n\x00-\x1f]/.test(value));
}
export async function sendInboxTemplate(phone: string, template: InboxTemplate, values: string[]): Promise<SendWhatsAppResult> {
  const notSent: SendWhatsAppResult = { ok: false, waMessageId: null, status: null, outcome: 'not_sent' };
  const recipient = normalizeWhatsAppPhone(phone);
  if (!recipient || !validTemplateValues(template, values)) return notSent;
  let config: ReturnType<typeof providerConfig>;
  try { config = providerConfig(); } catch { return notSent; }
  try {
    const response = await fetch('https://api.ycloud.com/v2/whatsapp/messages/sendDirectly', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': config.key }, redirect: 'error', signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ from: '+' + config.sender, to: '+' + recipient, type: 'template', template: { name: template.name, language: { code: template.language }, ...(values.length ? { components: [{ type:'body', parameters: values.map(text => ({ type: 'text', text })) }] } : {}) } }),
    });
    if (!response.ok) return { ok:false, waMessageId:null, status:response.status, outcome:response.status >= 500 || response.status === 408 ? 'uncertain' : 'rejected' };
    const value = await response.json() as {id?: unknown; wamid?: unknown};
    const id = value.id ?? value.wamid;
    return typeof id === 'string' && id.length ? { ok:true, waMessageId:id, status:response.status, outcome:'accepted' } : { ok:false, waMessageId:null, status:response.status, outcome:'uncertain' };
  } catch { return { ok:false, waMessageId:null, status:null, outcome:'uncertain' }; }
}
