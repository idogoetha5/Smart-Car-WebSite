import { archiveReceivedMedia, encodeInboxMedia, decodeInboxMedia, missingInboxMedia } from '@/lib/whatsapp-inbox-media';
import { after, NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/server';
import { OFFICE_PHONE } from '@/lib/constants';
import { checkRateLimit } from '@/lib/ratelimit';
import { sendWhatsAppMessage, normalizeWhatsAppSender } from '@/lib/whatsapp';
import { quickStartMessageFromReply } from '@/lib/whatsapp-quick-start';
import { logWhatsAppMessage, isConversationSilenced } from '@/lib/whatsapp-conversations';
import { getRebuiltBotReply, isRebuiltSafetyMessage } from '@/lib/whatsapp-rebuild';
import { createPersistentRebuildStore } from '@/lib/whatsapp-rebuild-store';
import { withSerializedPhoneTurn, mutatePhoneTurn, PhoneTurnPendingError } from '@/lib/whatsapp-phone-turn';
import { reportBotIncident } from '@/lib/whatsapp-incidents';
import { enqueueHandoffEmail, dispatchHandoffEmail } from '@/lib/whatsapp-handoff-outbox';
import { claimInboundMessage, prepareInboundReply, recordInboundSend, suppressClaimedSend, suppressInboundWhileOff } from '@/lib/whatsapp-inbound-journal';

/**
 * Inbound WhatsApp webhook. Handles the preferred YCloud Coexistence path
 * plus the previously tested provider fallbacks:
 *
 * - `ycloud`: YCloud v2 event envelopes, including
 *   `whatsapp.smb.message.echoes` when the owner replies from the phone app.
 *   Verified with YCloud's timestamped HMAC-SHA256 signature.
 * - `meta_direct`: raw Meta Cloud API, entry[].changes[].value.messages[],
 *   verified via the real X-Hub-Signature-256 HMAC against WHATSAPP_APP_SECRET.
 * - `360dialog`: same shape (360dialog proxies Meta's), plus Coexistence-only
 *   change fields (`smb_message_echoes`, `history`, `smb_app_state_sync`) —
 *   retained as a fallback Coexistence provider.
 *   360dialog is configured to forward a private custom header that this
 *   endpoint verifies before accepting any payload.
 *
 * `smb_message_echoes` (a reply sent from Daniel's phone app, only relevant
 * under Coexistence) and a reply sent from the not-yet-built agent inbox
 * both resolve to the same `source: 'human_reply'` row — the silence rule
 * doesn't care which path produced it.
 */

export const runtime = 'nodejs';
export const maxDuration = 30;

interface InboundMessage {
  from?: string;
  to?: string;
  id?: string;
  text?: { body?: string };
  interactive?: { type?: string; list_reply?: { id?: string } };
  type?: string;
  groupId?: string;
  sendTime?: string;
  timestamp?: string;
  image?: unknown; sticker?: unknown; audio?: unknown; video?: unknown; document?: unknown;
  reaction?: { emoji?: unknown; message_id?: unknown };
  customerProfile?: { name?: string };
}

interface WebhookChange {
  field?: string;
  value?: {
    messages?: InboundMessage[];
    message_echoes?: InboundMessage[];
  };
}

interface YCloudPayload {
  id?: string;
  type?: string;
  whatsappInboundMessage?: InboundMessage & { wamid?: string };
  whatsappMessage?: InboundMessage & { wamid?: string };
}

function extractChanges(payload: unknown): WebhookChange[] {
  const entries = (payload as { entry?: { changes?: WebhookChange[] }[] })?.entry ?? [];
  return entries.flatMap((entry) => entry.changes ?? []);
}

function messageSentAt(msg: InboundMessage): string | undefined {
  const value = msg.sendTime || msg.timestamp;
  if (!value) return undefined;
  const time = /^\d{10}$/.test(value) ? Number(value) * 1000 : Date.parse(value);
  return Number.isFinite(time) && time > 0 && time <= Date.now() + 300000 ? new Date(time).toISOString() : undefined;
}

function recordedBody(msg: InboundMessage, phone: string): string {
  const kind = msg.type;
  // Reactions are not missing files or new rental enquiries. Keep the emoji
  // as an ordinary readable inbox record (empty emoji means removal).
  if (kind === 'reaction') {
    const emoji = typeof msg.reaction?.emoji === 'string' ? msg.reaction.emoji.trim().slice(0, 48) : '';
    return emoji ? 'תגובה: ' + emoji : '[הוסרה תגובה]';
  }
  const attachment = kind === 'image' ? msg.image : kind === 'sticker' ? msg.sticker : kind === 'audio' ? msg.audio : kind === 'video' ? msg.video : kind === 'document' ? msg.document : undefined;
  return encodeInboxMedia(phone, msg.id, kind, attachment) ?? missingInboxMedia(kind) ?? messageBody(msg);
}

function messageBody(msg: InboundMessage): string {
  return msg.text?.body?.trim()
    || (msg.type === 'interactive' && msg.interactive?.type === 'list_reply'
      ? quickStartMessageFromReply(msg.interactive.list_reply?.id) : null)
    || '[הודעה לא טקסטואלית]';
}

function hexDecode(hex: string): ArrayBuffer {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  // `.buffer` is typed ArrayBufferLike (ArrayBuffer | SharedArrayBuffer) in
  // the DOM lib; `.slice()` narrows back to a plain ArrayBuffer.
  return bytes.buffer instanceof ArrayBuffer ? bytes.buffer.slice(0) : new Uint8Array(bytes).buffer;
}

/** Meta signs the raw request body with the app secret — `sha256=<hex>`. */
async function verifyMetaSignature(rawBody: string, signatureHeader: string | null): Promise<boolean> {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) {
    console.error('[whatsapp][ALERT] WHATSAPP_APP_SECRET not configured — refusing webhook');
    return false;
  }
  if (!signatureHeader?.startsWith('sha256=')) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const providedHex = signatureHeader.slice('sha256='.length);
  const sigBuffer = hexDecode(providedHex);
  return crypto.subtle.verify('HMAC', key, sigBuffer, new TextEncoder().encode(rawBody));
}

