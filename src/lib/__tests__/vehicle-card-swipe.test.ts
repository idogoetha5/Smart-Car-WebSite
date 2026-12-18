// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import VehicleCard from '@/components/catalog/VehicleCard';
import type { Vehicle } from '@/types';

let locale = 'he';
vi.mock('next-intl', () => ({ useLocale: () => locale, useTranslations: () => (key: string) => key }));
vi.mock('@/hooks/usePricingConfig', () => ({ usePricingConfig: () => ({ config: { seasons: [], overrides: [] } }) }));
vi.mock('next/image', () => ({ default: ({ src }: { src: string }) => createElement('img', { src }) }));
vi.mock('next/link', () => ({ default: 'a' }));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); });

function render(count = 3) {
  const vehicle = { id: 'demo', make: 'Demo', model: 'Car', category: 'MINI', pricePerDay: 200,
    imageUrls: ['/a.jpg', '/b.jpg', '/c.jpg'].slice(0, count) } as Vehicle;
  act(() => root.render(createElement(VehicleCard, { vehicle })));
  return host.querySelector('a > span > span');
}
function pointer(target: Element, type: string, x: number, y = 0, primary = true) {
  const event = new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch',
    pointerId: primary ? 1 : 2, isPrimary: primary, button: 0, clientX: x, clientY: y });
  act(() => { target.dispatchEvent(event); });
  expect(event.defaultPrevented).toBe(false);
}
function allowsClick(target: Element) {
  const click = new MouseEvent('click', { bubbles: true, cancelable: true });
  target.dispatchEvent(click);
  return !click.defaultPrevented;
}
const image = () => host.querySelector('img')?.getAttribute('src');

it.each(['he', 'en'])('swipes both ways, wraps, and keeps the next tap navigable in %s', language => {
  locale = language;
  const photo = render()!;
  expect(host.querySelector('a')?.getAttribute('draggable')).toBe('false');
  expect(photo.getAttribute('style')).toContain('pan-y pinch-zoom');
  for (const dx of [100, -100]) {
    pointer(photo, 'pointerdown', 150);
    pointer(photo, 'pointerup', 150 + dx, 12);
    expect(allowsClick(photo)).toBe(false);
    expect(image()).toBe(dx < 0 ? '/a.jpg' : language === 'he' ? '/b.jpg' : '/c.jpg');
    expect(allowsClick(host.querySelector('a')!)).toBe(true);
  }
  pointer(photo, 'pointerdown', 150);
  pointer(photo, 'pointerup', 153, 4);
  expect(allowsClick(photo)).toBe(true);
});
it('leaves vertical scroll, diagonals, pinch, short drags and cancellation alone', () => {
  const photo = render()!;
  for (const [x, y] of [[10, 120], [80, 75], [20, 1]]) {
    pointer(photo, 'pointerdown', 0);
    pointer(photo, 'pointerup', x, y);
    expect(allowsClick(photo)).toBe(false);
  }
  pointer(photo, 'pointerdown', 0);
  pointer(photo, 'pointercancel', 70);
  pointer(photo, 'pointerup', 100);
  pointer(photo, 'pointerdown', 0);
  pointer(photo, 'pointerdown', 50, 0, false);
  pointer(photo, 'pointerup', 100);
  expect(image()).toBe('/a.jpg');
});
it('keeps a single photo a simple link', () => { expect(render(1)).toBeNull(); });
