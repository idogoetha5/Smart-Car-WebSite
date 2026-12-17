// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import LocaleError from '@/app/[locale]/error';
import AdminSidebar from '@/components/layout/AdminSidebar';

const state = vi.hoisted(() => ({ path: '/he/admin', capture: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ captureException: state.capture }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: state.path.split('/')[1] }),
  usePathname: () => state.path,
}));
vi.mock('next-intl', () => ({ useLocale: () => 'he', useTranslations: () => (key: string) => key }));
vi.mock('next/link', () => ({
  default: ({ href, prefetch }: { href: string; prefetch?: boolean }) =>
    createElement('a', { href, 'data-prefetch': String(prefetch) }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each(['/he/admin', '/en/admin/vehicles', '/he/catalog', '/en/administrator'])(
  'reports a failure and only refetches office routes on request at %s', async (path) => {
    state.path = path;
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = document.createElement('div');
    const root = createRoot(host);
    const reset = vi.fn();
    const retry = vi.fn();
    const error = new TypeError('Load failed');
    try {
      await act(async () => root.render(createElement(LocaleError, { error, reset, retry })));
      expect(state.capture).toHaveBeenCalledWith(error, expect.anything());
      expect(retry).not.toHaveBeenCalled();
      expect(reset).not.toHaveBeenCalled();
      await act(async () => host.querySelector('button')!.click());
      const office = path === '/he/admin' || path === '/en/admin/vehicles';
      expect(retry).toHaveBeenCalledTimes(office ? 1 : 0);
      expect(reset).toHaveBeenCalledTimes(office ? 0 : 1);
    } finally {
      await act(async () => root.unmount());
    }
  },
);

it('keeps the phone drawer and bottom navigation without speculative route loads', async () => {
  state.path = '/he/admin';
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(createElement(AdminSidebar)));
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="פתיחת תפריט ניהול"]')!.click());
    expect(host.querySelector('[role="dialog"] a[href="/he/admin/inbox"]')).toBeTruthy();
    expect(host.querySelectorAll('a[href="/he/admin/bookings"]').length).toBeGreaterThan(1);
    for (const link of host.querySelectorAll('a')) {
      expect(link.dataset.prefetch).toBe('false');
    }
  } finally {
    await act(async () => root.unmount());
  }
});
