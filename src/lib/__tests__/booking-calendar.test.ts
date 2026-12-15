import { it, expect, describe, vi } from "vitest";
import { digestFor } from "../booking-digest";
import {
  outstanding,
  weekLayout,
  weeksFor,
  shift,
  israelDate,
  type Rental,
} from "../booking-calendar";
import { readCalendar } from "../booking-calendar-server";

const today = "2026-12-15";
const rental = (
  id: string,
  start = "2026-12-27",
  end = "2026-12-31",
): Rental => ({
  id,
  start,
  end,
  status: "CONFIRMED",
  updated_at: today,
  handoff: null,
  pickup_location: "jerusalem",
  dropoff_location: "telaviv",
  vehicle: { model: "Q5" },
});
const done = {
  ...rental("marked"),
  handoff: { agent: "Daniel", notified_at: today },
};
describe("office booking calendar", () => {
  it("includes future approvals immediately, ignores undecided, cancelled, operational and expired rows", () => {
    const future = rental("future", "2027-01-29", "2027-01-30");
    const rows = [
      future,
      rental("current", "2026-12-13", today),
      done,
      rental("past", "2026-12-12", "2026-12-14"),
      ...[
        "REJECTED",
        "CANCELLED",
        "PENDING",
        "COMPLETED",
        "CANCELLED_BY_CUSTOMER",
      ].map((status) => ({ ...rental(status), status })),
      ...["phone", "driver"].map((source) => ({ ...rental(source), source })),
    ];
    expect(outstanding(rows, today).map((r) => r.id)).toEqual([
      "current",
      "future",
    ]);
    expect(digestFor(rows.slice(2), today)).toBeNull();
    expect(digestFor([done], today)).toBeNull();
    expect(digestFor([{ ...done, handoff: null }], today)).toBeTruthy();
  });
  it("keeps the complete overlapping list on each day including return", () => {
    const rows = [
      rental("airport", "2026-12-23", "2026-12-30"),
      rental("jerusalem"),
    ];
    const week = weekLayout(rows, "2026-12-27");
    expect(week.days.map((d) => d.total)).toEqual([2, 2, 2, 2, 1, 0, 0]);
    expect(week.segments.map((s) => s.lane)).toEqual([0, 1]);
    const crowded = weekLayout(
      Array.from({ length: 24 }, (_, i) => rental(String(i))),
      "2026-12-27",
    );
    expect(crowded.days[1]).toMatchObject({
      total: 24,
      extra: 21,
      pending: 24,
    });
    expect(crowded.segments.length).toBe(3);
  });
  it("handles civil days, six-week grids, leap years, DST and a new year", () => {
    expect(weeksFor("2026-08-01")).toHaveLength(6);
    expect(shift("2028-02-28", 1)).toBe("2028-02-29");
    expect(israelDate("2026-07-01T21:30:00Z")).toBe("2026-07-02");
    expect(israelDate("2026-12-31T22:15:00Z")).toBe("2027-01-01");
    expect(
      weekLayout([rental("long", "2026-12-30", "2027-01-04")], "2027-01-03")
        .days[1].total,
    ).toBe(1);
  });
  it("escapes the email and links to the right day, without exposing customer info", () => {
    const b = {
      ...rental("b"),
      vehicle: { model: "<script>alert()</script>" },
      customer_name: "private name",
    };
    const msg = digestFor([done, b], today)!;
    expect(msg.html).toContain("&lt;script&gt;");
    expect(msg.html).not.toContain("private name");
    expect(msg.text).not.toContain("Q5");
    expect(msg.html).toContain("calendar?day=2026-12-27");
    expect(msg.html).toContain("ירושלים");
  });
  it("shows each car's own dates and branches with one calendar link per pickup day", () => {
    const early = {
      ...rental("one", today, "2026-12-18"),
      pickup_time: "09:00:00",
      return_time: "12:30:00",
      vehicle: { model: "Sienna" },
    };
    const late = {
      ...rental("two", today, "2027-01-01"),
      pickup_location: "herzliya",
      dropoff_location: "airport",
      pickup_time: "15:30:00",
      vehicle: { model: "Carnival" },
    };
    const msg = digestFor(
      [late, done, early, rental("next", "2026-12-16", "2026-12-20")],
      today,
    )!;
    const { html, text } = msg;
    expect(msg.subject).toContain("3 הזמנות לטיפול");
    expect(html.match(/calendar\?day=2026-12-15/g)).toHaveLength(1);
    expect(html).toContain("calendar?day=2026-12-16");
    expect(html).toContain("מחר");
    const content = html.slice(html.indexOf("<h1")).replaceAll("\n", " ");
    const first = content.slice(
      content.indexOf("Sienna"),
      content.indexOf("Carnival"),
    );
    const second = content.slice(
      content.indexOf("Carnival"),
      content.indexOf("calendar?day="),
    );
    expect(first).toMatch(
      /15\/12\/26.*ירושלים.*09:00.*18\/12\/26.*תל אביב.*12:30/,
    );
    expect(second).toMatch(
      /15\/12\/26.*הרצליה.*15:30.*01\/01\/27.*נתב.*לא צוינה שעה/,
    );
    expect(text).toContain("Sienna · #");
    expect(text).toContain("\nהחזרה · 01/01/27");
    expect(text).not.toContain("\\n");
    expect(text.indexOf("Sienna")).toBeLessThan(text.indexOf("Carnival"));
  });
  it("paginates past 1000 and rejects partial responses", async () => {
    const rows = Array.from({ length: 1204 }, (_, i) => ({
      ...rental(String(10000 + i)),
      pickup_date: today,
      dropoff_date: today,
      booking_branch_updates: null,
    }));
    let start = 0;
    const chain = {
      from: vi.fn(() => chain),
      select: () => chain,
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      gt: (_: string, id: string) => {
        start = Number(id) - 9999;
        return chain;
      },
      returns: vi.fn(async () => ({
        data: rows.slice(start, start + 500),
        error: null,
      })),
    };
    const db = chain as unknown as Parameters<typeof readCalendar>[0];
    const bookings = await readCalendar(db);
    expect(new Set(bookings.map((r) => r.id)).size).toBe(1204);
    expect(chain.from).toHaveBeenCalledTimes(3);
    chain.returns.mockRejectedValueOnce(new Error("network"));
    await expect(readCalendar(db)).rejects.toThrow();
  });
});
