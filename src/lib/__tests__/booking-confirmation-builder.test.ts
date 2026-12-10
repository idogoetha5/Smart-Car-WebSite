// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RentalQuoteData } from '@/lib/rental-quote';

const draft = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => ({ bookingId: '' }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search.bookingId ? { bookingId: search.bookingId } : {}) }));
vi.mock('@/lib/use-quote-draft', () => ({ useQuoteDraft: draft }));
vi.mock('next-intl', () => ({ useLocale: () => 'he' }));
import BookingConfirmationsPage from '@/app/[locale]/admin/(protected)/booking-confirmations/page';
import { RentalQuoteBuilder } from '@/app/[locale]/admin/(protected)/rental-quotes/page';
import { bookingDocumentData } from '@/lib/booking-document';

let root: Root;
let container: HTMLDivElement;
let fetchMock: ReturnType<typeof vi.fn>;
const currentData = () => draft.mock.calls.at(-1)![1] as RentalQuoteData;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => [] }));
  vi.stubGlobal('fetch', fetchMock);
  search.bookingId = '';
  draft.mockReset();
  draft.mockReturnValue({ discard: vi.fn(), storageError: false });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('dedicated booking confirmation flow', () => {
  it('opens directly as a confirmation with an independent draft and no quote switch', async () => {
    await act(async () => root.render(createElement(BookingConfirmationsPage)));
    expect(container.querySelector('h1')?.textContent).toBe('אישור הזמנה סופי');
    expect(currentData().documentMode).toBe('confirmation');
    expect(draft.mock.calls.at(-1)![0]).toBe('rental-confirmation');
    expect(container.textContent).not.toContain('הפוך לאישור הזמנה');
    expect(container.textContent).toContain('אישור הזמנה חדש');
    expect(container.querySelector('#rental-vehicles')?.className).not.toContain('lg:block');
  });

  it('keeps the original rental quotation flow available', async () => {
    await act(async () => root.render(createElement(RentalQuoteBuilder, { adminLocale: 'en' })));
    expect(currentData().documentMode).toBe('quote');
    expect(draft.mock.calls.at(-1)![0]).toBe('rental');
    expect(container.textContent).toContain('Create as booking confirmation and deal summary');
    expect(container.querySelector('#rental-vehicles')?.className).toContain('lg:block');
  });

  it('blocks skipping required details and sends the restored document as a confirmation', async () => {
    await act(async () => root.render(createElement(BookingConfirmationsPage)));
    const review = Array.from(container.querySelectorAll('nav button')).find(b => b.textContent?.includes('בדיקה ושליחה'))!;
    await act(async () => (review as HTMLButtonElement).click());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('יש למלא');
    expect(fetchMock.mock.calls.every(args => args[0] === '/api/admin/vehicles')).toBe(true);

    const restore = draft.mock.calls.at(-1)![3] as (data: RentalQuoteData) => void;
    await act(async () => restore({
      ...currentData(), documentMode: 'quote', customerName: 'Fictional test', customerPhone: '0501234567',
      pickupLocation: 'תל אביב', returnLocation: 'הרצליה', insuranceCoverage: 'כיסוי שסוכם לבדיקה',
      vehicles: [{ ...currentData().vehicles[0], name: 'Test car', dailyPrice: 200 }],
    }));
    expect(currentData().documentMode).toBe('confirmation');
    await act(async () => (review as HTMLButtonElement).click());
    expect(container.textContent).toContain('האישור מוכן לבדיקה');
    const popup = { opener: null, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    fetchMock.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => url.includes('whatsapp') ? { whatsappUrl: 'https://wa.me/972501234567?text=test' } : [] }));
    const send = Array.from(container.querySelectorAll('button')).filter(b => b.textContent?.includes('שליחת האישור ב־WhatsApp')).at(-1)!;
    await act(async () => send.click());
    const sent = fetchMock.mock.calls.find(args => args[0] === '/api/admin/rental-quote-whatsapp')!;
    expect(sent).toBeDefined();
    expect(JSON.parse(sent[1].body).documentMode).toBe('confirmation');
    expect(JSON.parse(sent[1].body).customerName).toBe('Fictional test');
    expect(popup.location.href).toContain('https://wa.me/');
  });

  it('keeps an English booking document and its default terms in English in the Hebrew admin', async () => {
    const data = bookingDocumentData({ id:'english-booking', consent_locale:'en', vehicle:{make:'Kia',model:'Picanto'}, pickup_date:'2026-12-10', dropoff_date:'2026-12-11' }, 'quote');
    await act(async () => root.render(createElement(RentalQuoteBuilder, { adminLocale:'he', initialData:data, bookingId:'english-booking' })));
    expect(currentData()).toMatchObject({locale:'en', deposit:'Based on the vehicle group and rental terms', mileageAllowance:'Based on the rental period and quotation terms', fuelPolicy:'Return with the same fuel level as received'});
  });

  it('loads only the selected booking into an isolated document and never sends on open', async () => {
    search.bookingId = 'synthetic-id';
    const data = bookingDocumentData({ id: search.bookingId, customer_name: 'Synthetic guest', customer_phone: '0501234567', customer_email: 'guest@example.test', pickup_date: '2026-12-10', dropoff_date: '2026-12-13', pickup_time: '11:00', return_time: '11:00', pickup_location: 'herzliya', dropoff_location: 'herzliya', total_price: 1455, price_per_day: 485, vehicle:{make:'Jaecoo',model:'7',year:2025,image_urls:['/images/vehicle-gallery/jaecoo-7-2025-front-v2.webp']} }, 'confirmation');
    fetchMock.mockImplementation(async (path) => ({ ok:true, status:200, json:async () => String(path).includes('/document?') ? {document:data,vehicleId:'booked-variant'} : [{id:'other-variant',make:'Jaecoo',model:'7',year:2025,price_per_day:999},{id:'booked-variant',make:'Jaecoo',model:'7',year:2025,price_per_day:800}] }));
    await act(async () => root.render(createElement(BookingConfirmationsPage)));
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/bookings/synthetic-id/document?mode=confirmation', expect.objectContaining({ cache:'no-store' }));
    expect(currentData()).toMatchObject({ customerName:'Synthetic guest', customerEmail:'guest@example.test', pickupDate:'2026-12-10', documentMode:'confirmation', vehicles:[{name:'Jaecoo 7',dailyPrice:485}] });
    expect(draft.mock.calls.at(-1)![4]).toBe(false);
    expect(container.querySelector<HTMLSelectElement>('#rental-vehicles select')?.value).toBe('booked-variant');
    expect(container.querySelector('#rental-vehicles img[alt="Jaecoo 7"]')?.getAttribute('src')).toBe('https://www.smartcar.co.il/images/vehicle-gallery/jaecoo-7-2025-front-v2.webp');
    expect(container.textContent).toContain('רכב מהמאגר');
    expect(currentData().vehicles[0].dailyPrice).toBe(485);
    expect(container.textContent).toContain('פרטי ההזמנה מולאו אוטומטית');
    expect(fetchMock.mock.calls.every(args => !String(args[0]).includes('quote-email') && !String(args[0]).includes('quote-whatsapp'))).toBe(true);
  });

});
