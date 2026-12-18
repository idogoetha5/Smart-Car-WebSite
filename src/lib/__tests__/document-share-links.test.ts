import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRentalQuoteLink } from '@/lib/quote-link';
import { createInspectionToken } from '@/lib/inspection-link';
import { documentLink } from '@/lib/quote-short-link';
import { shareSignedCopy, signedCopyMessage } from '@/lib/driver-on-the-way';
import { GET } from '@/app/q/[token]/route';
import { POST } from '@/app/api/driver/inspection-pdf-link/route';

const mock = vi.hoisted(() => ({
  read: vi.fn(), insert: vi.fn(), download: vi.fn(), access: vi.fn(), sign: vi.fn(),
}));
vi.mock('@/lib/driver-route-auth', () => ({ requireDriverOrAdmin: mock.access }));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: async () => ({ success: true }) }));
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => ({
    from: () => ({ insert: mock.insert, select: () => ({ eq: () => ({ maybeSingle: mock.read }) }) }),
    storage: { from: () => ({ download: mock.download, createSignedUrl: mock.sign }) },
  }),
}));

const alias = 'AbCDef12_45-6789';
const origin = 'https://www.smartcar.co.il';
function open(url: string) {
  return GET(new Request(url), { params: Promise.resolve({ token: url.split('/').pop()! }) });
}
function share(token: string) {
  return POST(new Request(origin + '/api/driver/inspection-pdf-link', { method: 'POST', body: JSON.stringify({ token }) }));
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('NEXT_PUBLIC_APP_URL', origin);
  vi.stubEnv('QUOTE_LINK_SECRET', 'fixture-only');
  vi.stubEnv('INSPECTION_LINK_SECRET', 'fixture-inspection-only');
  mock.access.mockResolvedValue({ ok: true });
  mock.insert.mockResolvedValue({ error: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it.each(['quote', 'confirmation', 'leasing'] as const)('opens the original private %s PDF and rejects a misleading label', async mode => {
  const signed = createRentalQuoteLink('123456', mode, Date.now() + 3600000, 'slot0001').token;
  mock.read.mockResolvedValue({ data: { signed_token: signed } });
  mock.download.mockResolvedValue({ data: new Blob(['%PDF-fixture']) });
  const url = documentLink(origin + '/', mode, alias);
  expect(url).toMatch(/\/q\/(Booking|Quote|Leasing)-[A-Za-z0-9_-]{16}\.pdf$/);
  expect(url).not.toContain('123456');
  const response = await open(url);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('x-robots-tag')).toContain('noindex');
  expect(await response.text()).toBe('%PDF-fixture');
  expect((await open(documentLink(origin, mode === 'quote' ? 'leasing' : 'quote', alias))).status).toBe(404);
  expect(mock.download).toHaveBeenCalledOnce();
});

it('uses only the existing signed inspection grant and keeps the protected download', async () => {
  const token = createInspectionToken('fictional-report');
  const result = await share(token);
  const { url } = await result.json();
  expect(url).toMatch(/\/q\/Report-[A-Za-z0-9_-]{16}\.pdf$/);
  expect(url).not.toContain('fictional-report');
  expect(mock.insert.mock.calls[0][0].signed_token).toBe(token);
  mock.read.mockResolvedValueOnce({ data: { signed_token: token } })
    .mockResolvedValueOnce({ data: { status: 'signed', signed_pdf_path: 'demo.pdf' } });
  mock.sign.mockResolvedValue({ data: { signedUrl: 'https://example.invalid/signed' } });
  const response = await open(url);
  expect(response.status).toBe(302);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(mock.sign).toHaveBeenCalledWith('demo.pdf', 3600);
  const message = signedCopyMessage({ customerName: 'Demo', type: 'return', pdfUrl: url });
  expect(message.split('\n')).toContain(url);
  expect(message.match(/smartcar\.co\.il/gi)).toHaveLength(1);
});
it('rejects unauthenticated, expired, wrong-purpose and forged requests', async () => {
  mock.access.mockResolvedValueOnce({ ok: false });
  expect((await share(createInspectionToken('demo'))).status).toBe(401);
  expect((await share('invalid')).status).toBe(400);
  const expired = createInspectionToken('demo', -1);
  expect((await share(expired)).status).toBe(400);
  expect(mock.insert).not.toHaveBeenCalled();
  mock.read.mockResolvedValue({ data: { signed_token: expired } });
  expect((await open(documentLink(origin, 'report', alias))).status).toBe(410);
  expect((await open(documentLink(origin, 'confirmation', alias))).status).toBe(404);
  expect(mock.download).not.toHaveBeenCalled();
  expect(mock.sign).not.toHaveBeenCalled();
});

it.each(['short', 'offline', 'unavailable', 'popup-blocked'])('opens only a prepared message from the signed copy button (%s)', async mode => {
  const replace = vi.fn();
  const preventDefault = vi.fn();
  const target = { location: { replace } };
  vi.stubGlobal('window', { open: () => mode === 'popup-blocked' ? null : target, location: { origin } });
  const url = documentLink(origin, 'report', alias);
  const request = vi.fn(async () => {
    if (mode === 'offline') throw new Error('offline');
    return { ok: mode === 'short', json: async () => ({ url }) };
  });
  vi.stubGlobal('fetch', request);
  const pdfUrl = origin + '/insp-pdf/signed.fixture';
  await shareSignedCopy({ preventDefault }, '0500000000', { pdfUrl, customerName: 'Demo', type: 'pickup' });
  if (mode === 'popup-blocked') {
    expect(preventDefault).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    return;
  }
  expect(preventDefault).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith('/api/driver/inspection-pdf-link', expect.objectContaining({
    body: JSON.stringify({ token: 'signed.fixture' }), method: 'POST',
  }));
  expect(replace).toHaveBeenCalledOnce();
  const draft = new URL(replace.mock.calls[0][0]);
  expect(draft.origin).toBe('https://wa.me');
  const message = draft.searchParams.get('text')!;
  expect(message).toContain(mode === 'short' ? url : pdfUrl);
  expect(message.match(/https:\/\/\S+/g)).toHaveLength(1);
});
