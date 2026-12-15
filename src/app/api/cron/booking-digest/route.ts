import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/server";
import { israelToday, israelDayRange } from "@/lib/israel-day";
import { OFFICE_EMAIL } from "@/lib/constants";
import { readCalendar } from "@/lib/booking-calendar-server";
import { digestFor } from "@/lib/booking-digest";

export const maxDuration = 30;
export async function POST(req: Request) {
  const auth = req.headers.get("authorization") || "";
  const fail = (status: number) => Response.json({ ok: false }, { status });
  if (!/^Bearer [0-9a-f-]{36}$/.test(auth)) return fail(401);
  const db = createAdminClient();
  const { data, error } = await db
    .from("booking_calendar_config")
    .select("singleton")
    .eq("dispatch_id", auth.slice(7))
    .single();
  if (error || !data) return fail(401);
  const day = israelToday();
  const clock = new Date().toLocaleTimeString("en-GB", {
    timeZone: "Asia/Jerusalem",
    hour: "2-digit",
    minute: "2-digit",
  });
  if (clock < "08:30" || clock >= "09:00") return fail(403);
  const done = await db
    .from("booking_digest_runs")
    .select("day")
    .eq("day", day)
    .maybeSingle();
  if (done.error) return fail(503);
  if (done.data) return Response.json({ ok: true });
  try {
    const rows = await readCalendar(db, israelDayRange(day).startISO);
    const message = digestFor(rows, day);
    if (message) {
      if (!process.env.RESEND_API_KEY) return fail(503);
      const result = await new Resend(process.env.RESEND_API_KEY).emails.send(
        {
          from: `SmartCar <${OFFICE_EMAIL}>`,
          to: OFFICE_EMAIL,
          ...message,
        },
        { idempotencyKey: "branch-digest-" + day },
      );
      if (result.error || !result.data?.id) throw new Error("Send failed");
    }
    const log = await db.from("booking_digest_runs").insert({ day });
    if (log.error && log.error.code !== "23505") throw new Error("Log failed");
    return Response.json({ ok: true });
  } catch {
    console.error("[booking-digest] morning dispatch failed", day);
    return fail(503);
  }
}
