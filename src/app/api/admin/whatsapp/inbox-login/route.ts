import { marker, deviceCookie } from '@/lib/office-security';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { checkRateLimit } from '@/lib/ratelimit';
import { OFFICE_SESSION_SECONDS, signInboxToken } from '@/lib/admin-auth';

function getClientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  return fwd ? fwd.split(',')[0].trim() : 'unknown';
}

/**
 * Daniel's entry point for the WhatsApp-inbox trial — a plain 4-digit PIN
 * instead of the full admin password+TOTP, scoped (via signInboxToken) to
 * the whatsapp conversation routes only. See src/lib/admin-auth.ts.
 */
export async function POST(request: Request) {
  const ip = getClientIp(request);
  const { success } = await checkRateLimit(`inbox-login:${ip}`, 10, 15 * 60 * 1000);
  if (!success) {
    return NextResponse.json({ success: false, error: 'Too many attempts' }, { status: 429 });
  }

  const pin = process.env.WHATSAPP_INBOX_PIN;
  if (!pin) {
    console.error('[inbox-login] WHATSAPP_INBOX_PIN is not set — refusing all logins');
    return NextResponse.json({ success: false, error: 'Server configuration error' }, { status: 500 });
  }

  const body = (await request.json().catch(() => null)) as { pin?: string } | null;
  if (String(body?.pin ?? '').trim() !== pin) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const cookieStore = await cookies();
  const browser = {
    agent: request.headers.get('user-agent') || '',
    marker: marker(cookieStore.get(deviceCookie)?.value),
  };
  let token: string;
  try {
    token = await signInboxToken(browser);
  } catch {
    return NextResponse.json({ success: false, error: 'Service unavailable' }, { status: 503 });
  }
  cookieStore.set(deviceCookie, browser.marker, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 90 * 86400,
  });
  cookieStore.set('inbox_auth', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: OFFICE_SESSION_SECONDS,
    path: '/',
  });

  return NextResponse.json({ success: true });
}
