import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { withSentryConfig } from '@sentry/nextjs/config';

const withNextIntl = createNextIntlPlugin('./i18n.ts');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-XSS-Protection', value: '1; mode=block' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // Matches what Vercel's own domain-level HSTS setting actually serves
  // (one year, no preload) — not the value that gets sent. Vercel's
  // domain setting wins over this header regardless, so keep this in sync
  // with the dashboard rather than silently drifting. `preload` is a
  // one-way submission to browsers' built-in HSTS list; do not add it here
  // without also changing the Vercel setting and meaning it.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      // GA4 + EmailJS + Cloudflare Turnstile + Sentry (bundled, no CDN needed)
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.emailjs.com https://challenges.cloudflare.com https://www.googletagmanager.com",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "img-src 'self' data: blob: https://*.supabase.co https://www.google-analytics.com https://www.googletagmanager.com",
      // Inspection videos play from short-lived Supabase signed URLs
      // (/insp-video redirects there); blob: is the in-browser compressor.
      "media-src 'self' blob: https://*.supabase.co",
      // GA4 reporting + Sentry error ingestion. The Sentry org is on the EU
      // region, so its host is *.ingest.de.sentry.io — that is NOT a suffix
      // match for *.ingest.sentry.io, and every event was being blocked here.
      "connect-src 'self' https://*.supabase.co wss://iovpoxmdsgsstaduggvb.supabase.co https://api.emailjs.com https://nominatim.openstreetmap.org https://www.google-analytics.com https://analytics.google.com https://region1.google-analytics.com https://*.ingest.sentry.io https://*.ingest.de.sentry.io",
      "frame-src https://challenges.cloudflare.com",
      "worker-src 'self' blob:",
      // Defence-in-depth against injected <base>/<object> and form
      // exfiltration to a third-party endpoint.
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  },
];