/**
 * 360dialog supports custom headers on webhook delivery. Fail closed unless
 * the private header is configured and matches exactly.
 */
function verify360dialogWebhook(request: NextRequest): boolean {
  const configuredSecret = process.env.WHATSAPP_WEBHOOK_SECRET;
  if (!configuredSecret) {
    console.error('[whatsapp][ALERT] WHATSAPP_WEBHOOK_SECRET not configured — refusing 360dialog webhook');
    return false;
  }
  const received = request.headers.get('x-webhook-secret') ?? '';
  const expectedBytes = Buffer.from(configuredSecret);
  const receivedBytes = Buffer.from(received);
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
}

function verifyYCloudWebhook(request: NextRequest, rawBody: string): boolean {
  const secret = process.env.WHATSAPP_YCLOUD_WEBHOOK_SECRET;
  const header = request.headers.get('ycloud-signature');
  if (!secret || !header) {
    console.error('[whatsapp][ALERT] YCloud webhook secret or signature missing — refusing webhook');
    return false;
  }

  const values = Object.fromEntries(header.split(',').map((part) => {
    const [key, ...rest] = part.trim().split('=');
    return [key, rest.join('=')];
  }));
  const timestamp = values.t;
  const received = values.s;
  if (!timestamp || !received || !/^\d+$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(received)) return false;

  // Reject replayed deliveries outside a short tolerance. YCloud signs each
  // delivery and retries failed endpoints with a fresh request.
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (ageSeconds > 5 * 60) return false;

  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(received);
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
}

async function verifyWebhook(request: NextRequest, rawBody: string): Promise<boolean> {
  if (process.env.WHATSAPP_TRANSPORT === 'ycloud') return verifyYCloudWebhook(request, rawBody);
  if (process.env.WHATSAPP_TRANSPORT === '360dialog') return verify360dialogWebhook(request);
  if (process.env.WHATSAPP_TRANSPORT === 'meta_direct') return verifyMetaSignature(rawBody, request.headers.get('x-hub-signature-256'));
  return false;
}

