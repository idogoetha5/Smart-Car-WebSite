import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Vehicle } from '@/types';
import { guidePriceExamples, guideRentalTotal, guideReturnDate } from '@/lib/rental-price-guide';
import type { PricingConfig } from '@/lib/seasonal';
const mock = vi.hoisted(() => ({ fleet: vi.fn(), seasons: vi.fn(), overrides: vi.fn() }));
vi.mock('@/lib/rental-page-data', () => ({getRentalPageVehicles:mock.fleet}));
vi.mock('@/lib/db/pricing', () => ({getActiveSeasons:mock.seasons,getAllOverrides:mock.overrides}));
import GuidePage, { generateMetadata } from '@/app/[locale]/guide/page';
import ServiceExtras from '@/components/content/ServiceExtras';
import { createElement } from 'react';

const vehicle = {id:'small',make:'Kia',model:'Picanto',year:2025,category:'MINI',seats:5,pricePerDay:300,displayPricePerDay:255,minimumDailyPrice:280,pricePerMonth:3000,isAvailable:true,imageUrls:['/images/vehicle-gallery/kia-picanto-2025-front-v2.webp']} as Vehicle;
const config: PricingConfig = {seasons:[],overrides:[]};

describe('dated rental price guide',()=>{
  it('uses booking rates, duration rules and floors, not monthly leasing or teaser prices',()=>{
    expect(guideRentalTotal(vehicle,config,'2026-12-10',1)).toBe(300);
    expect(guideRentalTotal(vehicle,config,'2026-12-10',7)).toBe(2100);
    expect(guideRentalTotal(vehicle,config,'2026-12-10',30)).toBe(8400);
    expect(guideReturnDate('2026-12-30',7)).toBe('2027-01-06');
    expect(guidePriceExamples([vehicle,{...vehicle,id:'unavailable',isAvailable:false,pricePerDay:10}],config,'2026-12-10')).toMatchObject([{id:'small',vehicle:{id:'small'},totals:[300,2100]}]);
  });
  it('prefers the requested examples without changing their real rental rates',()=>{
    const family={...vehicle,id:'corolla',make:'Toyota',model:'Corolla',category:'SEDAN',pricePerDay:400} as Vehicle;
    const large={...vehicle,id:'sienna',make:'Toyota',model:'Sienna',category:'VAN',seats:8,pricePerDay:800} as Vehicle;
    const premium={...vehicle,id:'q5',make:'Audi',model:'Q5',category:'SUV',pricePerDay:1200} as Vehicle;
    const fleet=[vehicle,family,large,premium,{...family,id:'sentra',make:'Nissan',model:'Sentra',pricePerDay:300},{...large,id:'sorento',make:'Kia',model:'Sorento',pricePerDay:600},{...premium,id:'bmw',make:'BMW',model:'X2',pricePerDay:900}];
    expect(guidePriceExamples(fleet,config,'2026-12-10').map(row=>[row.id,row.vehicle.id,row.totals[0]])).toEqual([['small','small',300],['family','corolla',400],['large','sienna',800],['premium','q5',1200]]);
  });
  it('uses the correct rate across a date boundary',()=>{
    const seasons = [{id:'winter',nameHe:'winter',nameEn:'winter',startDate:'2026-12-12',endDate:'2026-12-13',recursAnnually:false,adjustmentPercent:0,fixedPrice:500,priority:1,isActive:true}];
    expect(guideRentalTotal(vehicle,{seasons,overrides:[]},'2026-12-11',3)).toBe(1300);
  });
  it.each(['he','en'])('renders dated vehicle links and matching metadata in %s', async locale=>{
    mock.fleet.mockResolvedValue([vehicle]); mock.seasons.mockResolvedValue([]); mock.overrides.mockResolvedValue([]);
    const html=renderToStaticMarkup(await GuidePage({params:Promise.resolve({locale})}));
    expect(html).not.toContain('Kia Picanto 2025');
    expect(html).toContain('₪300');
    expect(html).toContain('₪2,100');
    expect(html).not.toContain('₪8,400');
    expect(html).not.toMatch(/>30 (days|ימים)</);
    expect(html).toContain(`/${locale}/rental/kia-picanto-2?pickup=`);
    expect(html).toContain(`/${locale}/services/delivery`);
    expect(html).not.toContain('half an hour'); expect(html).not.toContain('חצי שעה');
    const meta=await generateMetadata({params:Promise.resolve({locale})});
    expect(meta.alternates?.canonical).toBe(`/${locale}/guide`);
    expect(meta.openGraph?.description).toBe(meta.description);
    expect(meta.description).not.toMatch(/30 days|30 יום/);
  });
  it('does not display invented prices if a pricing read fails',async()=>{
    mock.fleet.mockResolvedValue([vehicle]); mock.seasons.mockRejectedValue(new Error('unavailable')); mock.overrides.mockResolvedValue([]);
    const html=renderToStaticMarkup(await GuidePage({params:Promise.resolve({locale:'he'})}));
    expect(html).not.toContain('₪300');
    expect(html).not.toContain('₪2,100');
    expect(html).toContain('/he/rental');
  });
  it('renders real fleet images and public price on service pages, with seat-specific search',()=>{
    const v={...vehicle,id:'eight',seats:8,category:'VAN'} as Vehicle;
    const html=renderToStaticMarkup(createElement(ServiceExtras,{type:'8-seater',locale:'he',fleet:[v]}));
    expect(html).toContain('kia-picanto-2025-front-v2.webp');
    expect(html).toContain('₪255');
    expect(html).toContain('/he/rental?seats=8');
    expect(html).toContain('/he/guide');
  });
});