// Private / transactional routes: keep them out of search results at the
// HTTP layer too, not only via robots.txt (which is advisory and doesn't
// remove already-indexed URLs).
const noIndexHeaders = [
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The root layout (app/layout.tsx) renders no <html>/<body> of its own —
  // those only exist inside app/[locale]/layout.tsx, since locale is a
  // top-level dynamic segment. That leaves genuinely unmatched URLs (no
  // route at all, not just a page-level notFound()) with no layout to
  // supply a document shell, and Next's classic root not-found.js only
  // returns a real 404 status for non-streamed responses. global-not-found
  // is exactly Next's documented answer for a top-level dynamic segment
  // like this — see app/global-not-found.tsx.
  experimental: {
    globalNotFound: true,
  },
  // @sparticuz/chromium ships binary assets (a .br archive) that must be
  // copied as-is into the serverless function, not bundled/relocated —
  // without this the quote-PDF route fails at runtime with "input
  // directory .../chromium/bin does not exist".
  serverExternalPackages: ['@sparticuz/chromium', 'puppeteer-core'],
  // The chromium binary is read dynamically at runtime (fs calls inside
  // chromium.executablePath()), not via a static import, so Next.js's file
  // tracer misses it and drops it from the deployed function unless told
  // explicitly to keep it.
  outputFileTracingIncludes: {
    '/api/admin/quote-pdf/route': ['./node_modules/@sparticuz/chromium/bin/**'],
    // The WhatsApp flow reaches the same PDF renderer (via a dynamic
    // import chain into rental-quote-server.ts) to attach a matching
    // quote once a rental request is confirmed — same binary-tracing gap.
    '/api/whatsapp/webhook/route': ['./node_modules/@sparticuz/chromium/bin/**'],
    '/api/whatsapp/simulator/route': ['./node_modules/@sparticuz/chromium/bin/**'],
    // Signed inspection PDF is rendered inside the customer-signing POST.
    '/api/inspections/sign/route': ['./node_modules/@sparticuz/chromium/bin/**'],
    '/api/declaration': ['./node_modules/@sparticuz/chromium/bin/**', './public/forms/declaration*.html'],
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'iovpoxmdsgsstaduggvb.supabase.co' },
      // Vehicle gallery URLs come from the database as absolute site URLs.
      { protocol: 'https', hostname: 'www.smartcar.co.il', pathname: '/images/**' },
      { protocol: 'https', hostname: 'smartcar.co.il', pathname: '/images/**' },
    ],
    formats: ['image/avif', 'image/webp'],
    // Vercel image optimization was switched off on 2026-08-10 while the account returned 402
    // for it; on Pro (2026-11-14) it answers again (branch photo 190 KB -> 17 KB AVIF), so it is back on.
    // Gallery files are versioned (-v2), so a month-long cache is safe and avoids re-optimizing.
    minimumCacheTTL: 2678400,
  },
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      // Deployment and preview aliases can serve the same content as the
      // custom domain. Keep those aliases usable for testing and sharing,
      // but do not let them compete with the production search URLs.
      // Match the actual request host, not VERCEL_ENV (production aliases
      // may also be *.vercel.app). The custom domain is never matched.
      {
        source: '/:path*',
        has: [{ type: 'host', value: '(?:[a-z0-9-]+\\.)+vercel\\.app' }],
        headers: noIndexHeaders,
      },
      // Public photos are served with max-age=0 by default, so every visit re-checked each one.
      // A day in the browser and a month of background refresh; file names change when a photo does.
      { source: '/images/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=2592000' }] },
      { source: '/:locale/my-bookings/:path*', headers: noIndexHeaders },
      { source: '/:locale/booking-confirmation/:path*', headers: noIndexHeaders },
      { source: '/:locale/condition-report/:path*', headers: noIndexHeaders },
      { source: '/:locale/inspection-sign/:path*', headers: noIndexHeaders },
      { source: '/:locale/admin/:path*', headers: noIndexHeaders },
      { source: '/declaration', headers: noIndexHeaders },
      { source: '/declaration/en', headers: noIndexHeaders },
      { source: '/forms/declaration.html', headers: noIndexHeaders },
      { source: '/forms/declaration-en.html', headers: noIndexHeaders },
    ];
  },
  async rewrites() {
    return [
      { source: '/declaration', destination: '/forms/declaration.html' },
      { source: '/declaration/en', destination: '/forms/declaration-en.html' },
    ];
  },
  async redirects() {
    // Old-URL redirects for the pre-migration Hebrew slug structure live in
    // src/proxy.ts instead — the next-intl proxy runs before these config
    // redirects and was intercepting those paths first.
    return [
      // Some versions of iOS request these conventional filenames directly
      // instead of following the metadata link emitted by Next.js. Serve the
      // generated 180x180 app icon rather than letting those requests 404.
      {
        source: '/apple-touch-icon.png',
        destination: '/apple-icon.png',
        permanent: true,
      },
      {
        source: '/apple-touch-icon-precomposed.png',
        destination: '/apple-icon.png',
        permanent: true,
      },
      {
        // Both smartcar.co.il and www.smartcar.co.il answered 200, so every
        // page existed at two addresses: link equity, crawl budget and cache
        // state split between them, and the canonical tag alone does not stop
        // a crawler fetching both. Kept here rather than as a Vercel domain
        // setting so it is reviewable and revertible with the rest of the
        // code. :path* preserves the path; Next.js carries the query string.
        source: '/:path*',
        has: [{ type: 'host', value: 'smartcar.co.il' }],
        destination: 'https://www.smartcar.co.il/:path*',
        permanent: true,
      },
      // Short customer-form links for sending on WhatsApp, one per branch:
      // smartcar.co.il/f/<branch>. They redirect to the English form (the
      // default); the customer can switch to Hebrew with the language button.
      // The printed QR codes do NOT use these; they point at
      // /en/customer-details?branch=<branch> and that must never change.
      // Not permanent, so the target can be changed later.
      {
        source: '/f/:branch(herzliya|telaviv|jerusalem|airport)',
        destination: '/en/customer-details?branch=:branch',
        permanent: false,
      },
    ];
  },
};

const withSentry = (config: NextConfig) =>
  withSentryConfig(config, {
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    silent: true,
    // Only upload source maps in CI/production builds when SENTRY_AUTH_TOKEN is set
    authToken: process.env.SENTRY_AUTH_TOKEN,
    sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
    telemetry: false,
  });

export default withSentry(withNextIntl(nextConfig));
