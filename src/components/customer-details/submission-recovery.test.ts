// @vitest-environment happy-dom
import { act, createElement, useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CustomerDetailsForm from './CustomerDetailsForm';

const challenge = vi.hoisted(() => ({ count: 0 }));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('next/link', () => ({ default: () => null }));
vi.mock('@/components/ui/Turnstile', () => ({ default: function Fixture({ onSuccess }: { onSuccess: (token: string) => void }) {
  const fn = useRef(onSuccess);
  useEffect(() => { fn.current(`fixture-${++challenge.count}`); }, []);
  return null;
} }));
vi.mock('./CityCountryInput', () => ({ default: ({ onChange }: { onChange: (v: { city: string; country: string }) => void }) => createElement('button', { type: 'button', id: 'fixture-city', onClick: () => onChange({ city: 'London', country: 'UK' }) }, 'City fixture') }));
vi.mock('./PhoneWithCountryInput', () => ({ default: ({ onCountryChange, onNationalChange }: { onCountryChange: (v: string) => void; onNationalChange: (v: string) => void }) => createElement('button', { type: 'button', id: 'fixture-phone', onClick: () => { onCountryChange('GB'); onNationalChange('2071234567'); } }, 'Phone fixture') }));
let host: HTMLDivElement;
let root: Root;
const btn = (label: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === label)!;
async function click(el: HTMLElement) { await act(async () => el.click()); }
async function field(id: string, value: string) {
  const el = host.querySelector<HTMLInputElement>(`#${id}`)!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
async function render(locale: 'he' | 'en') { await act(async () => root.render(createElement(CustomerDetailsForm, { locale, initialBranch: 'herzliya' }))); }
async function toContact(next: string) {
  await field('full-name', 'Test Customer'); await field('date-of-birth', '1990-01-01');
  await field('passport-number', 'TEST123'); await field('licence-number', 'TEST456');
  await click(btn(next)); await click(host.querySelector('#fixture-city')!); await click(host.querySelector('#fixture-phone')!);
  await field('home-address', 'Example Address');
}
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('fetch', vi.fn()); host = document.createElement('div'); document.body.append(host); root = createRoot(host); challenge.count = 0; });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe.each(['he', 'en'] as const)('customer details recovery (%s)', locale => {
  const next = locale === 'he' ? 'המשך' : 'Continue';
  const send = locale === 'he' ? 'שליחת הפרטים' : 'Submit details';
  it('rejects invalid email before final confirmation and retains entered values', async () => {
    await render(locale); await toContact(next); await field('email', 'test@example.c'); await click(btn(next));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(locale === 'he' ? 'כתובת אימייל' : 'Email address');
    expect(host.querySelector<HTMLInputElement>('#home-address')?.value).toBe('Example Address');
    expect(fetch).not.toHaveBeenCalled();
    await field('email', 'test@example.com'); await click(btn(next));
    expect(btn(send)).toBeDefined();
  });
  it('refreshes verification after server failure and resubmits the same customer details', async () => {
    await render(locale); await toContact(next); await field('email', 'test@example.com'); await click(btn(next));
    await click(host.querySelector('input[type="checkbox"]')!);
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 503 })).mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'fixture-id' } }), { status: 201 }));
    await click(btn(send)); expect(host.querySelector('[role="alert"]')).not.toBeNull(); expect(challenge.count).toBe(2);
    await click(btn(send)); expect(fetch).toHaveBeenCalledTimes(2);
    const [one, two] = vi.mocked(fetch).mock.calls.map(call => JSON.parse(String(call[1]?.body)));
    expect(one.turnstileToken).not.toBe(two.turnstileToken);
    expect({ ...one, turnstileToken: two.turnstileToken }).toEqual(two);
    expect(host.textContent).toContain('Test Customer');
  });
});
