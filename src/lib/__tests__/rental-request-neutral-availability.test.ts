// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import he from '@/messages/he.json';
import en from '@/messages/en.json';
const mock = vi.hoisted(() => ({ available: null as boolean | null, checking: false, check: vi.fn(), locale: 'he' }));
vi.mock('@/hooks/useAvailability', () => ({useAvailability: () => ({available:mock.available,isChecking:mock.checking,checkAvailability:mock.check})}));
vi.mock('next-intl', () => ({useTranslations:()=> (key: keyof typeof he.booking) => (mock.locale === 'he' ? he : en).booking[key]}));
import { AvailabilityChecker } from '@/components/booking/AvailabilityChecker';
let host: HTMLDivElement; let root: ReturnType<typeof createRoot>;
beforeEach(()=>{vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);host=document.createElement('div');document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});
describe('online inventory is never presented as physical availability',()=>{
  it.each(['he','en'])('shows the same request message for available, exhausted, unknown and loading (%s)',async locale=>{
    mock.locale=locale;
    const messages=locale==='he'?he:en;
    const results: Array<[boolean|null,boolean]>=[[true,false],[false,false],[null,false],[null,true]];
    const onResult=vi.fn();
    for(const [available,checking] of results){
      mock.available=available;mock.checking=checking;
      await act(async()=>root.render(createElement(AvailabilityChecker,{vehicleId:'test-vehicle',pickupDate:'2030-01-01',dropoffDate:'2030-01-02',onResult})));
      expect(host.textContent).toBe(messages.booking.available_message);
      expect(host.querySelector('[role="status"]')?.className).not.toMatch(/red|amber/);
    }
    expect(onResult).toHaveBeenCalledWith(false);
  });
});
