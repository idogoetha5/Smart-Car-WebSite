// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReviewsSection from '@/components/home/ReviewsSection';

vi.mock('@/components/ui/Turnstile', () => ({default:()=>null}));
let container: HTMLDivElement; let root: ReturnType<typeof createRoot>;
beforeEach(()=>{ vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true); container=document.createElement('div'); document.body.append(container); root=createRoot(container); });
afterEach(async()=>{await act(async()=>root.unmount());container.remove();vi.unstubAllGlobals();});
describe('customer review integrity',()=>{
  it.each([true,false])('renders no invented rating or review for empty/failed response (%s)',async ok=>{
    vi.stubGlobal('fetch',vi.fn(async()=>({ok,json:async()=>({data:[]})})));
    await act(async()=>root.render(createElement(ReviewsSection,{locale:'he'})));
    expect(container.querySelector('[role="img"]')).toBeNull();
    expect(container.textContent).not.toContain('5.0');
    expect(container.querySelector('blockquote')).toBeNull();
    expect(container.textContent).toContain('כתוב ביקורת');
  });
  it('uses only approved API results for the displayed score',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({data:[{id:'1',name:'Test',rating:4,text:'Review',date:'2026-12-09'}]})})));
    await act(async()=>root.render(createElement(ReviewsSection,{locale:'en'})));
    expect(container.textContent).toContain('4.0');
    expect(container.querySelector('blockquote')?.textContent).toContain('Review');
    expect(container.textContent).not.toContain('5.0');
  });
});