/** Coexistence-only: a reply Daniel sent from the WhatsApp Business App. */
async function handleEcho(msg: InboundMessage) {
  const customerPhone = normalizeWhatsAppSender(msg.to ?? msg.from ?? '');
  if (!customerPhone) return;
  const recorded = recordedBody(msg, customerPhone);
  const isMedia = Boolean(decodeInboxMedia(customerPhone, msg.id, recorded));
  await logWhatsAppMessage({ phone: customerPhone, source: 'human_reply', body: recorded, waMessageId: msg.id, ...(isMedia ? { repairMediaPlaceholder: true } : {}), ...(messageSentAt(msg) ? { sentAt: messageSentAt(msg) } : {}) });
  if (isMedia && msg.id) { const id = msg.id; after(() => archiveReceivedMedia(customerPhone, id, recorded)); }
}

async function handleCustomerMessage(msg: InboundMessage, botEnabled: boolean) {
  // Coexistence can deliver group messages. Never answer a participant in a
  // private chat or log group content as a customer enquiry.
  if (msg.groupId) return;
  const phone = normalizeWhatsAppSender(msg.from ?? '');
  if (!phone) return;
  const body = messageBody(msg);

  const recorded = recordedBody(msg, phone);
  const isMedia = Boolean(decodeInboxMedia(phone, msg.id, recorded));
  await logWhatsAppMessage({ phone, source: 'customer_inbound', body: recorded, waMessageId: msg.id, ...(isMedia ? { repairMediaPlaceholder: true } : {}), ...(messageSentAt(msg) ? { sentAt: messageSentAt(msg) } : {}) });

  if (isMedia && msg.id) { const id = msg.id; after(() => archiveReceivedMedia(phone, id, recorded)); }

  // A reaction/removed reaction is acknowledgement, not an inbound text or
  // media request. It must never start the bot or generate a customer reply.
  if (msg.type === 'reaction') return;

  // TODO(pwa-inbox): push a "new message" notification to Daniel here once
  // the agent inbox exists — see the plan's PWA-inbox section.

  if (!botEnabled) {
    if (msg.id) await suppressInboundWhileOff(msg.id, phone);
    return; // kill switch — logged above, no auto-reply now or on a later retry
  }

  // Provider IDs are essential for durable deduplication. An unidentifiable
  // event is retained in the inbox, but never answered automatically.
  if (!msg.id) {
    await reportBotIncident('processing_failed');
    return;
  }

  const messageId = msg.id;
  const textMessage = ((!msg.type || msg.type === 'text') && Boolean(msg.text?.body?.trim()))
    || (msg.type === 'interactive' && msg.interactive?.type === 'list_reply'
      && Boolean(quickStartMessageFromReply(msg.interactive.list_reply?.id)));
  // Only original trusted inbound text can invoke safety priority. An old
  // escalation flag never bypasses uncertainty or a representative's reply.
  const isEmergency = textMessage && isRebuiltSafetyMessage(body);
  await withSerializedPhoneTurn(phone, messageId, isEmergency, async turn => {
  const whatsappProfileName = msg.customerProfile?.name?.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80);
  const store = createPersistentRebuildStore(turn, whatsappProfileName || undefined);
  let claim = await claimInboundMessage(messageId, phone, turn);
  if (claim.action === 'busy') throw new Error('[whatsapp] inbound processing already in progress');
  // An alert is independent of customer-reply delivery. Recover a pending
  // event even when the WhatsApp reply is already terminal or ambiguous.
  if (claim.action !== 'prepare') {
    if (claim.escalate) await enqueueHandoffEmail(messageId, phone, turn.ownerToken ? turn : undefined);
    if (claim.action !== 'send') await dispatchHandoffEmail(messageId, phone);
  }
  if (claim.action === 'uncertain' || claim.action === 'manual') {
    const handoff = turn.manualEventId ? await dispatchHandoffEmail(turn.manualEventId, phone, { checkDelivered: true }) : 'absent';
    // An operator already notified of this exact manual event needs no new
    // generic failure email on each follow-up. Missing/pending/dead alerts and
    // uncertain customer delivery still require the independent notification.
    if (claim.action === 'uncertain' || handoff !== 'delivered') {
      await reportBotIncident(claim.action === 'uncertain' ? 'delivery_failed' : 'processing_failed');
    }
    return;
  }
  if (claim.action === 'accepted') {
    // If the provider accepted a reply but history persistence failed, a
    // webhook retry can repair the log without ever resending the reply.
    if (claim.reply && claim.providerReplyId) await logWhatsAppMessage({ phone, source: 'bot_outbound', body: claim.reply, waMessageId: claim.providerReplyId, escalatedAt: claim.escalate ? new Date().toISOString() : null });
    return;
  }
  if (claim.action === 'done') return;

  if (claim.action === 'prepare') {

  const { success: withinLimit } = await checkRateLimit(`whatsapp:${phone}`, 20, 10 * 60_000);
  if (!withinLimit) {
    console.warn(`[whatsapp] rate limit hit for ${phone}`);
    await prepareInboundReply(messageId, '', false, turn);
    return;
  }

  // A recent human reply normally silences the bot, but a new accident or
  // roadside failure must always produce the fixed safety reply and a fresh
  // alert even inside that 24-hour handoff window.
  if (!isEmergency && await isConversationSilenced(phone)) {
    await prepareInboundReply(messageId, '', false, turn);
    return;
  }

  // The rebuilt core owns conversation state and verified actions. The
  // existing signed transport, message log and kill switch remain unchanged.
  let reply: string;
  let escalate = false;
  if (!textMessage) {
    // Text-only V1: attachments must not be interpreted as intake, consent or
    // an incident report. Read only the locale and leave saved facts untouched.
    const locale = (await store.loadState(phone))?.locale;
    const he = `לא אוכל לקרוא תמונות, הקלטות או קבצים בצ׳אט הזה. כתבו את הבקשה או את פרטי המקרה בהודעת טקסט; לעזרה דחופה התקשרו ל־SmartCar: ${OFFICE_PHONE}.`;
    const en = `I cannot read images, voice recordings or files in this chat. Please send your request or describe the situation in a text message; for urgent assistance call SmartCar: ${OFFICE_PHONE}.`;
    reply = locale === 'he' ? he : locale === 'en' ? en : `${he}\n\n${en}`;
  } else {
    const flow = await getRebuiltBotReply(phone, body, {
      ...store,
      beforeEscalationSave: (customerPhone) => enqueueHandoffEmail(messageId, customerPhone, turn),
    });
    reply = flow.reply || 'לא הצלחנו להבין את הבקשה. כתבו "תפריט" כדי להתחיל מחדש, או "נציג" כדי לעבור לצוות SmartCar.';
    escalate = Boolean(flow.escalate);
  }
  await prepareInboundReply(messageId, reply, escalate, turn);
  claim = await claimInboundMessage(messageId, phone, turn);
  }

  if (claim.action !== 'send' || !claim.reply) throw new Error('[whatsapp] prepared reply could not be claimed for send');
  const { data: latestSettings, error: settingsError } = await createAdminClient()
    .from('whatsapp_bot_settings').select('enabled').eq('id', true).maybeSingle();
  if (settingsError || !latestSettings) throw new Error('[whatsapp] could not recheck kill switch before send');
  if (latestSettings.enabled !== true) {
    await suppressClaimedSend(messageId, turn);
    return;
  }
  try {
    // A phone/inbox human reply may have arrived while Gemini was preparing
    // this response, or before this saved reply was retried. Fail closed on an
    // ownership lookup failure; only a new safety report bypasses takeover.
    if (!isEmergency && await isConversationSilenced(phone)) {
      await suppressClaimedSend(messageId, turn);
      return;
    }
    await mutatePhoneTurn(turn, 'assert');
    const send = await sendWhatsAppMessage(phone, claim.reply);
    await recordInboundSend(messageId, send, turn);
    if (send.ok) {
      await logWhatsAppMessage({
        phone, source: 'bot_outbound', body: claim.reply, waMessageId: send.waMessageId,
        escalatedAt: claim.escalate ? new Date().toISOString() : null,
      });
    } else {
      console.error(`[whatsapp][ALERT] reply could not be delivered to ${phone}; outcome ${send.outcome}`);
      await reportBotIncident('delivery_failed');
    }
  } finally {
    // An unavailable alert provider must not block the fixed safety reply.
    // The queue already survived the state commit and WhatsApp outcome.
    await dispatchHandoffEmail(messageId, phone);
  }
  }, { retryFreshBusy: process.env.WHATSAPP_TRANSPORT === 'ycloud' });
}

