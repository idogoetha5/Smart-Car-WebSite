import { deviceLabel, digest, lookup, register, type Role, type Connection } from './office-security';
// Fixed from sign-in, never renewed by page views. Existing v1 sessions retain
// their old deadline so the longer lifetime cannot revive expired credentials.
export const OFFICE_SESSION_SECONDS = 30 * 24 * 60 * 60;
const LEGACY_SESSION_SECONDS = 7 * 24 * 60 * 60;

function getSecret(): string {
  const secret =
    (typeof process !== 'undefined' && process.env.ADMIN_COOKIE_SECRET) ||
    '';
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('[admin-auth] ADMIN_COOKIE_SECRET must be set in production');
    }
    console.warn('[admin-auth] No ADMIN_COOKIE_SECRET configured — admin auth is insecure in this environment');
    return 'dev-only-insecure-secret';
  }
  return secret;
}

async function getKey(): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(getSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function b64urlEncode(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function b64urlDecode(str: string): Uint8Array {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

type Browser = { agent: string; marker: string };
async function start(role: Role, browser: Browser) {
  const started = Math.floor(Date.now() / 1000);
  const payload = `${role}:3:${started}:${crypto.randomUUID()}`;
  const key = await getKey();
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const token = `${payload}.${b64urlEncode(sig)}`;
  await register(
    {
      id: await digest(token),
      role,
      started,
      expires: started + OFFICE_SESSION_SECONDS,
      label: deviceLabel(browser.agent),
    },
    browser.marker,
  );
  return token;
}
export async function signAdminToken(browser: Browser) {
  return start('admin', browser);
}
export async function signInboxToken(browser: Browser) {
  return start('inbox', browser);
}

// Verify signature and fixed lifetime before consulting any server record.
export async function officeSession(token: string, role: Role, agent = ''): Promise<Connection | null> {
  if (!token || token.length > 240) return null;
  const [payload, signature, extra] = token.split('.');
  if (!signature || extra !== undefined) return null;
  const parts = payload.split(':');
  const version = parts[1];
  if (parts[0] !== role || !/^\d+$/.test(parts[2])) return null;
  if (version === '3') {
    if (parts.length !== 4 || !/^[0-9a-f-]{36}$/.test(parts[3])) return null;
  } else if (parts.length !== 3 || (version !== '1' && version !== '2')) return null;
  const started = Number(parts[2]);
  const expires = started + (version === '1' ? LEGACY_SESSION_SECONDS : OFFICE_SESSION_SECONDS);
  const current = Math.floor(Date.now() / 1000);
  if (started > current || current >= expires) return null;
  try {
    const bytes = b64urlDecode(signature);
    const signatureBytes = new Uint8Array(bytes);
    if (b64urlEncode(signatureBytes.buffer) !== signature) return null;
    if (
      !(await crypto.subtle.verify(
        'HMAC',
        await getKey(),
        signatureBytes,
        new TextEncoder().encode(payload),
      ))
    )
      return null;
  } catch {
    return null;
  }
  const id = await digest(token);
  const session = await lookup(
    id,
    version === '3' ? undefined : { id, role, started, expires, label: deviceLabel(agent) },
  );
  return session?.role === role && session.expires === expires ? session : null;
}

export async function verifyAdminToken(token: string, agent = ''): Promise<boolean> {
  return !!(await officeSession(token, 'admin', agent));
}
export async function verifyInboxToken(token: string, agent = ''): Promise<boolean> {
  return !!(await officeSession(token, 'inbox', agent));
}

const DRIVER_TOKEN_MAX_AGE = 30 * 24 * 60 * 60; // 30 days — drivers stay logged in on their phone

/**
 * Driver-app credential (see the plan) — deliberately signed with its own
 * secret, not ADMIN_COOKIE_SECRET, so a leaked driver cookie can never be
 * forged into (or replayed as) an admin or inbox cookie even in a signing
 * implementation bug. Unlike the admin/inbox kinds above, this one carries
 * an identity: which driver is logged in, so inspections can record who
 * performed them.
 */
function getDriverSecret(): string {
  const secret =
    (typeof process !== 'undefined' && process.env.DRIVER_COOKIE_SECRET) ||
    '';
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('[admin-auth] DRIVER_COOKIE_SECRET must be set in production');
    }
    console.warn('[admin-auth] No DRIVER_COOKIE_SECRET configured — driver auth is insecure in this environment');
    return 'dev-only-insecure-driver-secret';
  }
  return secret;
}

async function getDriverKey(): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(getDriverSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/** Driver ids are the same 'c'+uuid-shaped text ids used everywhere in this
 * app — alphanumeric only, so embedding one positionally in a colon-joined
 * payload is safe (it can never contain a ':' to break parsing). */
export async function signDriverToken(driverId: string): Promise<string> {
  const ts = Math.floor(Date.now() / 1000);
  const payload = `driver:1:${driverId}:${ts}`;
  const key = await getDriverKey();
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return `${payload}.${b64urlEncode(sig)}`;
}

/** Returns the authenticated driverId, or null if the token is missing, malformed, expired or forged. */
export async function verifyDriverToken(token: string | undefined | null): Promise<string | null> {
  if (!token) return null;
  try {
    const dot = token.lastIndexOf('.');
    if (dot === -1) return null;
    const payloadPart = token.slice(0, dot);
    const sigPart = token.slice(dot + 1);
    if (!sigPart) return null;

    const parts = payloadPart.split(':');
    if (parts.length !== 4 || parts[0] !== 'driver' || parts[1] !== '1' || !parts[2] || !parts[3]) return null;
    const driverId = parts[2];

    const ts = parseInt(parts[3], 10);
    if (isNaN(ts) || Math.floor(Date.now() / 1000) - ts > DRIVER_TOKEN_MAX_AGE) return null;

    const key = await getDriverKey();
    const sigBytes = b64urlDecode(sigPart);
    const sigBuffer: ArrayBuffer = sigBytes.buffer instanceof ArrayBuffer
      ? sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength)
      : new Uint8Array(sigBytes).buffer;
    const valid = await crypto.subtle.verify('HMAC', key, sigBuffer, new TextEncoder().encode(payloadPart));
    return valid ? driverId : null;
  } catch {
    return null;
  }
}
