import { it, expect, describe, vi, beforeEach } from "vitest";
import { GET, POST } from "./route";
const m = vi.hoisted(() => ({ admin: vi.fn(), rpc: vi.fn(), read: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "example" }) }),
}));
vi.mock("@/lib/admin-auth", () => ({ verifyAdminToken: m.admin }));
vi.mock("@/lib/booking-calendar-server", () => ({ readCalendar: m.read }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    rpc: m.rpc,
    from: () => ({
      select: () => ({ single: async () => ({ data: { topic: "test" } }) }),
    }),
  }),
}));
const value = {
  id: "sample",
  version: "2026-12-15T09:00:00.123456+00:00",
  agent: "דניאל",
  previous: null,
};
const post = (v: unknown) =>
  POST(
    new Request("https://example.org", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(v),
    }),
  );
describe("calendar admin endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.admin.mockResolvedValue(true);
    m.rpc.mockResolvedValue({ data: true });
    m.read.mockResolvedValue([]);
  });
  it("denies requests without office authentication", async () => {
    m.admin.mockResolvedValue(false);
    expect((await GET()).status).toBe(401);
    expect((await post(value)).status).toBe(401);
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.read).not.toHaveBeenCalled();
  });
  it("returns only a non-cacheable snapshot and surfaces failures", async () => {
    expect((await GET()).headers.get("cache-control")).toContain("no-store");
    m.read.mockRejectedValueOnce(new Error("offline"));
    expect((await GET()).status).toBe(503);
  });
  it("accepts server versioned mark and undo, rejects stale writes", async () => {
    expect((await post(value)).status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith("record_branch_update", {
      bid: "sample",
      version_at: value.version,
      agent_name: "משרד",
      previous_time: null,
    });
    expect(
      (await post({ ...value, agent: null, previous: value.version })).status,
    ).toBe(200);
    m.rpc.mockResolvedValueOnce({ data: false });
    expect((await post(value)).status).toBe(409);
  });
  it("marks and undoes without any staff name", async () => {
    const base = { id: value.id, version: value.version };
    expect(
      (await post({ ...base, action: "mark", previous: null })).status,
    ).toBe(200);
    expect(m.rpc).toHaveBeenLastCalledWith(
      "record_branch_update",
      expect.objectContaining({ agent_name: "משרד", previous_time: null }),
    );
    expect(
      (await post({ ...base, action: "undo", previous: value.version })).status,
    ).toBe(200);
    expect(m.rpc).toHaveBeenLastCalledWith(
      "record_branch_update",
      expect.objectContaining({
        agent_name: null,
        previous_time: value.version,
      }),
    );
    expect(
      (await post({ ...base, action: "undo", previous: null })).status,
    ).toBe(400);
    expect(
      (await post({ ...base, action: "mark", previous: value.version })).status,
    ).toBe(400);
    expect((await post({ ...base, previous: null })).status).toBe(400);
  });
  it("rejects unsigned undo, extra parameters and malformed legacy input", async () => {
    for (const v of [
      { ...value, agent: null },
      { ...value, status: "CONFIRMED" },
      { ...value, agent: "   " },
    ]) {
      expect((await post(v)).status).toBe(400);
    }
    expect(m.rpc).not.toHaveBeenCalled();
  });
});
