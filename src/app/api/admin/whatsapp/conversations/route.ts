import { inboxMediaView } from '@/lib/whatsapp-inbox-media';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/server';
import { verifyAdminToken, verifyInboxToken } from '@/lib/admin-auth';
import { after } from 'next/server';
import { cachedYCloudContactName, hasCachedYCloudContactName, getYCloudContactName } from '@/lib/whatsapp-contact-names';

export const maxDuration = 30;

/**
 * Cheapest-possible test of the agent-inbox concept (see the plan) — no
 * PWA, no push, just a list + thread inside the existing admin panel so
 * Daniel can try working conversations from a browser for a couple of days
 * before Ido commits to the full PWA + number migration.
 *
 * Accepts either the full admin session or Daniel's scoped inbox PIN
 * (src/app/api/admin/whatsapp/inbox-login) — the PIN session opens only
 * this surface, never bookings/leasing/pricing.
 */

async function checkAuth() {
  const cookieStore = await cookies();
  const adminOk = await verifyAdminToken(cookieStore.get('admin_auth')?.value ?? '');
  if (adminOk) return true;
  return verifyInboxToken(cookieStore.get('inbox_auth')?.value ?? '');
}

interface MessageRow {
  id: number;
  phone: string;
  body: string;
  wa_message_id?: string | null;
  source: string;
  created_at: string;
  escalated_at: string | null;
}

interface ConversationSummary {
  phone: string;
  displayName?: string;
  lastMessage: string;
  lastMessageAt: string;
  lastSource: string;
  escalated: boolean;
}

function inboxPreview(row: MessageRow): string {
  const view = inboxMediaView(row.phone, row.wa_message_id, row.body);
  return view.media ? [view.media.label, view.body].filter(Boolean).join(' · ') : view.body;
}

/** Rows must already be ordered created_at desc. */
function summarize(rows: MessageRow[]): ConversationSummary[] {
  const byPhone = new Map<string, MessageRow[]>();
  for (const row of rows) {
    const list = byPhone.get(row.phone) ?? [];
    list.push(row);
    byPhone.set(row.phone, list);
  }

  const summaries: ConversationSummary[] = [];
  for (const [phone, list] of byPhone) {
    // Walking newest-first: a human reply means the conversation is
    // resolved even if an earlier escalation is still in the window; an
    // escalated_at hit before any human reply means it's still open.
    let escalated = false;
    for (const row of list) {
      if (row.source === 'human_reply') break;
      if (row.escalated_at) {
        escalated = true;
        break;
      }
    }
    const latest = list[0];
    summaries.push({
      phone,
      lastMessage: inboxPreview(latest),
      lastMessageAt: latest.created_at,
      lastSource: latest.source,
      escalated,
    });
  }

  return summaries.sort((a, b) => (a.lastMessageAt < b.lastMessageAt ? 1 : -1));
}

export async function GET(request: Request) {
  if (!(await checkAuth())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const before = new URL(request.url).searchParams.get('before');
  if (before !== null && (!/^[1-9]\d{0,15}$/.test(before) || !Number.isSafeInteger(Number(before)))) return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 });
  const supabase = createAdminClient();
  let query = supabase
    .from('whatsapp_messages')
    .select('id, phone, body, source, created_at, escalated_at, wa_message_id');
  if (before) query = query.lt('id', before);
  const { data, error } = await query.order('id', { ascending: false }).limit(501);

  if (error) {
    console.error('[admin/whatsapp/conversations]', error.message);
    return NextResponse.json({ error: 'שגיאת שרת, נסה שוב' }, { status: 500 });
  }

  const rows = ((data ?? []) as MessageRow[]).slice(0, 500);
  const cursor = rows.at(-1)?.id ?? null;
  const summaries = summarize(rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id));
  if (summaries.length) {
    const { data: states, error: namesError } = await supabase
      .from('whatsapp_conversation_states')
      .select('phone, state')
      .in('phone', summaries.map(item => item.phone));
    if (namesError) console.error('[admin/whatsapp/conversations] profile names unavailable:', namesError.message);
    const names = new Map((states ?? []).map(row => [row.phone, (row.state as { whatsappProfileName?: string } | null)?.whatsappProfileName]));
    for (const summary of summaries) summary.displayName = names.get(summary.phone) || undefined;

    // YCloud's contact book also contains names for older conversations that
    // predate local profile-name persistence. Bound each request and cache
    // results so the five-second inbox refresh does not flood the provider.
    const missing = summaries.filter(summary => !summary.displayName).slice(0, 80);
    for (const summary of missing) summary.displayName = cachedYCloudContactName(summary.phone);
    const uncached = missing.filter(summary => !hasCachedYCloudContactName(summary.phone)).slice(0, 10);
    if (uncached.length) after(async () => { await Promise.all(uncached.map(summary => getYCloudContactName(summary.phone))); });
  }

  return NextResponse.json({ data: summaries, pagination: { hasMore: (data?.length ?? 0) > 500, before: cursor } }, { headers: { 'Cache-Control': 'private, no-store' } });
}
