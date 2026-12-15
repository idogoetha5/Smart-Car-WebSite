import { createAdminClient } from "@/lib/supabase/server";
import { eligible, israelDate, byStart, type Rental } from "./booking-calendar";
import type { AdminBooking } from "./admin-bookings";

type Row = AdminBooking & {
  updated_at: string;
  pickup_date: string;
  dropoff_date: string;
  booking_branch_updates: Rental["handoff"] | NonNullable<Rental["handoff"]>[];
};
export async function readCalendar(
  db: ReturnType<typeof createAdminClient>,
  from?: string,
) {
  const rows: Rental[] = [];
  let cursor = "";
  for (;;) {
    let q = db
      .from("bookings")
      .select(
        "id,updated_at,status,source,customer_name,pickup_date,dropoff_date,pickup_location,dropoff_location,pickup_time,return_time,total_price,vehicle:vehicles(make,model),booking_branch_updates(agent,notified_at)",
      )
      .in("status", ["CONFIRMED", "ACTIVE"])
      .order("id")
      .limit(500);
    if (from) q = q.gte("dropoff_date", from);
    if (cursor) q = q.gt("id", cursor);
    const { data, error } = await q.returns<Row[]>();
    if (error || !data) throw new Error("Booking calendar unavailable");
    if (!data.length) break;
    for (const { booking_branch_updates: ack, ...row } of data) {
      if (!eligible(row)) continue;
      rows.push({
        ...row,
        start: israelDate(row.pickup_date),
        end: israelDate(row.dropoff_date),
        handoff: Array.isArray(ack) ? (ack[0] ?? null) : ack,
      });
    }
    if (data.length < 500) break;
    cursor = data[data.length - 1].id;
  }
  return rows.sort(byStart);
}
