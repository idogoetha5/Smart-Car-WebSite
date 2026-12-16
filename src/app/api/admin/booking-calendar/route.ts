import { audit } from '@/lib/office-audit';
import { cookies } from "next/headers";
import { verifyAdminToken } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { readCalendar } from "@/lib/booking-calendar-server";
import { israelToday } from "@/lib/israel-day";
import { z } from "zod";

const allowed = async () =>
  verifyAdminToken((await cookies()).get("admin_auth")?.value ?? "");
const fail = (status: number) => Response.json({ ok: false }, { status });
export async function GET() {
  if (!(await allowed())) return fail(401);
  const db = createAdminClient();
  try {
    const [rows, config] = await Promise.all([
      readCalendar(db),
      db.from("booking_calendar_config").select("topic").single(),
    ]);
    return Response.json(
      { rows, today: israelToday(), topic: config.data?.topic ?? null },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return fail(503);
  }
}

const edit = z
  .object({
    id: z.string().min(1).max(150),
    version: z.string().datetime({ offset: true }),
    action: z.enum(["mark", "undo"]).optional(),
    // Older open tabs may still submit an agent. Never persist a personal name.
    agent: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .regex(/^[\p{L}\p{M} .׳״'’-]+$/u)
      .nullable()
      .optional(),
    previous: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export async function POST(request: Request) {
  if (!(await allowed())) return fail(401);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return fail(415);
  const parsed = edit.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400);
  const { id, version, agent, previous } = parsed.data;
  const action =
    parsed.data.action ??
    (agent === undefined ? null : agent === null ? "undo" : "mark");
  if (
    !action ||
    (parsed.data.action && agent !== undefined) ||
    (action === "undo") !== Boolean(previous)
  )
    return fail(400);
  const { data, error } = await createAdminClient().rpc(
    "record_branch_update",
    {
      bid: id,
      version_at: version,
      agent_name: action === "mark" ? "משרד" : null,
      previous_time: previous,
    },
  );
  if (error) return fail(503);
  if (data !== true) return fail(409);
  await audit(action === "mark" ? "עדכון סניף" : "ביטול סימון סניף", id);
  return Response.json({ ok: true });
}
