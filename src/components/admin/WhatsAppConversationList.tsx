'use client';

import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { inboxDate, inboxDay, inboxTime } from '@/lib/whatsapp-inbox-format';
import useSWR from 'swr';
import { normalizeNewChatNumber } from '@/lib/whatsapp-new-chat';
import { fetcher } from '@/lib/swr';
import { MessageCircle, AlertCircle, Search, MessageSquarePlus, X } from 'lucide-react';

interface ConversationSummary {
  phone: string;
  displayName?: string;
  lastMessage: string;
  lastMessageAt: string;
  lastSource: string;
  escalated: boolean;
}

function formatPhone(phone: string): string {
  // Stored as digits-only international (e.g. "972501234567") — render as
  // a local-looking number for readability.
  const local = phone.startsWith('972') ? '0' + phone.slice(3) : phone;
  return local.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3');
}

function relativeTime(iso: string): string {
  return inboxDay(iso) === inboxDay(new Date().toISOString()) ? inboxTime(iso) : inboxDate(iso);
}

const SOURCE_LABEL: Record<string, string> = {
  customer_inbound: 'לקוח',
  bot_outbound: 'בוט',
  human_reply: 'נציג',
};

export default function WhatsAppConversationList({ activePhone }: { activePhone?: string }) {
  const params = useParams();
  const locale = (params?.locale as string) || 'he';

  const router = useRouter();
  const [newChat, setNewChat] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [search, setSearch] = useState('');
  const [waitingOnly, setWaitingOnly] = useState(false);
  type Page = { data: ConversationSummary[]; pagination: { hasMore: boolean; before: number | null } };
  const url = '/api/admin/whatsapp/conversations';
  const { data, isLoading, error } = useSWR<Page>(url, fetcher, { refreshInterval: 2500, revalidateOnFocus: true });
  const [older, setOlder] = useState<ConversationSummary[]>([]);
  const [olderCursor, setOlderCursor] = useState<number | null>(null);
  const [olderDone, setOlderDone] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const latest = data?.data ?? [];
  const conversations = [...new Map([...older, ...latest].map(c => [c.phone, c])).values()].sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt));
  const loadOlder = async () => {
    const cursor = olderCursor ?? data?.pagination.before;
    if (!cursor || olderBusy) return;
    setOlderBusy(true); setOlderError(false);
    try {
      const page = await fetcher<Page>(`${url}?before=${cursor}`);
      setOlder(previous => [...new Map([...page.data, ...previous, ...latest].map(c => [c.phone, c])).values()]);
      setOlderCursor(page.pagination.before);
      setOlderDone(!page.pagination.hasMore);
    } catch { setOlderError(true); }
    finally { setOlderBusy(false); }
  };

  return (
    <div dir="rtl" className="flex h-full w-full min-w-0 max-w-full min-h-0 flex-col overflow-x-hidden bg-white text-[#0D2B2B]">
      <header className="sticky top-0 z-10 border-b border-[#e1ebe8] bg-white px-4 pb-3 pt-5 sm:px-5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <h1 className="text-2xl tracking-tight font-bold flex items-center gap-2"><MessageCircle className="w-5 h-5 text-[#2D5F5F]" aria-hidden="true" />שיחות</h1>
          <button type="button" onClick={() => { setNewChat(!newChat); setPhoneError(''); }} className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#2D5F5F] px-3 text-sm font-bold text-white" aria-label="שיחה חדשה"><MessageSquarePlus className="size-5" /> שיחה חדשה</button>
        </div>
        {newChat && <form onSubmit={event => {
          event.preventDefault();
          const number = normalizeNewChatNumber(phoneInput);
          if (!number) { setPhoneError('יש להזין מספר נייד תקין, כולל קידומת מדינה אם המספר מחו״ל.'); return; }
          setNewChat(false); setPhoneInput(''); setPhoneError('');
          router.push(`/${locale}/admin/inbox/${number}`);
        }} className="mt-3 rounded-2xl border border-[#dce9e4] bg-[#eef5f2] p-3">
          <div className="flex items-center justify-between"><label htmlFor="new-chat-phone" className="text-sm font-bold">מספר הטלפון של הלקוח</label><button type="button" onClick={() => setNewChat(false)} aria-label="סגור" className="grid size-9 place-items-center"><X className="size-5" /></button></div>
          <input id="new-chat-phone" autoComplete="tel" inputMode="tel" dir="ltr" value={phoneInput} onChange={event => { setPhoneInput(event.target.value); setPhoneError(''); }} placeholder="050-123-4567" className="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[#dce9e4] bg-white px-3 text-base" />
          {phoneError && <p role="alert" className="mt-2 text-sm text-red-700">{phoneError}</p>}
          <button type="submit" className="mt-2 min-h-11 w-full rounded-xl bg-[#2D5F5F] text-sm font-bold text-white">פתח שיחה</button>
        </form>}
        <div className="relative mt-4"><Search aria-hidden="true" className="absolute start-3 top-3.5 h-4 w-4 text-[#647c77]" /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="חיפוש לפי שם, מספר או הודעה" aria-label="חיפוש שיחות" className="min-h-11 w-full rounded-2xl border border-[#e1ebe8] bg-[#f4f7f7] ps-10 pe-3 text-base outline-none focus:ring-2 focus:ring-[#2D5F5F]" /></div>
        <div className="mt-3 flex gap-2"><button type="button" aria-pressed={!waitingOnly} onClick={() => setWaitingOnly(false)} className={`min-h-9 rounded-full px-4 text-sm font-semibold ${!waitingOnly ? "bg-[#2D5F5F] text-white" : "bg-[#edf4f1]"}`}>הכול</button><button type="button" aria-pressed={waitingOnly} onClick={() => setWaitingOnly(true)} className={`min-h-9 rounded-full px-4 text-sm font-semibold ${waitingOnly ? "bg-[#2D5F5F] text-white" : "bg-[#edf4f1]"}`}>ממתינים לנציג · {conversations.filter(c => c.escalated).length}</button></div>
      </header>

      {error && <p role="alert" className="px-4 py-3 text-sm text-red-700">לא ניתן לעדכן את השיחות כרגע.</p>}
      {isLoading && <p className="p-4 text-gray-500 text-sm">טוען...</p>}

      {!isLoading && conversations.length === 0 && (
        <p className="p-4 text-gray-500 text-sm">אין שיחות עדיין.</p>
      )}

      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden"><ul className="w-full min-w-0 divide-y divide-[#edf1ef]">
        {conversations.filter(c => (!waitingOnly || c.escalated) && [c.displayName, c.phone, formatPhone(c.phone), c.lastMessage].join(" ").toLowerCase().includes(search.trim().toLowerCase())).map((c) => (
          <li key={c.phone}>
            <Link
              href={`/${locale}/admin/inbox/${c.phone}`}
              aria-current={activePhone === c.phone ? "page" : undefined} className={`flex w-full max-w-full min-w-0 items-center gap-3 overflow-hidden px-4 py-3 transition-colors ${activePhone === c.phone ? "bg-[#e2f0ec]" : "bg-white hover:bg-[#f5f9f7] active:bg-[#e2f0ec]"}`}
            >
              <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-[#dce9e8] text-base font-bold text-[#2D5F5F]">{c.displayName?.trim().charAt(0) || "☎"}</span>
              <div className="min-w-0 flex-1 overflow-hidden">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate font-semibold text-[#102f2e]" dir="auto">{c.displayName || formatPhone(c.phone)}</span>
                  <time className="shrink-0 whitespace-nowrap text-xs font-medium text-[#647c77]" dir="ltr">{relativeTime(c.lastMessageAt)}</time>
                </div>
                <div className="mt-1 flex min-w-0 items-center gap-2">
                  <p className="min-w-0 flex-1 truncate text-[13px] leading-5 text-gray-600" dir="auto"><span className="text-gray-500">{SOURCE_LABEL[c.lastSource] ?? c.lastSource}:</span>{' '}{c.lastMessage}</p>
                  {c.escalated && <span aria-label="דורש טיפול" title="דורש טיפול" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700"><AlertCircle className="size-3" aria-hidden="true" /><span>לטיפול</span></span>}
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {!olderDone && (olderCursor !== null || data?.pagination.hasMore) && <button type="button" onClick={loadOlder} disabled={olderBusy} className="mx-4 my-4 min-h-11 rounded-xl border border-[#2D5F5F] bg-white px-4 text-sm font-medium text-[#2D5F5F]">{olderBusy ? 'טוען שיחות קודמות…' : 'שיחות קודמות'}</button>}
      {olderError && <p role="alert" className="px-4 py-2 text-sm text-red-700">לא ניתן לטעון שיחות קודמות. אפשר לנסות שוב.</p>}
      </div>
    </div>
  );
}
