'use client';
import { useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/swr';
import { renderInboxTemplate, type InboxTemplate } from '@/lib/whatsapp-new-chat';
import { X, Send } from 'lucide-react';

export default function WhatsAppTemplateComposer({ phone, onClose, onSent }: { phone: string; onClose: () => void; onSent: (id: string | null, synced: boolean) => void }) {
  const url = '/api/admin/whatsapp/conversations/' + encodeURIComponent(phone) + '/templates';
  const { data, error, isLoading } = useSWR<{ data: InboxTemplate[] }>(url, fetcher, { revalidateOnFocus: false, shouldRetryOnError: false });
  const [selection, setSelection] = useState('');
  const [values, setValues] = useState<string[]>([]);
  const [permission, setPermission] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const templates = data?.data ?? [];
  const template = templates.find(t => t.name + '/' + t.language === selection);
  async function send() {
    if (!template || !permission || sending || uncertain || values.some(value => !value.trim())) return;
    setSending(true); setFailure('');
    try {
      const res = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ name:template.name, language:template.language, values, permission:true }), signal:AbortSignal.timeout(60000) });
      const json = await res.json();
      if (!res.ok) { setFailure(json.error ?? 'השליחה לא אושרה.'); if (json.code === 'delivery_uncertain') setUncertain(true); return; }
      onSent(json.data?.messageId ?? null, json.data?.historySynced !== false);
    } catch { setFailure('לא התקבל אישור שליחה. בדקו את השיחה לפני ניסיון נוסף.'); setUncertain(true); }
    finally { setSending(false); }
  }
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="template-head">
    <section className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl" dir="rtl">
      <div className="flex items-center justify-between gap-2"><h2 id="template-head" className="text-lg font-bold text-[#0D2B2B]">פתיחת פנייה ללקוח</h2><button type="button" disabled={sending} onClick={onClose} aria-label="סגור" className="grid size-11 place-items-center rounded-full bg-gray-100"><X className="size-5" /></button></div>
      <p className="mt-2 text-sm leading-6 text-gray-600">WhatsApp דורש תבנית מאושרת כדי לפנות ללקוח מחוץ לחלון השירות. השליחה עשויה להיות כרוכה בחיוב הספק.</p>
      {isLoading && <p className="my-4 text-sm">טוען תבניות מאושרות…</p>}
      {error && <p role="alert" className="my-4 text-sm text-red-700">לא ניתן לטעון תבניות כרגע.</p>}
      {!isLoading && !error && templates.length === 0 && <p className="my-4 rounded-xl bg-amber-50 p-3 text-sm">אין כרגע תבנית שירות טקסטואלית נתמכת ומאושרת. ניתן לפתוח את השיחה מהוואטסאפ העסקי בטלפון.</p>}
      {!!templates.length && <>
        <label className="mt-4 block text-sm font-semibold">בחר תבנית</label>
        <select value={selection} onChange={event => { const t=templates.find(item=>item.name+'/'+item.language===event.target.value); setSelection(event.target.value); setValues(Array(t?.parameterCount??0).fill('')); setPermission(false); }} className="mt-1 min-h-11 w-full rounded-xl border border-gray-300 p-2 text-base"><option value="">בחירת תבנית</option>{templates.map(t=><option key={t.name+'/'+t.language} value={t.name+'/'+t.language}>{t.name} · {t.language}</option>)}</select>
        {template && <>
          {values.map((value,i)=><label key={i} className="mt-3 block text-sm font-medium">ערך {i+1}<input value={value} maxLength={256} onChange={event=>setValues(previous=>previous.map((item,j)=>j===i?event.target.value:item))} className="mt-1 min-h-11 w-full rounded-xl border p-2 text-base" /></label>)}
          <div className="mt-4 whitespace-pre-wrap break-words rounded-2xl bg-[#dceee5] p-3 text-sm leading-6" dir="auto">{renderInboxTemplate(template, values)}</div>
          <label className="mt-4 flex items-start gap-2 text-sm text-gray-700"><input type="checkbox" checked={permission} onChange={event=>setPermission(event.target.checked)} className="mt-1 size-4" />יש הסכמה של הלקוח לקבל את הפנייה העסקית הזאת.</label>
          <button type="button" onClick={send} disabled={sending||uncertain||!permission||values.some(v=>!v.trim())} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2D5F5F] font-bold text-white disabled:opacity-40"><Send className="size-4" />{sending?'שולח…':'שלח תבנית'}</button>
        </>}
      </>}
      {failure && <p role="alert" className="mt-3 text-sm text-red-700">{failure}</p>}
      <a href={'https://wa.me/'+phone} target="_blank" rel="noopener noreferrer" className="mt-4 block rounded-xl border border-[#2D5F5F] p-3 text-center text-sm font-bold text-[#2D5F5F]">פתח בוואטסאפ במכשיר המחובר למספר העסקי</a>
    </section>
  </div>;
}
