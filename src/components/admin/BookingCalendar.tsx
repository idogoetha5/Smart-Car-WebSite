"use client";
import { useEffect, useState, useRef, useMemo } from "react";
import useSWR from "swr";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  CheckCheck,
  Clock3,
  CalendarDays,
  MapPin,
  Undo2,
  BellRing,
  Check,
  CalendarCheck2,
} from "lucide-react";
import { fetcher } from "@/lib/swr";
import { numericOrderReference } from "@/lib/order-reference";
import { useToast } from "@/components/ui/AppToast";
import AdminSheet from "./AdminSheet";
import {
  branchLabel,
  vehicleName,
  firstOf,
  shift,
  weeksFor,
  weekLayout,
  shortDate,
  time,
  outstanding,
  type Rental,
} from "@/lib/booking-calendar";
import "./booking-calendar.css";

const endpoint = "/api/admin/booking-calendar";
const dateLabel = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("he-IL", {
    ...options,
    timeZone: "Asia/Jerusalem",
  });
const dayTitle = (day: string) =>
  dateLabel(day, { weekday: "long", day: "numeric", month: "long" });
type Feed = { rows: Rental[]; today: string; topic: string | null };
function initialDate() {
  if (typeof window === "undefined") return "";
  const value = new URLSearchParams(window.location.search).get("day") || "";
  return /^(19|20|21)\d\d-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    shift(value, 0) === value
    ? value
    : "";
}
export default function BookingCalendar() {
  const { locale } = useParams();
  const home = "/" + locale + "/admin/bookings";
  const { data, error, mutate } = useSWR<Feed>(endpoint, fetcher, {
    refreshInterval: 15000,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    dedupingInterval: 1000,
  });
  const [date, setDate] = useState(initialDate);
  const [weekOnly, setWeekOnly] = useState(
    () => Boolean(date) && window.innerWidth < 768,
  );
  const [branch, setBranch] = useState("");
  const [queue, setQueue] = useState(false);
  const [selected, setSelected] = useState<Rental | null>(null);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [live, setLive] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const agenda = useRef<HTMLElement>(null);
  const toast = useToast();
  const topic = data?.topic;
  useEffect(() => {
    let disposed = false,
      clear: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void mutate(), 150);
    };
    const connection = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine) refresh();
    };
    const visible = () => {
      if (!document.hidden) refresh();
    };
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    document.addEventListener("visibilitychange", visible);
    if (topic)
      void import("@/lib/supabase/client")
        .then(({ createClient }) => {
          if (disposed) return;
          const db = createClient();
          const channel = db
            .channel("calendar-" + topic)
            .on("broadcast", { event: "changed" }, refresh)
            .subscribe((state) => {
              if (disposed) return;
              setLive(state === "SUBSCRIBED");
              if (state === "SUBSCRIBED") refresh();
            });
          clear = () => {
            void db.removeChannel(channel);
          };
        })
        .catch(() => {
          if (!disposed) setLive(false);
        });
    return () => {
      disposed = true;
      clear?.();
      clearTimeout(timer);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [topic, mutate]);
  const today = data?.today || "";
  const day = date || today;
  const rows = useMemo(
    () =>
      data?.rows.filter(
        (b) => !branch || branchLabel(b.pickup_location) === branch,
      ) || [],
    [data, branch],
  );
  const tasks = useMemo(() => outstanding(rows, today), [rows, today]);
  const month = day.slice(0, 7);
  const weeks = useMemo(
    () =>
      month ? weeksFor(month + "-01").map((s) => weekLayout(rows, s)) : [],
    [month, rows],
  );
  const list = queue
    ? tasks
    : rows
        .filter((b) => b.start <= day && day <= b.end)
        .sort(
          (a, b) =>
            Number(!!a.handoff) - Number(!!b.handoff) ||
            Number(a.start !== day && a.end !== day) -
              Number(b.start !== day && b.end !== day),
        );
  const current = data?.rows.find((b) => b.id === selected?.id);
  const conflict =
    selected &&
    (current?.updated_at !== selected.updated_at ||
      current?.handoff?.notified_at !== selected.handoff?.notified_at);
  const stale = !!error || offline;
  function choose(d: string, reveal = false) {
    setDate(d);
    setQueue(false);
    if (reveal && window.innerWidth < 768) setWeekOnly(true);
    else if (reveal && window.innerWidth < 1120)
      requestAnimationFrame(() =>
        agenda.current?.scrollIntoView({
          block: "start",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        }),
      );
  }
  function move(n: number) {
    if (weekOnly) {
      choose(shift(day, 7 * n));
      return;
    }
    const target = firstOf(shift(firstOf(day), n > 0 ? 32 : -1));
    const next = rows.find(
      (r) =>
        r.end >= target && r.start <= shift(firstOf(shift(target, 32)), -1),
    );
    choose(
      target === firstOf(today)
        ? today
        : next && next.start > target
          ? next.start
          : target,
    );
  }
  async function save() {
    if (!selected || busy || conflict || stale) return;
    setBusy(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selected.id,
          version: selected.updated_at,
          action: selected.handoff ? "undo" : "mark",
          previous: selected.handoff?.notified_at ?? null,
        }),
      });
      if (!res.ok) {
        toast(
          res.status === 409
            ? "ההזמנה השתנתה. בדקו שוב לפני סימון."
            : "העדכון לא נשמר. נסו שוב.",
          false,
        );
      }
      const snapshot = await mutate();
      if (res.ok) {
        const updated = snapshot?.rows.find((r) => r.id === selected.id);
        if (
          updated &&
          updated.updated_at === selected.updated_at &&
          Boolean(updated.handoff) !== Boolean(selected.handoff)
        ) {
          setSelected(updated);
        } else {
          setSelected(null);
          toast("ההזמנה השתנתה. בדקו את הסימון ביומן.", false);
        }
      }
    } catch {
      toast("אין אישור שמירה. בדקו שוב לאחר החיבור.", false);
      void mutate();
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <div dir="rtl" className="p-8" role="status">
        {error ? (
          <button onClick={() => mutate()}>
            היומן לא נטען · לחצו לניסיון חוזר
          </button>
        ) : (
          "טוען את היומן…"
        )}
      </div>
    );
  const locations = Array.from(
    new Set(
      data.rows
        .map((b) => branchLabel(b.pickup_location))
        .concat(branch ? [branch] : []),
    ),
  );
  const displayedWeeks = weekOnly
    ? weeks.filter((w) => w.days.some((d) => d.day === day))
    : weeks;
  return (
    <main dir="rtl" className="scCal">
      <header>
        <Link href={home}>
          <ArrowRight size={18} />
          הזמנות
        </Link>
        <span className="scSync" data-live={!stale && live}>
          {stale
            ? "הנתונים לא עדכניים"
            : live
              ? "סנכרון חי"
              : "בדיקה כל 15 שניות"}
        </span>
      </header>
      {stale && (
        <button className="scWarn" role="alert" onClick={() => mutate()}>
          החיבור נקטע. המידע עלול להיות חסר · נסו שוב
        </button>
      )}
      <div className="scHeading">
        <h1>יומן הזמנות</h1>
        <label>
          <MapPin size={16} />
          <select
            value={branch}
            aria-label="סניף איסוף"
            onChange={(e) => setBranch(e.target.value)}
          >
            <option value="">כל הסניפים</option>
            {locations.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <ChevronDown size={16} />
        </label>
      </div>
      <div className="scViewBar">
        <div role="group" aria-label="תצוגת היומן" className="scSwitcher">
          <button
            aria-pressed={!weekOnly && !queue}
            onClick={() => {
              setWeekOnly(false);
              setQueue(false);
            }}
          >
            חודש
          </button>
          <button
            aria-pressed={weekOnly && !queue}
            onClick={() => {
              setWeekOnly(true);
              setQueue(false);
            }}
          >
            שבוע
          </button>
        </div>
        <button
          className="scTasks"
          aria-pressed={queue}
          aria-label={`עדכוני סניפים לטיפול: ${tasks.length}`}
          onClick={() => setQueue(!queue)}
        >
          <BellRing size={18} aria-hidden="true" />
          לטיפול <b>{tasks.length}</b>
        </button>
      </div>
      <div className="scBody" data-queue={queue} data-week={weekOnly}>
        <section className="scPlanner">
          <div className="scToolbar">
            <button
              aria-label={weekOnly ? "השבוע הקודם" : "החודש הקודם"}
              onClick={() => move(-1)}
            >
              <ChevronRight size={21} />
            </button>
            <h2 aria-live="polite">
              {dateLabel(day, { month: "long", year: "numeric" })}
            </h2>
            <button
              aria-label={weekOnly ? "השבוע הבא" : "החודש הבא"}
              onClick={() => move(1)}
            >
              <ChevronLeft size={21} />
            </button>
            <button className="scToday" onClick={() => choose(today)}>
              היום
            </button>
          </div>
          <div
            className="scMonth"
            onTouchStart={(e) => {
              const t = e.touches[0];
              touch.current =
                e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
            }}
            onTouchCancel={() => {
              touch.current = null;
            }}
            onTouchEnd={(e) => {
              const p = touch.current,
                t = e.changedTouches[0];
              touch.current = null;
              if (
                p &&
                Math.abs(t.clientX - p.x) >
                  Math.max(55, 2 * Math.abs(t.clientY - p.y))
              )
                move(t.clientX > p.x ? 1 : -1);
            }}
          >
            <div className="scWeekdays">
              {["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            {displayedWeeks.map(({ days, segments }) => (
              <div key={days[0].day} className="scWeek">
                {days.map((d) => (
                  <button
                    key={d.day}
                    aria-label={
                      dayTitle(d.day) +
                      ", " +
                      d.total +
                      " הזמנות, " +
                      d.pending +
                      " ללא תיעוד"
                    }
                    aria-pressed={day === d.day && !queue}
                    aria-current={today === d.day ? "date" : undefined}
                    data-other={!weekOnly && !d.day.startsWith(month)}
                    onClick={() => choose(d.day, true)}
                  >
                    <b>{Number(d.day.slice(-2))}</b>
                    {d.extra > 0 && <small dir="ltr">+{d.extra}</small>}
                  </button>
                ))}
                {segments.map(({ r, from, to, lane }) => (
                  <div
                    key={r.id}
                    aria-hidden
                    className="scSpan"
                    data-done={!!r.handoff}
                    data-head={r.start === days[from].day}
                    data-end={r.end === days[to].day}
                    style={{
                      gridColumn: from + 1 + " / " + (to + 2),
                      top: "calc(var(--base) + " + lane + " * var(--step))",
                    }}
                  >
                    <span>{vehicleName(r)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="scLegend">
            <span>
              <i />
              ללא תיעוד
            </span>
            <span>
              <i />
              הסניף עודכן
            </span>
            <span>
              <CalendarDays size={15} />
              {
                rows.filter((r) =>
                  weekOnly
                    ? r.start <= displayedWeeks[0].days[6].day &&
                      r.end >= displayedWeeks[0].days[0].day
                    : r.start.slice(0, 7) <= month &&
                      r.end.slice(0, 7) >= month,
                ).length
              }{" "}
              {weekOnly ? "השבוע" : "החודש"}
            </span>
          </div>
        </section>
        <section className="scAgenda" ref={agenda} aria-label="פירוט הזמנות">
          <button
            className="scQueue"
            aria-pressed={queue}
            onClick={() => {
              setQueue(!queue);
              if (!queue && window.innerWidth < 1120)
                requestAnimationFrame(() =>
                  agenda.current?.scrollIntoView({ block: "start" }),
                );
            }}
          >
            <BellRing size={19} />
            <strong>
              {queue ? "חזרה ליום שנבחר" : "עדכוני סניפים לטיפול"}
            </strong>
            <b>{tasks.length}</b>
            <ChevronLeft size={18} />
          </button>
          <div className="scAgendaTitle">
            <h2 aria-live="polite">
              {queue ? "עדכוני סניפים" : dayTitle(day)}
            </h2>
            <span>
              {list.length === 1 ? "הזמנה אחת" : list.length + " הזמנות"}
            </span>
          </div>
          {list.length === 0 ? (
            <div className="scEmpty">
              <CalendarCheck2 size={28} />
              {queue
                ? "אין כרגע עדכונים לטיפול"
                : "אין הזמנות מאושרות ביום הזה"}
              {!queue && rows.some((r) => r.start > day) && (
                <button
                  onClick={() =>
                    choose(rows.find((r) => r.start > day)!.start, true)
                  }
                >
                  להזמנה הבאה <ChevronLeft size={16} />
                </button>
              )}
            </div>
          ) : (
            <div className="scList">
              {list.map((r) => (
                <button
                  key={r.id}
                  className="scRow"
                  data-done={!!r.handoff}
                  onClick={() => setSelected(r)}
                >
                  <span className="scWhen">
                    <b dir="ltr">
                      {queue
                        ? shortDate(r.start)
                        : r.start === day
                          ? time(r.pickup_time) || "—"
                          : r.end === day
                            ? time(r.return_time) || "—"
                            : shortDate(r.end)}
                    </b>
                    {queue
                      ? time(r.pickup_time)
                      : r.start === day
                        ? "איסוף"
                        : r.end === day
                          ? "החזרה"
                          : "עד לתאריך"}
                  </span>
                  <span className="scWho">
                    <strong dir="auto">{vehicleName(r)}</strong>
                    <span>
                      {r.customer_name || "לקוח"} ·{" "}
                      {branchLabel(
                        !queue && r.end === day && r.start !== day
                          ? r.dropoff_location || r.pickup_location
                          : r.pickup_location,
                      )}
                    </span>
                    <span className="scState">
                      {r.handoff ? (
                        <>
                          <CheckCheck size={15} />
                          הסניף עודכן
                        </>
                      ) : (
                        <>
                          <Clock3 size={14} />
                          טרם תועד עדכון
                        </>
                      )}
                    </span>
                  </span>
                  <ChevronLeft size={17} />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
      <AdminSheet
        key={selected?.id || "none"}
        busy={busy}
        open={!!selected}
        onClose={() => setSelected(null)}
        title={"הזמנה #" + numericOrderReference(selected?.id || "")}
        description={selected ? vehicleName(selected) : ""}
        footer={
          selected && (
            <div className="scHandoff" data-marked={!!selected.handoff}>
              <button
                className="scSave"
                disabled={!!conflict || busy || stale}
                onClick={save}
              >
                {selected.handoff ? <Undo2 size={19} /> : <Check size={19} />}
                {busy
                  ? "שומר…"
                  : selected.handoff
                    ? "ביטול סימון"
                    : "עדכנתי את הסניף"}
              </button>
              {selected.handoff && (
                <button
                  className="scSave"
                  disabled={busy}
                  onClick={() => setSelected(null)}
                >
                  סיום
                </button>
              )}
            </div>
          )
        }
      >
        {selected && (
          <div className="scDetails">
            <h3>
              {selected.customer_name}{" "}
              {selected.total_price != null && (
                <bdi>
                  ₪{Number(selected.total_price).toLocaleString("he-IL")}
                </bdi>
              )}
            </h3>
            {[
              [selected.start, selected.pickup_time, selected.pickup_location],
              [selected.end, selected.return_time, selected.dropoff_location],
            ].map(([d, t, l], i) => (
              <div key={i}>
                <b>
                  {i ? "החזרה" : "איסוף"} · {branchLabel(l)}
                </b>
                <span>
                  {dayTitle(d!)} {d!.slice(0, 4)} ·{" "}
                  <bdi>{time(t) || "לא צוינה שעה"}</bdi>
                </span>
              </div>
            ))}
            <Link href={home + "?booking=" + encodeURIComponent(selected.id)}>
              פרטי הזמנה ויצירת קשר <ChevronLeft size={16} />
            </Link>
            {conflict && !busy ? (
              <p role="alert">ההזמנה השתנתה. סגרו ופתחו אותה שוב.</p>
            ) : (
              <p
                role="status"
                className="scConfirmation"
                data-marked={!!selected.handoff}
              >
                {selected.handoff ? (
                  <>
                    <strong>
                      <CheckCheck size={20} />
                      הסניף עודכן
                    </strong>
                    <span>
                      {new Date(selected.handoff.notified_at).toLocaleString(
                        "he-IL",
                        {
                          timeZone: "Asia/Jerusalem",
                          dateStyle: "short",
                          timeStyle: "short",
                        },
                      )}{" "}
                      · הוסר מהתזכורת במייל
                    </span>
                  </>
                ) : (
                  "הסימון מפסיק את התזכורת במייל. הוא לא שולח הודעה לסניף."
                )}
              </p>
            )}
          </div>
        )}
      </AdminSheet>
    </main>
  );
}
