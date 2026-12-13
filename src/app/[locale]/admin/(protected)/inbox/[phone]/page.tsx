'use client';

import { useParams, useRouter } from 'next/navigation';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/swr';
import { WhatsAppThreadFeed, type ThreadMessage as Message, type ThreadPage } from '@/lib/whatsapp-thread-feed';
import { inboxDay, inboxDate, inboxTime } from '@/lib/whatsapp-inbox-format';
import { ArrowRight, Send, Paperclip, Search, X, FileText, Check, CheckCheck, Phone, ImagePlus, Smile } from 'lucide-react';
import WhatsAppConversationList from '@/components/admin/WhatsAppConversationList';
import WhatsAppTemplateComposer from '@/components/admin/WhatsAppTemplateComposer';
import WhatsAppVoiceRecorder from '@/components/admin/WhatsAppVoiceRecorder';
import { createClient } from '@/lib/supabase/client';
import { INBOX_FILE_ACCEPT, validateInboxUpload } from '@/lib/whatsapp-upload-types';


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
  const phone = params?.phone as string;
  return <InboxThread key={phone} phone={phone} />;
}
function InboxThread({ phone }: { phone: string }) {
  const params = useParams();
  const router = useRouter();
  const locale = (params?.locale as string) || 'he';
  const feed = useMemo(() => new WhatsAppThreadFeed(`/api/admin/whatsapp/conversations/${encodeURIComponent(phone ?? '')}`, fetcher<ThreadPage>), [phone]);
  const { data, error, isLoading, mutate } = useSWR(phone ? ['whatsapp-thread', phone] : null, () => feed.refresh(), { refreshInterval: 2500, revalidateOnFocus: true, revalidateOnReconnect: true });
  const messages = data?.messages ?? [];

  const [draftState, setDraftState] = useState({ phone, text: '' });
  const draft = draftState.phone === phone ? draftState.text : '';
  const setDraft = (text: string) => setDraftState({ phone, text });
  const [sending, setSending] = useState(false);
  const [stage, setStage] = useState('');
  const [attachmentState, setAttachment] = useState<{ phone: string; file: File; url: string } | null>(null);
  const attachment = attachmentState?.phone === phone ? attachmentState : null;
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const textInput = useRef<HTMLTextAreaElement>(null);
  const lastInbound = [...messages].reverse().find(message => message.source === 'customer_inbound');
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 60000); return () => window.clearInterval(timer); }, []);
  const serviceWindowOpen = !!lastInbound && clock - Date.parse(lastInbound.created_at) < 86400000;
  const [sendUncertain, setSendUncertain] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const { data: list } = useSWR<{ data: { phone: string; displayName?: string; escalated?: boolean }[] }>('/api/admin/whatsapp/conversations', fetcher, { refreshInterval: 2500 });
  const contact = list?.data.find(c => c.phone === phone);
  useEffect(() => { return () => { if (attachmentState?.url) URL.revokeObjectURL(attachmentState.url); }; }, [attachmentState]);
  function selectFile(file: File) {
    const spec = validateInboxUpload(file.type, file.size, file.name);
    if (!spec) { setActionError('סוג הקובץ או גודלו אינם נתמכים. תמונות JPG/PNG עד 5MB, שמע ווידאו עד 16MB ומסמכים עד 25MB.'); return; }
    setAttachment({ phone, file, url: URL.createObjectURL(file) }); setActionError(''); setSendUncertain(false);
  }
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
    const audioAttachment = !!attachment?.file.type.startsWith('audio/');
    const message = audioAttachment ? '' : draft.trim();
    if ((!message && !attachment) || sending || sendUncertain) return;
    setSending(true);
    setActionError('');
    let finalSendStarted = false;
    try {
      let mediaTicket: string | undefined;
      if (attachment) {
        setStage('מעלה קובץ…');
        const file = attachment.file;
        const result = await fetch(`/api/admin/whatsapp/conversations/${encodeURIComponent(phone)}/upload`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: file.type, size: file.size, filename: file.name }), signal: AbortSignal.timeout(15000) });
        const prepared = await result.json();
        if (!result.ok) { setActionError(prepared.error ?? 'הקובץ לא הועלה.'); return; }
        const { error: uploadError } = await createClient().storage.from(prepared.bucket).uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: file.type.split(';')[0] });
        if (uploadError) { setActionError('הקובץ לא הועלה. לא נשלחה הודעה.'); return; }
        mediaTicket = prepared.ticket;
      }
      setStage('שולח…'); finalSendStarted = true;
      const res = await fetch(`/api/admin/whatsapp/conversations/${encodeURIComponent(phone)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, ...(mediaTicket ? { mediaTicket } : {}) }),
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) {
        const failure = await res.json().catch(() => null) as { error?: string; code?: string } | null;
        if (failure?.code === 'delivery_uncertain' || res.status >= 500 && !failure?.code) setSendUncertain(true);
        setActionError(failure?.error ?? 'השליחה לא אושרה. הטיוטה נשמרה; יש לבדוק את השיחה לפני ניסיון נוסף.');
      } else {
        const sent = await res.json().catch(() => null);
        if (!audioAttachment) setDraft(''); setAttachment(null); setSendUncertain(false);
        if (typeof sent?.data?.messageId === 'string') {
          setDeliveryStatus(previous => ({ ...previous, [sent.data.messageId]: 'accepted' }));
          setDeliveryId(sent.data.messageId);
        }
        nearBottom.current = true;
        if (sent?.data?.historySynced === false) setActionError('השליחה אושרה, אך ההודעה עדיין לא מוצגת בשיחה. אין לשלוח שוב.');
        await mutate().catch(() => setActionError('הספק קיבל את ההודעה, אך לא הצלחנו לעדכן את ההיסטוריה. בדקו מסירה לפני ניסיון נוסף.'));
      }
    } catch {
      if (finalSendStarted) { setSendUncertain(true); setActionError('לא התקבל אישור מסירה. בדקו את השיחה לפני ניסיון נוסף.'); }
      else setActionError('העלאת הקובץ נכשלה. לא נשלחה הודעה.');
    } finally {
      setSending(false); setStage('');
    }
  };

  return (
    <div dir="rtl" className="grid grid-cols-[minmax(0,1fr)] w-full max-w-full min-w-0 overflow-hidden h-[calc(100dvh-8.75rem-env(safe-area-inset-bottom))] min-h-0 bg-[#edf3f0] md:h-dvh lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
      <aside className="hidden min-h-0 overflow-hidden border-e border-[#dce8e4] lg:block"><WhatsAppConversationList activePhone={phone} /></aside>
      <section className="flex min-h-0 min-w-0 flex-col bg-[#edf3f0]">
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-[#0D2B2B] text-white border-b px-3 py-3">
        <button
          type="button"
          onClick={() => router.push(`/${locale}/admin/inbox`)}
          aria-label="חזרה לרשימת השיחות"
          className="flex h-11 w-11 shrink-0 items-center justify-center -ms-1 rounded-lg hover:bg-white/10 lg:hidden"
        >
          <ArrowRight className="w-5 h-5" aria-hidden="true" />
        </button>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#2D5F5F] text-lg" aria-hidden="true">☎</span>
        <div className="min-w-0 flex-1"><h1 className="truncate font-bold text-white" dir="auto">{contact?.displayName || formatPhone(phone || '')}</h1><p className="truncate text-xs text-[#bcdbd2]" dir="auto">{contact?.escalated ? 'ממתין לטיפול נציג' : formatPhone(phone || '')}</p></div>
        <button type="button" onClick={() => { setSearchOpen(!searchOpen); setSearch(''); }} aria-label="חיפוש בשיחה" className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10"><Search className="size-5" /></button>
        <a href={`tel:+${phone}`} aria-label="התקשר ללקוח" className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10"><Phone className="size-5" /></a>
      </header>
      {searchOpen && <div className="flex items-center gap-2 border-b bg-white px-3 py-2"><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="חיפוש בהודעות שנטענו" aria-label="חיפוש בהודעות" className="min-h-11 min-w-0 flex-1 rounded-xl bg-[#edf3f0] px-3" /><button type="button" onClick={() => { setSearchOpen(false); setSearch(''); }} aria-label="סגור חיפוש" className="grid size-11 place-items-center"><X className="size-5" /></button></div>}

      <div ref={scrollRef} onScroll={() => {
        const scroll = scrollRef.current;
        if (scroll) nearBottom.current = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80;
      }} className="flex min-h-0 flex-1 overflow-y-auto px-3 py-4 flex-col gap-2 sm:px-6 lg:px-8" style={{ backgroundImage: "radial-gradient(#c7d7d0 0.7px, transparent 0.7px)", backgroundSize: "22px 22px" }}>
        {!isLoading && !error && messages.length === 0 && <div className="mx-auto my-auto max-w-sm rounded-2xl bg-white p-5 text-center shadow-sm"><h2 className="font-bold text-[#0D2B2B]">שיחה חדשה</h2><p className="mt-2 text-sm text-gray-600">אין הודעות קודמות עם המספר הזה. ניתן להתחיל פנייה באמצעות תבנית מאושרת.</p><button type="button" onClick={() => setTemplateOpen(true)} className="mt-4 min-h-11 rounded-xl bg-[#2D5F5F] px-4 text-sm font-bold text-white">בחר תבנית לפתיחת שיחה</button></div>}
        {isLoading && <p className="text-gray-500 text-sm">טוען...</p>}
        {error && <p role="alert" className="text-sm text-red-700">לא הצלחנו לעדכן את השיחה. ההודעות שכבר נטענו נשמרו.</p>}
        {data?.hasOlder && <button type="button" disabled={loadingOlder} onClick={loadOlder} className="min-h-11 rounded-xl border bg-white px-4 text-sm text-[#2D5F5F] disabled:opacity-50">{loadingOlder ? 'טוען הודעות קודמות…' : 'הודעות קודמות'}</button>}
        {messages.map((m, index) => { if (search && ![m.body, m.media?.label, m.media?.filename].join(' ').toLowerCase().includes(search.toLowerCase())) return null; return (
          <Fragment key={m.id}>
          {(index === 0 || inboxDay(messages[index - 1].created_at) !== inboxDay(m.created_at)) && <div className="sticky top-0 z-10 mx-auto my-2 rounded-full bg-white/95 px-3 py-1 text-xs font-medium text-[#2D5F5F] shadow-sm">{inboxDate(m.created_at)}</div>}
          <div key={m.id} className={`max-w-[88%] sm:max-w-[75%] lg:max-w-[65%] rounded-2xl px-3 py-2 flex flex-col shadow-sm ${BUBBLE_STYLE[m.source]}`}>
            <span className="text-[11px] text-gray-400 mb-0.5">{SOURCE_LABEL[m.source]}</span>
            {m.body && <p dir="auto" className="whitespace-pre-wrap break-words text-[15px] leading-relaxed"><MessageText text={m.body} /></p>}
            {m.media && <InboxAttachment message={m} phone={phone} />}
            {!m.media && m.body === '[הודעה לא טקסטואלית]' && <span className="text-xs text-gray-500">סוג ההודעה המקורי לא נשמר בעת הקליטה.</span>}
            <div className="mt-1 flex items-center gap-1 self-end text-[11px] text-[#647c77]" dir="ltr">
              <span>{inboxTime(m.created_at)}</span>
              {m.source === 'human_reply' && m.wa_message_id && <button type="button" onClick={() => void checkDelivery(m.wa_message_id!)} aria-label="בדוק סטטוס מסירה" title="בדוק סטטוס מסירה" className="min-h-8 min-w-8 grid place-items-center rounded-full hover:bg-white/60">
                {deliveryStatus[m.wa_message_id] === 'read' ? <CheckCheck className="size-4 text-sky-600" /> : deliveryStatus[m.wa_message_id] === 'delivered' ? <CheckCheck className="size-4" /> : deliveryStatus[m.wa_message_id] === 'failed' ? <span className="text-red-600">!</span> : deliveryStatus[m.wa_message_id] === 'sent' ? <Check className="size-4" /> : <span>·</span>}
              </button>}
            </div>
          </div>
          </Fragment>
        ); })}
      </div>

      <div
        className="sticky bottom-0 bg-white border-t border-[#dae6e2] px-3 py-3 flex flex-wrap items-end gap-1.5 sm:px-5"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        {!serviceWindowOpen && !isLoading && messages.length > 0 && <button type="button" onClick={() => setTemplateOpen(true)} className="basis-full rounded-xl bg-[#edf5f1] py-2 text-sm font-semibold text-[#2D5F5F]">שליחת תבנית מאושרת מחוץ לחלון השירות</button>}
        {actionError && <p role="alert" className="basis-full text-sm text-red-700">{actionError}</p>}
        {sendUncertain && <button type="button" onClick={() => { setSendUncertain(false); setAttachment(null); setDraft(''); }} className="basis-full text-sm text-[#2D5F5F] underline">בדקתי את השיחה — נקה טיוטה</button>}
        {attachment && <div className="basis-full flex items-center gap-3 rounded-2xl bg-[#edf5f1] p-3">
          {attachment.file.type.startsWith('image/') ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={attachment.url} alt="תצוגת הקובץ לפני שליחה" className="size-20 rounded-xl object-cover" />
          ) : attachment.file.type.startsWith('audio/') ? <audio controls src={attachment.url} className="min-w-0 max-w-[220px]" /> : attachment.file.type.startsWith('video/') ? <video controls src={attachment.url} className="max-h-24 max-w-36 rounded-xl" /> : <FileText className="size-9 shrink-0 text-[#2D5F5F]" />}
          <div className="min-w-0 flex-1 truncate text-sm">{attachment.file.name}<div className="text-xs text-gray-500">{Math.ceil(attachment.file.size / 1024)} KB</div></div>
          <button type="button" disabled={sending} onClick={() => setAttachment(null)} aria-label="הסר קובץ" className="grid size-11 place-items-center"><X className="size-5" /></button>
        </div>}
        {stage && <p role="status" className="basis-full text-xs font-semibold text-[#2D5F5F]">{stage}</p>}
        <input type="file" ref={fileInput} accept={INBOX_FILE_ACCEPT} className="hidden" onChange={e => { const picked = e.target.files?.[0]; if (picked) selectFile(picked); e.target.value = ''; }} />
        <input type="file" ref={imageInput} accept="image/jpeg,image/png" className="hidden" onChange={e => { const picked = e.target.files?.[0]; if (picked) selectFile(picked); e.target.value = ''; }} />
        <button type="button" disabled={sending || sendUncertain} onClick={() => fileInput.current?.click()} aria-label="צרף קובץ" className="grid size-11 shrink-0 place-items-center rounded-full text-[#2D5F5F] hover:bg-[#e6f0ec]"><Paperclip className="size-5" /></button>
        <button type="button" disabled={sending || sendUncertain} onClick={() => imageInput.current?.click()} aria-label="צרף תמונה" className="grid size-11 shrink-0 place-items-center rounded-full text-[#2D5F5F] hover:bg-[#e6f0ec]"><ImagePlus className="size-5" /></button>
        <button type="button" disabled={sending || sendUncertain || !!attachment?.file.type.startsWith('audio/')} onClick={() => setEmojiOpen(open => !open)} aria-label="בחירת אימוג׳י" aria-expanded={emojiOpen} className="grid size-11 shrink-0 place-items-center rounded-full text-[#2D5F5F] hover:bg-[#e6f0ec]"><Smile className="size-5" /></button>
        {emojiOpen && <div className="order-first flex basis-full flex-wrap gap-1 rounded-2xl border border-[#dce6e3] bg-[#f4f8f6] p-2" aria-label="בחירת אימוג׳י">
          {['😊','🙏','👍','❤️','✅','🙌','😀','😂','🙂','👋','😍','🤝','✨','🚗','📍','🎉','😅','😉','💚','🤗','🤔','👏','👌','💪'].map(emoji => <button key={emoji} type="button" className="grid size-11 place-items-center rounded-xl text-2xl hover:bg-white focus-visible:ring-2 focus-visible:ring-[#2D5F5F]" onClick={() => {
            const input = textInput.current;
            const start = input?.selectionStart ?? draft.length;
            const end = input?.selectionEnd ?? start;
            setDraft(draft.slice(0, start) + emoji + draft.slice(end));
            setEmojiOpen(false);
            requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start + emoji.length, start + emoji.length); });
          }}>{emoji}</button>)}
        </div>}
        <textarea
          ref={textInput}
          value={draft}
          disabled={sending || !!attachment?.file.type.startsWith('audio/')}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && (!window.matchMedia('(pointer: coarse)').matches || e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              handleSend();
            }
          }}
          rows={1}
          placeholder="הקלד תשובה..."
          className="min-h-11 min-w-0 flex-1 resize-none rounded-3xl border border-[#dce6e3] bg-[#f4f8f6] px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-[#2D5F5F] max-h-32" dir="auto"
        />
        {!attachment && <WhatsAppVoiceRecorder key={phone} disabled={sending || sendUncertain || !!draft.trim()} onFile={selectFile} onError={setActionError} />}
        <button
          type="button"
          onClick={handleSend}
          disabled={sending || sendUncertain || (!draft.trim() && !attachment)}
          aria-busy={sending}
          aria-label="שלח"
          className="flex items-center justify-center w-11 h-11 rounded-full bg-[#2D5F5F] text-white disabled:opacity-40 hover:bg-[#174747]"
        >
          <Send className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      </section>
      {templateOpen && <WhatsAppTemplateComposer phone={phone} onClose={() => setTemplateOpen(false)} onSent={(id, synced) => {
        setTemplateOpen(false); nearBottom.current = true;
        if (id) { setDeliveryStatus(previous => ({ ...previous, [id]: 'accepted' })); setDeliveryId(id); }
        if (!synced) setActionError('הספק קיבל את ההודעה אך היסטוריית השיחה עדיין לא התעדכנה. אין לשלוח שוב.');
        void mutate();
      }} />}
    </div>
  );
}

function InboxAttachment({ message, phone }: { message: Message; phone: string }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [compatibleUrl, setCompatibleUrl] = useState('');
  const [converting, setConverting] = useState(false);
  const [conversionFailed, setConversionFailed] = useState(false);
  const conversionRequest = useRef<AbortController | null>(null);
  const media = message.media!;
  const base = `/api/admin/whatsapp/conversations/${encodeURIComponent(phone)}?media=${message.id}`;
  const url = base + '&attempt=' + attempt;
  const downloadUrl = base + '&download=1';
  useEffect(() => () => { conversionRequest.current?.abort(); }, []);
  useEffect(() => () => { if (compatibleUrl) URL.revokeObjectURL(compatibleUrl); }, [compatibleUrl]);

  async function prepareCompatibleAudio() {
    const controller = new AbortController();
    conversionRequest.current?.abort();
    conversionRequest.current = controller;
    setConversionFailed(false);
    setConverting(true);
    try {
      const response = await fetch(base, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('Audio unavailable');
      const file = await response.blob();
      const { compatibleVoiceFile } = await import('@/lib/whatsapp-voice-playback');
      const wav = await compatibleVoiceFile(file);
      if (!controller.signal.aborted) {
        setCompatibleUrl(URL.createObjectURL(wav));
        setFailed(false);
      }
    } catch {
      if (!controller.signal.aborted) setConversionFailed(true);
    } finally {
      if (!controller.signal.aborted) setConverting(false);
    }
  }

  return <div className="min-w-0 max-w-full space-y-2">
    {failed ? <div className="rounded-xl bg-white/70 p-2 text-sm text-gray-600">
      <p>לא ניתן להציג כרגע את {media.label}. אפשר לנסות שוב או להוריד את הקובץ המקורי.</p>
      <button type="button" onClick={() => { setCompatibleUrl(''); setFailed(false); setAttempt(a => a + 1); setConversionFailed(false); }} className="mt-1 min-h-10 font-semibold text-[#2D5F5F] underline">נסה שוב</button>
      {media.kind === 'audio' && !compatibleUrl && <button type="button" disabled={converting} onClick={prepareCompatibleAudio} className="block min-h-10 font-semibold text-[#2D5F5F] underline disabled:opacity-50">{converting ? 'מכין שמע…' : 'נגן בפורמט תואם לטלפון'}</button>}
      {conversionFailed && <p>הדפדפן לא הצליח להכין שמע תואם. ניתן לנסות את הורדת המקור.</p>}
    </div> :
      (media.kind === 'image' || media.kind === 'sticker') ? <a href={url} target="_blank" rel="noopener noreferrer" className="block min-w-0" aria-label="פתח תמונה בגודל מלא">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={media.label} loading="lazy" onError={() => setFailed(true)} className="max-h-80 max-w-full rounded-xl object-contain" />
      </a> : media.kind === 'audio' ? <div className="min-w-0"><p className="mb-1 text-xs font-semibold text-[#2D5F5F]">הודעה קולית</p><audio key={compatibleUrl || url} className="w-full max-w-[240px]" controls preload="none" src={compatibleUrl || url} onError={() => setFailed(true)} /></div>
      : media.kind === 'video' ? <video key={url} className="max-h-80 max-w-full rounded-xl" controls preload="metadata" src={url} onError={() => setFailed(true)} /> : <p className="break-all text-sm font-medium">{media.filename || media.label}</p>}
    <a href={downloadUrl} target="_blank" rel="noopener noreferrer" download className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-[#c4dbd5] px-2 text-xs font-semibold text-[#2D5F5F]">הורדת {media.label}</a>
  </div>;
}

function MessageText({ text }: { text: string }) {
  return <>{text.split(/(https?:\/\/[^\s<>]+)/gu).map((part, index) => {
    try {
      const url = new URL(part);
      if (url.protocol === 'https:' || url.protocol === 'http:') return <a key={index} href={url.href} target="_blank" rel="noopener noreferrer" className="break-all text-[#176151] underline">{part}</a>;
    } catch { /* Normal message text. */ }
    return <Fragment key={index}>{part}</Fragment>;
  })}</>;
}
