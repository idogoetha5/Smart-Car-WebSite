import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  read: vi.fn(),
  insert: vi.fn(),
  ledger: vi.fn(),
  token: vi.fn(),
}));
vi.mock("@/lib/booking-calendar-server", () => ({ readCalendar: mocks.read }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.send };
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ single: mocks.token, maybeSingle: mocks.ledger }),
      }),
      insert: mocks.insert,
    }),
  }),
}));
const post = (auth = "Bearer " + "a".repeat(36)) =>
  POST(
    new Request("https://example.org", {
      method: "POST",
      headers: { authorization: auth },
    }),
  );
const booking = {
  id: "sample",
  status: "CONFIRMED",
  start: "2026-12-27",
  end: "2026-12-31",
  pickup_location: "jerusalem",
};
describe("08:30 branch digest", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T06:30:00Z"));
    vi.stubEnv("RESEND_API_KEY", "test");
    mocks.send.mockResolvedValue({ data: { id: "sent" } });
    mocks.read.mockResolvedValue([booking]);
    mocks.token.mockResolvedValue({ data: { singleton: true } });
    mocks.ledger.mockResolvedValue({ data: null });
    mocks.insert.mockResolvedValue({ error: null });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });
  it("blocks unauthorized and early dispatches", async () => {
    expect((await post("invalid")).status).toBe(401);
    mocks.token.mockResolvedValueOnce({ data: null });
    expect((await post()).status).toBe(401);
    vi.setSystemTime(new Date("2026-12-16T06:29:00Z"));
    expect((await post()).status).toBe(403);
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it.each(["2026-12-16T06:30:00Z", "2026-07-16T05:30:00Z"])(
    "uses Israel civil time %s and a single recipient",
    async (instant) => {
      vi.setSystemTime(new Date(instant));
      expect((await post()).status).toBe(200);
      expect(mocks.send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "office@smartcar.co.il",
          html: expect.stringContaining("ירושלים"),
        }),
        { idempotencyKey: "branch-digest-" + instant.slice(0, 10) },
      );
      expect(mocks.insert).toHaveBeenCalledOnce();
    },
  );
  it("does not send after marking or a prior dispatch", async () => {
    mocks.read.mockResolvedValueOnce([
      { ...booking, handoff: { agent: "test", notified_at: "2026-12-15" } },
    ]);
    await post();
    mocks.ledger.mockResolvedValueOnce({ data: { day: "2026-12-16" } });
    await post();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.read).toHaveBeenCalledOnce();
  });
  it("leaves a failed send eligible for retry", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.send.mockResolvedValueOnce({ error: true });
      expect((await post()).status).toBe(503);
      expect(mocks.insert).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});
