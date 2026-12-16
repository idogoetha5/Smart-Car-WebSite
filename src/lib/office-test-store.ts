// Fake only the HTTP boundary of the Redis SDK so tests never use real credentials.
import { vi } from 'vitest';
export function mockOfficeStore() {
  const strings = new Map<string, string>();
  const sets = new Map<string, Map<string, number>>();
  const encode = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(encode)
      : typeof v === 'string' && v !== 'OK'
        ? Buffer.from(v).toString('base64')
        : v;
  const execute = ([op, key, ...args]: string[]) => {
    const list = sets.get(key) ?? new Map<string, number>();
    const items = [...list.keys()].sort((a, b) => list.get(a)! - list.get(b)!);
    switch (op.toLowerCase()) {
      case 'get':
        return strings.get(key) ?? null;
      case 'set':
        if (args.some((x) => String(x).toLowerCase() === 'nx') && strings.has(key)) return null;
        strings.set(key, args[0]);
        return 'OK';
      case 'del':
        return Number(strings.delete(key));
      case 'mget':
        return [key, ...args].map((k) => strings.get(k) ?? null);
      case 'expire':
        return 1;
      case 'incr': {
        const v = Number(strings.get(key) ?? 0) + 1;
        strings.set(key, String(v));
        return v;
      }
      case 'zadd':
        list.set(args[1], Number(args[0]));
        sets.set(key, list);
        return 1;
      case 'zrem':
        return args.filter((k) => list.delete(k)).length;
      case 'zremrangebyrank':
        return items.slice(0, Number(args[1]) + 1).filter((k) => list.delete(k)).length;
      case 'zremrangebyscore':
        return items.filter((k) => list.get(k)! <= Number(args[1]) && list.delete(k)).length;
      case 'zcount':
        return items.filter((k) => list.get(k)! >= Number(args[0])).length;
      case 'zrange':
        return items.filter((k) => list.get(k)! >= Number(args[0]));
      default:
        throw new Error('unexpected command ' + op);
    }
  };
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://store.invalid');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', crypto.randomUUID());
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (!String(url).startsWith('https://store.invalid')) throw new Error('unexpected external call');
    const body = JSON.parse(String(options.body));
    const run = (cmd: string[]) => ({ result: encode(execute(cmd)) });
    return Response.json(Array.isArray(body[0]) ? body.map(run) : run(body));
  });
  return { strings, sets };
}
