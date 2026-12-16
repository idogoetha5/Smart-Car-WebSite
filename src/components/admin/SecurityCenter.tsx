'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, Clock3, Monitor, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import type { Activity, overview } from '@/lib/office-security';

type Snapshot = Awaited<ReturnType<typeof overview>>;
const endpoint = '/api/admin/security';
const date = new Intl.DateTimeFormat('he-IL', {
  timeZone: 'Asia/Jerusalem',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const role = (key: string) => (key === 'admin' ? 'ניהול' : 'וואטסאפ');
function EventRow({ row }: { row: Activity }) {
  return (
    <li className="flex items-start gap-3 border-t border-[#e4eeeb] py-3 first:border-0">
      <span
        className={'mt-2 size-2 shrink-0 rounded-full ' + (row.alert ? 'bg-[#de7737]' : 'bg-[#398f82]')}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <strong className="text-[15px]">
            {row.action}{' '}
            {row.reference && (
              <bdi dir="ltr" className="font-normal text-[#436661]">
                #{row.reference}
              </bdi>
            )}
          </strong>
          <time dir="ltr" className="text-[13px] tabular-nums text-[#496660]">
            {date.format(row.at)}
          </time>
        </div>
        <p className="mt-1 text-[13px] text-[#4b6663]">
          {role(row.role)} · <bdi>{row.device}</bdi>
        </p>
      </div>
    </li>
  );
}

export default function SecurityCenter() {
  const [state, setState] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [notice, setNotice] = useState('');
  const [count, setCount] = useState(12);
  const request = useRef(0);
  const load = useCallback(async () => {
    const n = ++request.current;
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data: Snapshot = await response.json();
      if (n === request.current) {
        setState(data);
        setError('');
      }
    } catch {
      if (n === request.current) setError('לא ניתן לעדכן כרגע. יש לרענן את הנתונים.');
    }
  }, []);
  const invalidate = useCallback(() => { request.current += 1 }, []);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void load();
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      invalidate();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load, invalidate]);
  async function edit(body: { action: 'revoke'; id: string } | { action: 'read'; ids: string[] }) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error();
      setConfirm('');
      setNotice(body.action === 'read' ? 'ההתראות סומנו כנקראו' : 'החיבור נותק');
      window.dispatchEvent(new Event('office-security-change'));
      await load();
    } catch {
      setError('לא הצלחנו לאשר שהפעולה הושלמה. יש לרענן ולבדוק שוב.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div dir="rtl" className="mx-auto max-w-3xl space-y-4 p-3 text-[#113a37] sm:p-7">
      <header className="rounded-3xl bg-[#103633] p-5 text-white sm:p-7">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#bde9de]">
            <ShieldCheck className="size-5" />
            SmartCar
          </div>
          <button
            aria-label="רענון נתונים"
            onClick={() => void load()}
            className="grid size-11 place-items-center rounded-full bg-white/10"
          >
            <RefreshCw className="size-4" />
          </button>
        </div>
        <h1 className="text-2xl font-bold">אבטחה ומכשירים</h1>
        <p className="mt-1 text-sm leading-6 text-[#d5ebe7]">
          החיבורים שלכם ופעולות אחרונות לפי שעון ישראל
        </p>
      </header>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-900">
          {error}
        </p>
      )}
      <div role="status" className="empty:hidden">
        {notice || (!state && !error ? 'טוען נתונים…' : '')}
      </div>
      {state && (
        <>
          <section
            className={
              'rounded-2xl border px-4 py-3 ' +
              (state.alerts.length ? 'border-orange-200 bg-orange-50' : 'border-[#c2e7df] bg-[#e9f8f3]')
            }
          >
            {state.alerts.length ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <h2 className="flex items-center gap-2 font-bold">
                    <Bell className="size-5" />
                    התראות חדשות ({state.alerts.length})
                  </h2>
                  <button
                    disabled={busy}
                    onClick={() => void edit({ action: 'read', ids: state.alerts.map((a) => a.id) })}
                    className="min-h-11 px-1 text-sm font-semibold underline"
                  >
                    סימון כנקראו
                  </button>
                </div>
                <ul className="max-h-80 overflow-auto">
                  {state.alerts.map((a) => (
                    <EventRow key={a.id} row={a} />
                  ))}
                </ul>
              </>
            ) : (
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <Check className="size-5" />
                אין התראות חדשות
              </h2>
            )}
          </section>
          <section className="rounded-2xl border border-[#d7e6e3] bg-white p-4 sm:p-5">
            <h2 className="text-lg font-bold">חיבורים פעילים ({state.devices.length})</h2>
            <p className="mb-2 text-sm leading-6 text-[#4b6663]">
              לכל חיבור קוד קצר. אם מכשיר אבד, נתקו את כל החיבורים שלו, כולל וואטסאפ.
            </p>
            {state.devices.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center gap-3 border-t border-[#e4eeeb] py-4 last:pb-0"
              >
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#ecf6f3]">
                  {/iPhone|iPad|Android/.test(d.label) ? (
                    <Smartphone className="size-5" />
                  ) : (
                    <Monitor className="size-5" />
                  )}
                </div>
                <div className="min-w-[155px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <bdi className="font-bold">{d.label}</bdi>
                    {d.current && (
                      <span className="rounded-full bg-[#dcf5eb] px-2 py-1 text-xs font-bold text-[#176051]">
                        החיבור הנוכחי
                      </span>
                    )}
                  </div>
                  <p className="my-1 text-sm text-[#45645e]">
                    {role(d.role)} · <bdi dir="ltr">{d.id.slice(0, 5).toUpperCase()}</bdi>
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] tabular-nums text-[#45645e]">
                    <span>
                      כניסה <bdi dir="ltr">{date.format(d.started * 1000)}</bdi>
                    </span>
                    <span>
                      פעילות <bdi dir="ltr">{date.format(d.last)}</bdi>
                    </span>
                  </div>
                </div>
                {!d.current &&
                  (confirm === d.id ? (
                    <div className="flex w-full flex-wrap items-center gap-3 rounded-xl bg-[#fff4ec] p-2 text-sm">
                      <span className="flex-1">לנתק את החיבור הזה?</span>
                      <button
                        disabled={busy}
                        onClick={() => void edit({ action: 'revoke', id: d.id })}
                        className="min-h-11 rounded-xl bg-[#97341f] px-4 font-bold text-white"
                      >
                        ניתוק
                      </button>
                      <button onClick={() => setConfirm('')} className="min-h-11 px-2">
                        ביטול
                      </button>
                    </div>
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() => setConfirm(d.id)}
                      className="ms-auto min-h-11 rounded-xl border border-red-100 px-3 text-sm font-bold text-[#993a28]"
                    >
                      ניתוק מרחוק
                    </button>
                  ))}
              </div>
            ))}
          </section>
          <section className="rounded-2xl border border-[#d7e6e3] bg-white p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Clock3 className="size-5" />
              יומן פעילות
            </h2>
            <p className="mt-1 text-sm text-[#4b6663]">עד 300 פעולות ב־30 הימים האחרונים</p>
            {!state.history.length && <p className="pt-4 text-sm">עדיין אין פעולות מתועדות</p>}
            <ul>
              {state.history.slice(0, count).map((a) => (
                <EventRow key={a.id} row={a} />
              ))}
            </ul>
            {state.history.length > count && (
              <button
                className="min-h-12 w-full rounded-xl bg-[#e6f4f0] font-bold"
                onClick={() => setCount((n) => n + 20)}
              >
                הצגת פעולות נוספות
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
