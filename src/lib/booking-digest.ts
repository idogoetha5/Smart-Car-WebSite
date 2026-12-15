import {
  outstanding,
  shift,
  shortDate,
  branchLabel,
  vehicleName,
  time,
  type Rental,
} from "./booking-calendar";
import { numericOrderReference } from "./order-reference";
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const calendar = "https://www.smartcar.co.il/he/admin/bookings/calendar";
const table =
  'role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" dir="rtl"';
const monthDay = new Intl.DateTimeFormat("he-IL", {
  day: "numeric",
  month: "long",
  timeZone: "Asia/Jerusalem",
});
const weekday = new Intl.DateTimeFormat("he-IL", {
  weekday: "long",
  timeZone: "Asia/Jerusalem",
});
const dateFor = (day: string) => new Date(day + "T12:00:00Z");
const fullDate = (day: string) => shortDate(day) + "/" + day.slice(2, 4);
const instructions =
  "אחרי עדכון הסניף, סמן ביומן ״עדכנתי את הסניף״. כך ההזמנה לא תופיע בתזכורת הבאה.";

function rentalPoint(
  label: "איסוף" | "החזרה",
  date: string,
  hour: string,
  place: string,
) {
  const pickup = label === "איסוף";
  return `<td width="50%" valign="top" style="font-size:15px;color:#113d39;${pickup ? "padding-left:10px" : "border-right:1px solid #dbe7e4;padding-right:12px"}">
  <div style="font-weight:bold;font-size:13px;color:${pickup ? "#a8420f" : "#426660"}">${label}</div>
  <strong dir="auto" style="font-size:18px">${escape(date)}</strong><br>
  <span dir="auto" style="color:#48635f;font-variant-numeric:tabular-nums">${escape(hour)}</span>
  <div style="font-size:17px;font-weight:bold;margin-top:3px"><span dir="auto">${escape(place)}</span></div></td>`;
}

export function digestFor(rows: Rental[], today: string) {
  const pending = outstanding(rows, today);
  if (!pending.length) return null;
  const byDay = new Map<string, Rental[]>();
  for (const row of pending) {
    const group = byDay.get(row.start);
    if (group) group.push(row);
    else byDay.set(row.start, [row]);
  }
  const tomorrow = shift(today, 1);
  const count = pending.length === 1 ? "הזמנה אחת" : pending.length + " הזמנות";
  const subject = `עדכוני סניפים · ${count} לטיפול | SmartCar · ${shortDate(today)}`;
  const first = pending[0];
  const preview = `${vehicleName(first)} · איסוף ${fullDate(first.start)} · החזרה ${fullDate(first.end)}`;
  const text = [subject, "", "בוקר טוב, דניאל", instructions];
  let html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body dir="rtl" style="margin:0;background:#f2f6f5;font-family:Arial,sans-serif;color:#103a37">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escape(preview)}</div>
  <div dir="rtl" style="max-width:560px;margin:0 auto;padding:14px 10px 24px;text-align:right;font:16px/1.45 Arial,sans-serif;overflow-wrap:anywhere">
  <div style="background:#0c3432;padding:18px 20px 20px;border-radius:18px;color:white">
  <table ${table}><tr><td style="color:white;font:bold 20px Arial,sans-serif"><span dir="ltr">Smart<span style="color:#ffab76">Car</span></span></td>
  <td align="left" style="color:#d2ebe5;font-size:14px">סיכום בוקר · ${monthDay.format(dateFor(today))}</td></tr></table>
  <h1 style="margin:18px 0 3px;font-size:24px;line-height:1.3;color:white">בוקר טוב, דניאל</h1>
  <div style="color:#d8eee8"><b style="color:#ffb283">${count}</b> לעדכון הסניפים</div></div>`;
  for (const [day, items] of byDay) {
    const past = day < today;
    const badge = past
      ? "מועד האיסוף עבר"
      : day === today
        ? "היום"
        : day === tomorrow
          ? "מחר"
          : "";
    const date = weekday.format(dateFor(day));
    const heading = badge ? date : date + ", " + monthDay.format(dateFor(day));
    const href = calendar + "?day=" + encodeURIComponent(day);
    text.push("", [badge, heading].filter(Boolean).join(" · "));
    html += `<h2 style="margin:21px 4px 9px;color:#224c48;font-size:17px;line-height:1.65">${badge ? `<span style="display:inline-block;background:${past ? "#fce7e3;color:#923325" : "#ffebdb;color:#963909"};font-size:14px;padding:2px 10px;border-radius:8px;margin-left:6px">${badge}</span> ` : ""}${heading}</h2>
    <div style="border:1px solid #dbe6e3;background:white;border-radius:16px;padding:0 15px 14px">`;
    for (const r of items) {
      // Keep both columns in the same format when a rental crosses a year.
      const showYear = [r.start, r.end].some(
        (d) => d.slice(0, 4) !== today.slice(0, 4),
      );
      const rentalDate = (d: string) =>
        showYear ? fullDate(d) : monthDay.format(dateFor(d));
      const ref = numericOrderReference(r.id);
      const pickup = branchLabel(r.pickup_location);
      const dropoff = branchLabel(r.dropoff_location || r.pickup_location);
      const car = vehicleName(r);
      const start = time(r.pickup_time) || "לא צוינה שעה";
      const end = time(r.return_time) || "לא צוינה שעה";
      text.push(
        "",
        `${car} · #${ref}`,
        `איסוף · ${fullDate(r.start)} · ${start} · ${pickup}`,
        `החזרה · ${fullDate(r.end)} · ${end} · ${dropoff}`,
      );
      html += `<div style="padding:15px 0;${r === items[0] ? "" : "border-top:1px solid #dbe7e4"}">
      <table ${table} style="margin-bottom:12px"><tr>
      <td style="font-size:20px;line-height:1.25;color:#103a37;font-weight:bold;word-break:break-word"><span dir="auto">${escape(car)}</span></td>
      <td align="left" width="74" style="font-size:13px;color:#607671;font-variant-numeric:tabular-nums"><span dir="ltr">#${ref}</span></td></tr></table>
      <table ${table} style="table-layout:fixed"><tr>${rentalPoint("איסוף", rentalDate(r.start), start, pickup)}${rentalPoint("החזרה", rentalDate(r.end), end, dropoff)}</tr></table></div>`;
    }
    const action = "ליום האיסוף ביומן";
    text.push("", action, href);
    html += `<a href="${href}" aria-label="פתיחת ${escape(fullDate(day))} ביומן" style="display:block;text-align:center;text-decoration:none;font-weight:bold;font-size:16px;line-height:24px;padding:11px 4px;background:#10554e;color:white;border-radius:11px">${escape(action)} &nbsp;←</a></div>`;
  }
  html += `<p style="font-size:14px;line-height:1.6;color:#41645f;text-align:center;margin:18px 8px 0">${instructions}</p></div></body></html>`;
  return { subject, text: text.join("\n"), html };
}
