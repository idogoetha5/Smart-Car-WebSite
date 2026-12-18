import { legacyRentalRedirect } from '@/lib/rental-paths';
import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { locales, defaultLocale } from '../i18n';
import { monitor } from '@/lib/office-security';
import { officeSession, verifyAdminToken, verifyInboxToken, verifyDriverToken } from '@/lib/admin-auth';

// Daniel's WhatsApp-inbox trial (see src/app/api/admin/whatsapp/inbox-login)
// uses a separate, narrower cookie instead of the full admin session — both
// gates below have to recognize it, scoped to only these paths, or a valid
// inbox_auth cookie would still bounce off the admin-only checks here.
const INBOX_API_PREFIX = '/api/admin/whatsapp/conversations';
const INBOX_LOGIN_API = '/api/admin/whatsapp/inbox-login';

// Driver app: entirely separate from admin (own cookie, own secret — see
// src/lib/admin-auth.ts), but an admin session can also use it, so both
// gates below accept either credential. /api/admin/* itself is untouched —
// a driver cookie never grants access there.
const DRIVER_LOGIN_API = '/api/driver/login';
// The manager app intentionally reuses the exact admin quotation engines.
// The route itself still checks role='manager'; this edge gate only lets the
// signed manager session reach those shared handlers.
const MANAGER_QUOTE_APIS = new Set([
  '/api/admin/vehicles',
  '/api/admin/rental-quote-pdf',
  '/api/admin/rental-quote-whatsapp',
  '/api/admin/quote-pdf',
  '/api/admin/quote-email',
  '/api/admin/quote-whatsapp',
]);

const intlMiddleware = createMiddleware({
  locales,
  defaultLocale,
  localePrefix: 'always',
  // Pages emit hreflang for the preferred inventory ID, including a Hebrew x-default.
  // next-intl's extra HTTP Link header instead advertises the unprefixed request path.
  alternateLinks: false,
});

/**
 * Which locale a first-time visitor should land on.
 *
 * Plain Accept-Language negotiation sent most Israeli visitors to /en:
 * Chrome in Israel commonly reports en-US first, so someone who searched in
 * Hebrew and clicked through from Google got the English site. Hebrew is the
 * primary market, so it wins unless the browser asks for English and does
 * not mention Hebrew at all.
 *
 *   he anywhere in the header        -> he
 *   en present and he absent         -> en
 *   neither, or no header at all     -> he
 *
 * An explicit choice always beats this: next-intl reads the NEXT_LOCALE
 * cookie before Accept-Language, so once a visitor uses the language
 * toggle their choice sticks.
 */
export function preferredLocale(acceptLanguage: string | null): string {
  if (!acceptLanguage) return 'he';
  // Match language subtags only, so "he" doesn't match inside a token like
  // "the" and en-GB / he-IL are both recognised. `iw` is the legacy code
  // for Hebrew and is still emitted by some clients.
  const tags = acceptLanguage
    .toLowerCase()
    .split(',')
    .map((part) => part.split(';')[0].trim().split('-')[0]);

  if (tags.includes('he') || tags.includes('iw')) return 'he';
  if (tags.includes('en')) return 'en';
  return 'he';
}

// Old site (pre smartcar.co.il migration) used root-level Hebrew slugs with
// no locale prefix. Google still has ~27 of these indexed. next-intl's
// proxy runs before next.config.ts `redirects`, and it was blindly
// prefixing these unmatched paths with /he/ instead of letting the config
// redirects fire, so these have to live here instead.
const OLD_PATH_REDIRECTS: Record<string, string> = {
  '/אודות': '/he/about',
  '/סניפים': '/he/branches',
  '/השכרת-רכב': '/he/rental',
  '/לוח-רכבים-למכירה': '/he/cars-for-sale',
  '/שרותים/מכירת-רכב': '/he/cars-for-sale',
  '/שרותים/השכרת-רכב': '/he/rental',
  '/שרותים/ליסינג-עסקי': '/he/leasing',
  '/שרותים/business-leasing': '/he/leasing',
  '/יונדאי-inspire-1-4-i20': '/he/catalog',
  '/יונדאי-inspire-11-4-i20': '/he/catalog',
};

export async function proxy(request: NextRequest) {
  const path=request.nextUrl.pathname;
  if (!/^\/(?:api|he|en)\/admin(?:\/|$)/.test(path)) return gate(request);
  try {
    const response=await gate(request);
    response.headers.set('Cache-Control','private, no-store, max-age=0');
    return response;
  } catch {
    return new NextResponse('שירות האימות אינו זמין כרגע. נסו שוב בעוד רגע.', {
      status:503, headers:{'Cache-Control':'private, no-store','Retry-After':'10','Content-Type':'text/plain; charset=utf-8'},
    });
  }
}