async function handleChange(change: WebhookChange, botEnabled: boolean) {
  if (change.field === 'smb_message_echoes') {
    for (const msg of change.value?.message_echoes ?? []) await handleEcho(msg);
    return;
  }
  if (change.field === 'history' || change.field === 'smb_app_state_sync') {
    return; // Coexistence sync events — nothing to do beyond acking
  }
  if (change.field && change.field !== 'messages') return; // status updates, template events, etc.
  const messages = change.value?.messages ?? [];
  for (const msg of messages) await handleCustomerMessage(msg, botEnabled);
}

async function handleYCloudEvent(payload: YCloudPayload, botEnabled: boolean) {
  if (payload.type === 'whatsapp.inbound_message.received' && payload.whatsappInboundMessage) {
    const msg = payload.whatsappInboundMessage;
    await handleCustomerMessage({ ...msg, id: msg.wamid ?? msg.id }, botEnabled);
    return;
  }
  if (payload.type === 'whatsapp.smb.message.echoes' && payload.whatsappMessage) {
    const msg = payload.whatsappMessage;
    await handleEcho({ ...msg, id: msg.wamid ?? msg.id });
  }
  // History, delivery status and account-sync events are acknowledged only.
}

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get('hub.mode');
  const token = request.nextUrl.searchParams.get('hub.verify_token');
  const challenge = request.nextUrl.searchParams.get('hub.challenge');

  if (mode === 'subscribe' && challenge) {
    if (token !== process.env.WHATSAPP_VERIFY_TOKEN) {
      return NextResponse.json({ error: 'invalid verify token' }, { status: 403 });
    }
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (!(await verifyWebhook(request, rawBody))) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody || 'null');
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 });
  }
  if (!payload) return NextResponse.json({ ok: true });

  try {
  const supabase = createAdminClient();
  const { data: settings, error } = await supabase.from('whatsapp_bot_settings').select('enabled').eq('id', true).maybeSingle();
  if (error || !settings) {
    await reportBotIncident('settings_unavailable');
    return NextResponse.json({ error: 'settings unavailable' }, { status: 503 });
  }
  const botEnabled = settings.enabled === true;

  if (process.env.WHATSAPP_TRANSPORT === 'ycloud') {
    await handleYCloudEvent(payload as YCloudPayload, botEnabled);
    return NextResponse.json({ ok: true });
  }

  for (const change of extractChanges(payload)) {
    await handleChange(change, botEnabled);
  }

  return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof PhoneTurnPendingError) {
      // Do not acknowledge a queued message as complete. YCloud will retry
      // its signed webhook; the DB journal and FIFO deadline remain intact.
      console.info('[whatsapp] processing_deferred', { reason: 'phone_busy' });
      return NextResponse.json({ error: 'processing deferred' }, { status: 503 });
    }
    // Do not log customer content, phone numbers or provider payloads. A fixed
    // reason code is enough to distinguish contention from a real processing
    // failure when investigating 503s and incident emails.
    const message = error instanceof Error ? error.message : '';
    const reason = message === '[whatsapp] conversation already processing' ? 'phone_busy'
      : message === '[whatsapp] conversation claim unavailable' ? 'claim_unavailable'
      : message === '[whatsapp] conversation owner missing' ? 'owner_missing'
      : message === '[whatsapp] conversation release failed' ? 'release_failed'
      : message === '[whatsapp] inbound processing already in progress' ? 'inbound_busy'
      : 'other';
    console.error('[whatsapp] processing_failed', { reason });
    await reportBotIncident('processing_failed');
    return NextResponse.json({ error: 'processing unavailable' }, { status: 503 });
  }
}
