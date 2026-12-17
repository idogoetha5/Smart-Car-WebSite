// @vitest-environment happy-dom

import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AccidentReportForm from './AccidentReportForm';
import { T } from './strings';
import { isValidReportEmail, reportSchema } from '@/lib/accident-report/schema';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('./SignaturePad', () => ({ default: () => null }));
const challenge = vi.hoisted(() => ({ count: 0 }));
vi.mock('@/components/ui/Turnstile', () => ({
  default: function MockTurnstile({ onSuccess }: { onSuccess: (value: string) => void }) {
    useEffect(() => { onSuccess('test-verification-' + ++challenge.count); }, [onSuccess]);
    return null;
  },
}));

const draftKey = 'smartcar-accident-report';
let host: HTMLDivElement;
let root: Root;
let storage: Storage;

function draft(step: number, email: string) {
  storage.setItem(draftKey, JSON.stringify({
    v: 1, draftId: 'test-draft', step, savedAt: Date.now(),
    form: {
      plate: '12345678', model: 'Test car', name: 'Test driver', idNumber: 'AB12345',
      phone: '0500000000', address: 'Test address', email, licenseNumber: '1234567',
      expD: '1', expM: '1', expY: '2030', dateChoice: 'today', time: '12:30',
      location: 'Test location', roadType: 'straight', description: 'Test description only',
      injured: false, police: false, otherInvolved: false,
      damageOurs: 'Test damage', signature: 'data:image/png;base64,AAAA', declaration: true,
    },
  }));
}

async function clickButton(label: string) {
  const button = [...host.querySelectorAll('button')].find((node) => node.textContent?.trim() === label);
  expect(button).toBeDefined();
  expect(button?.disabled).toBe(false);
  await act(async () => button!.click());
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const map = new Map<string, string>();
  storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => map.set(key, value),
    removeItem: (key: string) => map.delete(key),
  } as unknown as Storage;
  vi.stubGlobal('localStorage', storage);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  challenge.count = 0;
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('shared optional email validation', () => {
  it.each(['', '   ', 'driver@example.com', ' driver+copy@example.org '])('accepts %j', (email) => {
    expect(isValidReportEmail(email)).toBe(true);
    expect(reportSchema.shape.driver.shape.email.safeParse(email).success).toBe(true);
  });
  it.each(['driver@example.c', 'driver..copy@example.com', 'driver.@example.com', 'driver@-example.com', 'driver@exam_ple.com', 'x'.repeat(160) + '@example.com'])('rejects %j on both client and server', (email) => {
    expect(isValidReportEmail(email)).toBe(false);
    expect(reportSchema.shape.driver.shape.email.safeParse(email).success).toBe(false);
  });
});

describe.each(['he', 'en'] as const)('email submission recovery in %s', (locale) => {
  const labels = T[locale];

  it('prevents leaving the details step with an email the server rejects', async () => {
    draft(1, 'driver@example.c');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(createElement(AccidentReportForm, { locale })));
    await clickButton(labels.continue);
    expect(host.querySelector('h1')?.textContent).toBe(labels.q1Title);
    expect(host.querySelector('#email-err')?.textContent).toBe(labels.errEmail);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns an old signed draft to the email field without sending or losing the signature', async () => {
    draft(11, 'driver..copy@example.com');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(createElement(AccidentReportForm, { locale })));
    await clickButton(labels.send);
    expect(host.querySelector('h1')?.textContent).toBe(labels.q1Title);
    expect(host.querySelector('#email-err')?.textContent).toBe(labels.errEmail);
    expect(JSON.parse(storage.getItem(draftKey)!).form.signature).toBe('data:image/png;base64,AAAA');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('submits without an optional email and validates the full payload', async () => {
    draft(11, '');
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      expect(reportSchema.safeParse(JSON.parse(String(init.body))).success).toBe(true);
      return new Response(JSON.stringify({ id: 'test-report' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(createElement(AccidentReportForm, { locale })));
    await clickButton(labels.send);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain(labels.sentTitle);
  });

  it('shows a field-specific error even if the server rejects an otherwise valid email', async () => {
    draft(11, 'driver@example.com');
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      error: 'invalid', issues: ['driver.email'],
    }), { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(createElement(AccidentReportForm, { locale })));
    await clickButton(labels.send);
    expect(host.querySelector('h1')?.textContent).toBe(labels.q1Title);
    expect(host.querySelector('#email-err')?.textContent).toBe(labels.errEmail);
    expect(JSON.parse(storage.getItem(draftKey)!).form.signature).toBe('data:image/png;base64,AAAA');
  });

  it('uses fresh verification on retry after a server rejection and keeps the draft', async () => {
    draft(11, 'driver@example.com');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'turnstile' }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'test-report' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(createElement(AccidentReportForm, { locale })));
    await clickButton(labels.send);
    expect(host.textContent).toContain(labels.sendVerificationFailed);
    expect(storage.getItem(draftKey)).not.toBeNull();
    await clickButton(labels.send);
    const first = JSON.parse(fetchMock.mock.calls[0][1].body);
    const second = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(first.turnstileToken).not.toBe(second.turnstileToken);
    expect(second.signature).toBe(first.signature);
    expect(host.textContent).toContain(labels.sentTitle);
  });
});