async function gate(request:NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/he/rental/') || pathname.startsWith('/en/rental/')) {
    const destination = legacyRentalRedirect(new URL(request.url), request.method);
    if (destination) return NextResponse.redirect(destination, 308);
  }

  // Keep each declaration share URL independent of locale detection.
  if (pathname === '/declaration' || pathname === '/declaration/en') return NextResponse.next();
  if (/^\/forms\/declaration(?:-en)?\.html$|^\/forms\/declaration\.(?:css|js)$|^\/forms\/declaration-share(?:-en)?-v1\.jpg$/.test(pathname)) {
    return NextResponse.next();
  }

  // Branch managers' short link (shared on WhatsApp): one hop straight to
  // the manager login — before next-intl, which would otherwise send it to
  // /he/manager first — so link previews resolve.
  if (pathname === '/manager' || pathname === '/manager/') {
    return NextResponse.redirect(new URL('/driver/manager-login', request.url), 307);
  }
  // request.nextUrl.pathname's decode-state for non-ASCII segments isn't
  // guaranteed here — normalize so the old-URL matching below works
  // whether it arrives decoded or still percent-encoded.
  let decodedPathname = pathname;
  try {
    decodedPathname = decodeURIComponent(pathname);
  } catch {
    // pathname wasn't encoded (or was malformed) — use it as-is
  }

  const oldPathDestination = OLD_PATH_REDIRECTS[decodedPathname];
  if (oldPathDestination) {
    return NextResponse.redirect(new URL(oldPathDestination, request.url), 308);
  }
  // Old fleet section (category + individual vehicle pages) has no 1:1
  // equivalent under the new vehicle data model — send it all to the
  // live catalog.
  if (decodedPathname === '/צי-רכבים' || decodedPathname.startsWith('/צי-רכבים/')) {
    return NextResponse.redirect(new URL('/he/catalog', request.url), 308);
  }

  if (pathname.startsWith('/api/admin/')) {
    // CSRF protection for mutating admin API requests
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.get('origin');
      const host = request.headers.get('host');
      if (origin && host) {
        try {
          if (new URL(origin).host !== host) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
          }
        } catch {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
      }
    }

    // Defense-in-depth: every admin API route already verifies the session
    // itself, but enforce it here too (except login, which issues the
    // cookie) so a future route can't be silently exposed by forgetting to.
    if (pathname !== '/api/admin/login' && pathname !== INBOX_LOGIN_API) {
      const agent=request.headers.get('user-agent') || '';
      let entry=await officeSession(request.cookies.get('admin_auth')?.value ?? '', 'admin', agent);
      if (!entry) {
        const managerQuoteOk = MANAGER_QUOTE_APIS.has(pathname) && (
          (await verifyDriverToken(request.cookies.get('manager_auth')?.value)) ||
          (await verifyDriverToken(request.cookies.get('driver_auth')?.value))
        );
        if (managerQuoteOk) return NextResponse.next();
        if (pathname === '/api/admin/security/status' || pathname === INBOX_API_PREFIX || pathname.startsWith(INBOX_API_PREFIX+'/')) {
          entry=await officeSession(request.cookies.get('inbox_auth')?.value ?? '', 'inbox',agent);
        }
        if (!entry) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const category=pathname.endsWith('/card')?'private':
        /(?:-pdf|\/pdf|\/document|\/signed)$/.test(pathname)?'document':
        ['POST','PATCH','PUT','DELETE'].includes(request.method)?'write':null;
      if(category)await monitor(entry,category).catch(()=>console.error('[office] activity count unavailable'));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith('/api/driver/')) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.get('origin');
      const host = request.headers.get('host');
      if (origin && host) {
        try {
          if (new URL(origin).host !== host) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
          }
        } catch {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
      }
    }

    if (pathname !== DRIVER_LOGIN_API) {
      // Either app's session (driver_auth / manager_auth) — each route re-checks who may do what.
      const driverOk =
        (await verifyDriverToken(request.cookies.get('driver_auth')?.value)) ||
        (await verifyDriverToken(request.cookies.get('manager_auth')?.value));
      if (!driverOk) {
        const adminOk = await verifyAdminToken(request.cookies.get('admin_auth')?.value ?? '');
        if (!adminOk) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
      }
    }

    return NextResponse.next();
  }

  // Protect admin routes — redirect to login if not authenticated. The
  // PIN-entry page itself is excluded the same way /admin/login is; the
  // inbox page it leads to accepts the PIN cookie as an alternative below.
  if (/^\/(?:he|en)\/admin(?:\/|$)/.test(pathname) && !/^\/(?:he|en)\/admin\/(?:login|inbox-login)\/?$/.test(pathname)) {
    const agent=request.headers.get('user-agent') || '';
    request.headers.set('x-office-view', /^\/(?:he|en)\/admin\/inbox(?:\/|$)/.test(pathname) ? 'inbox' : 'admin');
    const adminOk = await verifyAdminToken(request.cookies.get('admin_auth')?.value ?? '', agent);
    if (!adminOk) {
      const inboxOk = /^\/(?:he|en)\/admin\/inbox(?:\/|$)/.test(pathname)
        && await verifyInboxToken(request.cookies.get('inbox_auth')?.value ?? '', agent);
      if (!inboxOk) {
        const locale = pathname.split('/')[1] || defaultLocale;
        return NextResponse.redirect(new URL(`/${locale}/admin/login`, request.url));
      }
    }
  }

  // The authenticated inbox alone needs explicit microphone consent for voice
  // messages. Do not alter the global CSP or the camera/geolocation policy.
  if (/^\/(?:he|en)\/admin\/inbox(?:\/\d{9,15})?\/?$/u.test(pathname)) {
    const response = intlMiddleware(request);
    response.headers.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    return response;
  }

  // Driver app pages — own login, redirect there if neither a driver nor an
  // admin session is present. Not locale-prefixed, unlike /admin, and never
  // passed to intlMiddleware below (it has its own root-level layout).
  if (pathname === '/driver' || pathname.startsWith('/driver/')) {
    // /driver/login is the login page itself; the web-app manifest is
    // fetched by the browser/OS independently of page auth (e.g. while
    // sitting on the login page, before a session exists) and must stay
    // reachable, same reasoning as excluding /api/admin/login above.
    if (pathname !== '/driver/login' && pathname !== '/driver/manager-login' && !pathname.startsWith('/driver/manifest')) {
      // The manager app runs on the manager session (or an older manager
      // session kept in driver_auth); the driver app only on the driver session.
      const isManagerPage = pathname.startsWith('/driver/manage');
      const driverOk =
        (await verifyDriverToken(request.cookies.get('driver_auth')?.value)) ||
        (isManagerPage && (await verifyDriverToken(request.cookies.get('manager_auth')?.value)));
      if (!driverOk) {
        const adminOk = await verifyAdminToken(request.cookies.get('admin_auth')?.value ?? '');
        if (!adminOk) {
          // Branch managers have their own login (names of managers only).
          const loginPath = isManagerPage ? '/driver/manager-login' : '/driver/login';
          return NextResponse.redirect(new URL(loginPath, request.url));
        }
      }
    }
    return NextResponse.next();
  }

  // Normalise Accept-Language to the locale we want next-intl to pick, so
  // its own negotiation lands on Hebrew for anyone who reads Hebrew. Only
  // done when the visitor has not already chosen a language — next-intl
  // checks NEXT_LOCALE first, and that choice must not be overridden.
  if (!request.cookies.get('NEXT_LOCALE')) {
    const headers = new Headers(request.headers);
    headers.set('accept-language', preferredLocale(headers.get('accept-language')));
    return intlMiddleware(new NextRequest(request.nextUrl, { headers }));
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: [
    '/api/admin/(.*)',
    '/api/driver/(.*)',
    // Explicit entries so proxy() runs for /driver pages at all — the
    // catch-all pattern below excludes `driver` (so next-intl never
    // rewrites it), which otherwise means no matcher entry ever sees it.
    '/driver',
    '/driver/(.*)',
    // `q/` is the customer-facing document link. It is not a localized page,
    // so next-intl must not rewrite it to /he/q/... (which is a 404).
    // `f/` is the short customer-form link (see redirects() in next.config.ts).
    // `insp-video/` and `insp-pdf/` are the inspection video/PDF token
    // links — same reasoning as `q/`.
    // `driver` is the driver app — its own root-level layout (own
    // <html>/<body>, no site chrome), not a localized page either.
    // Metadata icons are global assets. If they pass through next-intl they
    // are rewritten to /he/... and become 404s, so keep every iOS fallback
    // name outside locale routing as well as Next's generated icon routes.
    '/((?!api|q/|f/|insp-video/|insp-photo/|insp-pdf/|driver|admin-manifest.webmanifest|admin-sw.js|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|apple-touch-icon.png|apple-touch-icon-precomposed.png|icons|images|robots.txt|sitemap.xml).*)',
  ],
};
