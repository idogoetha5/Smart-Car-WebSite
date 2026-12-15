import { isOfficeBooking, type AdminBooking } from "./admin-bookings";
import { BRANCHES } from "./branches";
import { formatLocationForDriver } from "./location-display";

export type Rental = AdminBooking & {
  start: string;
  end: string;
  updated_at: string;
  handoff: { agent: string; notified_at: string } | null;
};
const local = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jerusalem" });
export function israelDate(value: string) {
  return /^\d{4}-\d\d-\d\d$/.test(value)
    ? value
    : local.format(new Date(value));
}
export function shift(day: string, days: number) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function firstOf(day: string) {
  return day.slice(0, 7) + "-01";
}
export function weeksFor(day: string) {
  const first = firstOf(day);
  const start = shift(first, -new Date(first).getUTCDay());
  const last = shift(firstOf(shift(first, 32)), -1);
  return Array.from({ length: 6 }, (_, i) => shift(start, i * 7)).filter(
    (d) => d <= last,
  );
}
export function branchLabel(value?: string) {
  const branch = BRANCHES.find((b) =>
    [b.id, b.nameHe, b.nameEn, b.cityHe].includes(value?.trim() || ""),
  );
  return (
    branch?.nameHe.replace(/^סניף /, "") ||
    (value ? formatLocationForDriver(value) : "ללא סניף")
  );
}
export const vehicleName = (b: AdminBooking) =>
  [b.vehicle?.make, b.vehicle?.model].filter(Boolean).join(" ") ||
  "רכב טרם שויך";
export const eligible = (b: AdminBooking) =>
  isOfficeBooking(b) &&
  ["CONFIRMED", "ACTIVE"].includes(b.status.toUpperCase());
export const byStart = (a: Rental, b: Rental) =>
  a.start.localeCompare(b.start) ||
  (a.pickup_time || "").localeCompare(b.pickup_time || "") ||
  a.id.localeCompare(b.id);
export function outstanding(rows: Rental[], today: string) {
  return rows
    .filter((b) => eligible(b) && !b.handoff && b.end >= today)
    .sort(byStart);
}
export const shortDate = (day: string) =>
  day.slice(8, 10) + "/" + day.slice(5, 7);
export const time = (t?: string) => t?.slice(0, 5) || "";
export function weekLayout(rows: Rental[], start: string) {
  const days = Array.from({ length: 7 }, (_, i) => shift(start, i));
  const lanes: number[] = [];
  const segments = rows
    .filter((r) => r.end >= start && r.start <= days[6])
    .sort((a, b) => Number(!!a.handoff) - Number(!!b.handoff) || byStart(a, b))
    .map((r) => {
      const from = Math.max(0, days.indexOf(r.start)),
        to = r.end > days[6] ? 6 : days.indexOf(r.end);
      const mask = ((1 << (to - from + 1)) - 1) << from;
      let lane = lanes.findIndex((bits) => !(bits & mask));
      if (lane < 0) lane = lanes.length;
      lanes[lane] = (lanes[lane] || 0) | mask;
      return { r, from, to, lane };
    });
  return {
    days: days.map((day, i) => {
      const active = segments.filter((s) => s.from <= i && s.to >= i);
      return {
        day,
        total: active.length,
        extra: active.filter((s) => s.lane >= 3).length,
        pending: active.filter((s) => !s.r.handoff).length,
      };
    }),
    segments: segments.filter((s) => s.lane < 3),
  };
}
