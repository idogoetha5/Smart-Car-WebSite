'use client';

import { useParams, useRouter } from 'next/navigation';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/swr';
import { WhatsAppThreadFeed, type ThreadMessage as Message, type ThreadPage } from '@/lib/whatsapp-thread-feed';
import { inboxDay, inboxDate, inboxTime } from '@/lib/whatsapp-inbox-format';
import { ArrowRight, Send } from 'lucide-react';


function formatPhone(phone: string): string {
  const local = phone.startsWith('972') ? '0' + phone.slice(3) : phone;
  return local.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3');
}


const BUBBLE_STYLE: Record<Message['source'], string> = {
  customer_inbound: 'bg-white border border-gray-200 self-start text-gray-900',
  bot_outbound: 'bg-[#e2f1e9] border border-[#c7e2d3] self-end text-gray-900',
  human_reply: 'bg-[#d9eee3] border border-[#b7d7c6] self-end text-gray-900',
};

const SOURCE_LABEL: Record<Message['source'], string> = {
  customer_inbound: 'לקוח',
  bot_outbound: 'בוט',
  human_reply: 'את/ה',
};

export default function AdminInboxThreadPage() {
  const params = useParams();
  const router = useRouter();
  const locale = (params?.locale as string) || 'he';
  const phone = params?.phone as string;

  const feed = useMemo(() => new WhatsAppThreadFeed(`/api/admin/whatsapp/conversations/${encodeURIComponent(phone ?? '')}`, fetcher<ThreadPage>), [phone]);
  const { data, error, isLoading, mutate } = useSWR(phone ? ['whatsapp-thread', phone] : null, () => feed.refresh(), { refreshInterval: 2500, revalidateOnFocus: true, revalidateOnReconnect: true });
  const messages = data?.messages ?? [];

  const [draftState, setDraftState] = useState({ phone, text: '' });
  const draft = draftState.phone === phone ? draftState.text : '';
  const setDraft = (text: string) => setDraftState({ phone, text });
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [actionError, setActionError] = useState('');
  const [deliveryId, setDeliveryId] = useState<string | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState<Record<string, string>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const prepend = useRef<{ top: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (prepend.current && scroll) {
      scroll.scrollTop = prepend.current.top + scroll.scrollHeight - prepend.current.height;
      prepend.current = null;
    } else if (nearBottom.current && scroll) scroll.scrollTop = scroll.scrollHeight;
  }, [messages.length]);

  const checkDelivery = async (id: string) => {
    try {
      const response = await fetch(`/api/admin/whatsapp/conversations/${encodeURIComponent(phone)}?delivery=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('status unavailable');
      const json = await response.json() as { data?: { status?: string; errorCode?: string } };
      const status = json.data?.status ?? 'unknown';
      setDeliveryStatus(previous => ({ ...previous, [id]: status }));
      if (status === 'failed') setActionError(`ההודעה לא נמסרה ללקוח${json.data?.errorCode ? ` (קוד ${json.data.errorCode})` : ''}. יש להשיב דרך WhatsApp Business או להתקשר; אין לשלוח שוב אוטומטית.`);
    } catch {
      setDeliveryStatus(previous => ({ ...previous, [id]: 'unknown' }));
    }
  };

  useEffect(() => {
    if (!deliveryId) return;
    // The API first confirms acceptance. Device delivery is asynchronous.
    const timers = [1000, 5000, 15000].map(delay => window.setTimeout(() => void checkDelivery(deliveryId), delay));
    return () => timers.forEach(window.clearTimeout);
    // The ID changes only after a new representative send.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deliveryId, phone]);

  const loadOlder = async () => {
    if (loadingOlder) return;
    setLoadingOlder(true); setActionError('');
    try {
      const next = await feed.loadOlder();
      if (scrollRef.current && next.messages.length > messages.length) prepend.current = { top: scrollRef.current.scrollTop, height: scrollRef.current.scrollHeight };
      await mutate(next, { revalidate: false });
    } catch { setActionError('לא הצלחנו לטעון הודעות קודמות. אפשר לנסות שוב.'); }
    finally { setLoadingOlder(false); }
  };

  const handleSend = async () => {
    const message = draft.trim();
    if (!message || sending) return;
    setSending(true);
    setActionError('');
    try {
      const res = await fetch(`/api/admin/whatsapp/conversations/${phone}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        const failure = await res.json().catch(() => null) as { error?: string } | null;
        setActionError(failure?.error ?? 'השליחה לא אושרה. הטיוטה נשמרה; יש לבדוק את השיחה לפני ניסיון נוסף.');
      } else {
        const sent = await res.json().catch(() => null);
        setDraft('');
        if (typeof sent?.data?.messageId === 'string') {
          setDeliveryStatus(previous => ({ ...previous, [sent.data.messageId]: 'accepted' }));
          setDeliveryId(sent.data.messageId);
        }
        nearBottom.current = true;
        if (sent?.data?.historySynced === false) setActionError('השליחה אושרה, אך ההודעה עדיין לא מוצגת בשיחה. אין לשלוח שוב.');
        await mutate().catch(() => setActionError('הספק קיבל את ההודעה, אך לא הצלחנו לעדכן את ההיסטוריה. בדקו מסירה לפני ניסיון נוסף.'));
      }
    } catch {
      setActionError('לא התקבל אישור מסירה. הטיוטה נשמרה; יש לבדוק אם ההודעה נשלחה לפני ניסיון נוסף.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[calc(100dvh-8.75rem-env(safe-area-inset-bottom))] flex-col bg-[#edf1ed] md:h-dvh">
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-[#0D2B2B] text-white border-b px-3 py-3">
        <button
          type="button"
          onClick={() => router.push(`/${locale}/admin/inbox`)}
          aria-label="חזרה לרשימת השיחות"
          className="flex h-11 w-11 shrink-0 items-center justify-center -ms-1 rounded-lg hover:bg-white/10"
        >
          <ArrowRight className="w-5 h-5" aria-hidden="true" />
        </button>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#2D5F5F] text-lg" aria-hidden="true">☎</span>
        <h1 className="font-bold text-white" dir="ltr">{phone ? formatPhone(phone) : ''}</h1>
      </header>

      <div ref={scrollRef} onScroll={() => {
        const scroll = scrollRef.current;
        if (scroll) nearBottom.current = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80;
      }} className="flex min-h-0 flex-1 overflow-y-auto px-3 py-4 flex-col gap-2">
        {isLoading && <p className="text-gray-500 text-sm">טוען...</p>}
        {error && <p role="alert" className="text-sm text-red-700">לא הצלחנו לעדכן את השיחה. ההודעות שכבר נטענו נשמרו.</p>}
        {data?.hasOlder && <button type="button" disabled={loadingOlder} onClick={loadOlder} className="min-h-11 rounded-xl border bg-white px-4 text-sm text-[#2D5F5F] disabled:opacity-50">{loadingOlder ? 'טוען הודעות קודמות…' : 'הודעות קודמות'}</button>}
        {messages.map((m, index) => (
          <Fragment key={m.id}>
          {(index === 0 || inboxDay(messages[index - 1].created_at) !== inboxDay(m.created_at)) && <div className="sticky top-0 z-10 mx-auto my-2 rounded-full bg-white/95 px-3 py-1 text-xs font-medium text-[#2D5F5F] shadow-sm">{inboxDate(m.created_at)}</div>}
          <div key={m.id} className={`max-w-[85%] rounded-2xl px-4 py-2 flex flex-col ${BUBBLE_STYLE[m.source]}`}>
            <span className="text-[11px] text-gray-400 mb-0.5">{SOURCE_LABEL[m.source]}</span>
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
            {m.media && <InboxAttachment message={m} phone={phone} />}
            {!m.media && m.body === '[הודעה לא טקסטואלית]' && <span className="text-xs text-gray-500">הקובץ המקורי לא נשמר בעת קליטת הודעה זו.</span>}
            {m.source === 'human_reply' && m.wa_message_id && (
              <button type="button" onClick={() => void checkDelivery(m.wa_message_id!)} className="mt-1 min-h-11 self-start text-xs underline text-[#2D5F5F]">
                {deliveryStatus[m.wa_message_id] === 'delivered' || deliveryStatus[m.wa_message_id] === 'read' ? 'נמסר ללקוח ✓' :
                  deliveryStatus[m.wa_message_id] === 'failed' ? 'המסירה נכשלה — בדוק שוב' :
                  deliveryStatus[m.wa_message_id] === 'accepted' || deliveryStatus[m.wa_message_id] === 'sent' ? 'ממתין לאישור מסירה — בדוק שוב' : 'בדוק מסירה ללקוח'}
              </button>
            )}
            <span className="text-[11px] text-gray-400 mt-1 self-end">{inboxTime(m.created_at)}</span>
          </div>
          </Fragment>
        ))}
      </div>

      <div
        className="sticky bottom-0 bg-white border-t px-3 py-3 flex flex-wrap items-end gap-2"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        {actionError && <p role="alert" className="basis-full text-sm text-red-700">{actionError}</p>}
        <textarea
          value={draft}
          disabled={sending}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          rows={1}
          placeholder="הקלד תשובה..."
          className="min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-gray-300 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[#2D5F5F] max-h-32"
        />
        <button
          type="button"
          onClick={handleSend}
          disabled={sending || !draft.trim()}
          aria-busy={sending}
          aria-label="שלח"
          className="flex items-center justify-center w-11 h-11 rounded-xl bg-[#2D5F5F] text-white disabled:opacity-40 hover:bg-[#174747]"
        >
          <Send className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function InboxAttachment({ message, phone }: { message: Message; phone: string }) {
  const [failed, setFailed] = useState(false);
  const media = message.media!;
  const url = `/api/admin/whatsapp/conversations/${encodeURIComponent(phone)}?media=${message.id}`;
  if (failed) return <p className="text-sm text-gray-600">הקובץ אינו זמין עוד אצל ספק הוואטסאפ.</p>;
  if (media.kind === 'image' || media.kind === 'sticker') return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block min-w-0" aria-label="פתח תמונה בגודל מלא">
      {/* Media is private, authenticated, and must not be optimized or cached by Next.js. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={media.label} loading="lazy" onError={() => setFailed(true)} className="max-h-80 max-w-full rounded-xl object-contain" />
    </a>
  );
  if (media.kind === 'audio') return <audio className="w-full max-w-[240px]" controls preload="none" src={url} onError={() => setFailed(true)} />;
  if (media.kind === 'video') return <video className="max-h-80 max-w-full rounded-xl" controls preload="metadata" src={url} onError={() => setFailed(true)} />;
  return <a href={url} className="min-h-11 rounded-xl border border-gray-300 px-3 py-3 text-sm underline break-all">{media.filename || media.label} · הורדה</a>;
}
