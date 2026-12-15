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
export function digestFor(rows: Rental[], today: string) {
  const pending = outstanding(rows, today);
  if (!pending.length) return null;
  const later = shift(today, 7);
  const groups = [
    ["מועד האיסוף עבר · נדרשת בדיקה", pending.filter((b) => b.start < today)],
    [
      "בשבעת הימים הקרובים",
      pending.filter((b) => b.start >= today && b.start < later),
    ],
    ["בהמשך · טרם תועד עדכון", pending.filter((b) => b.start >= later)],
  ] as const;
  const subject =
    "SmartCar | עדכוני סניפים ל־" +
    shortDate(today) +
    " · " +
    pending.length +
    " לטיפול";
  const text = [subject];
  const fullDay = (day: string) =>
    new Date(day + "T12:00:00Z").toLocaleDateString("he-IL", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jerusalem",
    });
  const bookingCount =
    pending.length === 1
      ? "הזמנה אחת מחכה לעדכון סניף"
      : pending.length + " הזמנות מחכות לעדכון סניף";
  const table =
    'role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" dir="rtl"';
  let html = `<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"></head>
  <body style="margin:0;background:#f3f7f6;color:#0d2b2b;font-family:Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden">${bookingCount} · ${fullDay(today)}</div>
  <div dir="rtl" style="max-width:560px;padding:16px 12px;margin:auto;text-align:right;line-height:1.5">
  <div style="padding:20px;background:#0d3431;border-radius:20px;color:#fff">
  <table ${table}><tr><td style="font-size:21px;font-weight:800;color:#fff"><span dir="ltr">Smart<span style="color:#ffab78">Car</span></span></td><td align="left" style="color:#c7e5dd;font-size:13px">${fullDay(today)}</td></tr></table>
  <h1 style="font-size:24px;line-height:1.3;margin:24px 0 4px">בוקר טוב, דניאל</h1>
  <div style="font-size:17px;color:#d9f1ea">${bookingCount}</div></div>`;
  for (const [label, items] of groups) {
    if (!items.length) continue;
    text.push("", label);
    html +=
      '<h2 style="font-size:17px;color:#295b58;margin:23px 5px 10px">' +
      label +
      "</h2>";
    for (const r of items) {
      const ref = numericOrderReference(r.id);
      const pickup = branchLabel(r.pickup_location),
        dropoff = branchLabel(r.dropoff_location || r.pickup_location);
      const car = vehicleName(r);
      const href = calendar + "?day=" + r.start;
      const dateText = (d: string, t?: string) =>
        shortDate(d) + "/" + d.slice(2, 4) + " · " + (time(t) || "ללא שעה");
      const start = dateText(r.start, r.pickup_time),
        end = dateText(r.end, r.return_time);
      text.push(
        "#" + ref + " · " + car,
        "איסוף " + pickup + " " + start,
        "החזרה " + dropoff + " " + end,
        href,
      );
      html += `<div style="background:white;border-radius:18px;border:1px solid #dce8e5;margin-bottom:12px;padding:17px">
      <table ${table}><tr><td style="font-size:21px;font-weight:bold;color:#103c38">${escape(pickup)}</td>
      <td align="left" style="color:#627a75;font-size:14px"><span dir="ltr">#${ref}</span></td></tr></table>
      <div style="color:#355452;font-size:16px;margin:2px 0 14px"><span dir="auto">${escape(car)}</span></div>
      <table ${table} style="table-layout:fixed;border-top:1px solid #e3eeeb">
      <tr><td style="padding:12px 0 2px;color:#a23e0e;font-size:14px;font-weight:bold">איסוף</td><td style="padding:12px 10px 2px 0;color:#49645e;font-size:14px">החזרה</td></tr>
      <tr><td style="font-size:20px;color:#143b37;font-weight:bold">${escape(time(r.pickup_time) || "—")}</td><td style="font-size:20px;color:#143b37;font-weight:bold;padding-right:10px">${escape(time(r.return_time) || "—")}</td></tr>
      <tr><td style="color:#41605c;font-size:14px;vertical-align:top">${shortDate(r.start)}/${r.start.slice(2, 4)}</td><td style="color:#41605c;font-size:14px;padding-right:10px">${shortDate(r.end)}/${r.end.slice(2, 4)}${dropoff !== pickup ? " · " + escape(dropoff) : ""}</td></tr></table>
      <a href="${href}" style="display:block;border-radius:12px;text-align:center;padding:13px 5px;margin-top:17px;background:#e4f3ee;color:#12534a;text-decoration:none;font-size:16px;font-weight:bold">פתיחת היום ביומן ←</a></div>`;
    }
  }
  html +=
    '<p style="font-size:14px;color:#506e69;text-align:center;padding:4px 12px">אחרי עדכון הסניף סמנו ביומן ״עדכנתי את הסניף״ כדי להפסיק את התזכורת להזמנה.</p></div></body></html>';
  return { subject, text: text.join("\\n"), html };
}
