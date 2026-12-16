import { Redis } from '@upstash/redis';

export type Role = 'admin' | 'inbox';
export type Connection = {
  id: string;
  role: Role;
  label: string;
  started: number;
  expires: number;
};
export type Activity = {
  id: string;
  at: number;
  role: Role;
  device: string;
  action: string;
  reference?: string;
  alert: boolean;
};

const day = 86400;
// Never share sessions across deployment environments.
const prefix = 'smartcar:office:' + (process.env.VERCEL_ENV || process.env.NODE_ENV) + ':';
const active = prefix + 'active';
const events = prefix + 'events';
const alarms = prefix + 'alerts';
const sessionKey = (id: string) => prefix + 'session:' + id;
let client: Redis | undefined;
function db() {
  if (!client) {
    const url = process.env.UPSTASH_REDIS_REST_URL,
      token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error('Office session store not configured');
    client = new Redis({
      url,
      token,
      cache: 'no-store',
      signal: () => AbortSignal.timeout(4000),
      retry: { retries: 1, backoff: () => 150 },
    });
  }
  return client;
}
export async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('');
}
export function deviceLabel(agent: string) {
  const os = /iPhone/.test(agent)
    ? 'iPhone'
    : /iPad/.test(agent)
      ? 'iPad'
      : /Android/.test(agent)
        ? 'Android'
        : /Windows/.test(agent)
          ? 'Windows'
          : /Macintosh/.test(agent)
            ? 'Mac'
            : /Linux/.test(agent)
              ? 'Linux'
              : '';
  const browser = /Edg/.test(agent)
    ? 'Edge'
    : /Chrome|CriOS/.test(agent)
      ? 'Chrome'
      : /Firefox|FxiOS/.test(agent)
        ? 'Firefox'
        : /Safari/.test(agent)
          ? 'Safari'
          : '';
  return [os, browser].filter(Boolean).join(' · ') || 'דפדפן';
}
export const deviceCookie = 'office_device';
export function marker(value?: string) {
  return value && /^[0-9a-f-]{36}$/.test(value) ? value : crypto.randomUUID();
}
const now = () => Math.floor(Date.now() / 1000);
const recent = (entry: Connection) => entry.label + ' · ' + entry.id.slice(0, 5).toUpperCase();

export async function record(entry: Connection, action: string, reference?: string, alert = false) {
  const at = Date.now();
  const item: Activity = {
    id: crypto.randomUUID(),
    at,
    role: entry.role,
    device: recent(entry),
    action,
    reference,
    alert,
  };
  const pipeline = db().multi();
  for (const list of alert ? [events, alarms] : [events]) {
    pipeline
      .zadd(list, { score: at, member: item })
      .zremrangebyscore(list, 0, at - 30 * day * 1000)
      .zremrangebyrank(list, 0, list === events ? -301 : -61)
      .expire(list, 30 * day);
  }
  await pipeline.exec();
}

export async function register(entry: Connection, browser: string) {
  // The random browser marker only suppresses duplicate notices. It cannot authorize a request.
  const known = prefix + 'known:' + (await digest([browser, entry.role, entry.label].join(':')));
  const redis = db();
  const result = await redis
    .multi()
    .set(sessionKey(entry.id), entry, { exat: entry.expires })
    .zadd(active, { score: entry.expires, member: entry.id })
    .zremrangebyscore(active, 0, now())
    .expire(active, 31 * day)
    .set(known, 1, { nx: true, ex: 90 * day })
    .exec();
  const fresh = result[4] === 'OK';
  await record(entry, fresh ? 'כניסה מדפדפן חדש' : 'כניסה למערכת', undefined, fresh);
}

export async function lookup(id: string, legacy?: Connection): Promise<Connection | null> {
  const redis = db();
  let entry = await redis.get<Connection | 'closed'>(sessionKey(id));
  if (entry === null && legacy && legacy.expires > now()) {
    // Only pre-registry signed sessions may be imported. NX preserves a concurrent logout.
    const result = await redis
      .multi()
      .set(sessionKey(id), legacy, { nx: true, exat: legacy.expires })
      .zadd(active, { score: legacy.expires, member: id })
      .expire(active, 31 * day)
      .exec();
    entry = result[0] === 'OK' ? legacy : await redis.get<Connection | 'closed'>(sessionKey(id));
  }
  if (!entry || entry === 'closed' || entry.id !== id || entry.expires <= now()) return null;
  return entry;
}

export async function closeSessions(entries: Connection[]) {
  if (!entries.length) return;
  const tx = db().multi();
  for (const item of entries) {
    // Keep a revocation marker for the full remaining signed lifetime, including legacy sessions.
    tx.set(sessionKey(item.id), 'closed', { ex: Math.max(60, item.expires - now() + 60) })
      .zrem(active, item.id)
      .del(prefix + 'seen:' + item.id);
  }
  await tx.exec();
}

export async function pulse(entry: Connection) {
  const clock = Date.now();
  const tx = db()
    .multi()
    .set(prefix + 'seen:' + entry.id, clock, { ex: Math.max(60, entry.expires - now()) });
  if (entry.role === 'admin') tx.zcount(alarms, clock - 30 * day * 1000, '+inf');
  const result: unknown[] = await tx.exec();
  return Number(result[1] || 0);
}
export async function overview(me: Connection) {
  const redis = db();
  const [ids, history, alerts] = await Promise.all([
    redis.zrange<string[]>(active, now() + 1, '+inf', { byScore: true }),
    redis.zrange<Activity[]>(events, Date.now() - 30 * day * 1000, '+inf', { byScore: true }),
    redis.zrange<Activity[]>(alarms, Date.now() - 30 * day * 1000, '+inf', { byScore: true }),
  ]);
  const data = ids.length
    ? await redis.mget<(Connection | 'closed' | number | null)[]>(
        ...ids.map(sessionKey),
        ...ids.map((id) => prefix + 'seen:' + id),
      )
    : [];
  const devices = ids
    .flatMap((id, index) => {
      const row = data[index],
        last = data[index + ids.length];
      return row && typeof row === 'object' && row.id === id && row.expires > now()
        ? [{ ...row, current: id === me.id, last: typeof last === 'number' ? last : row.started * 1000 }]
        : [];
    })
    .sort((a, b) => Number(b.current) - Number(a.current) || b.last - a.last);
  return { devices, history: history.reverse(), alerts: alerts.reverse() };
}
export async function dismiss(ids: string[]) {
  // Remove only alerts that were actually shown, preserving concurrent arrivals.
  const rows = await db().zrange<Activity[]>(alarms, 0, -1);
  const matches = rows.filter((row) => ids.includes(row.id));
  if (matches.length) await db().zrem(alarms, ...matches);
}

export async function monitor(entry: Connection, category: 'write' | 'document' | 'private') {
  const limits = { write: 30, document: 12, private: 5 };
  const titles = {
    write: 'ריבוי בקשות לשינויים',
    document: 'ריבוי בקשות למסמכים',
    private: 'ריבוי בקשות למידע רגיש',
  };
  const key = prefix + 'count:' + entry.id + ':' + category;
  const [total] = await db().multi().incr(key).expire(key, 60, 'NX').exec();
  if (Number(total) === limits[category]) {
    await record(entry, titles[category] + ' · ' + total + ' בדקה', undefined, true);
  }
}
