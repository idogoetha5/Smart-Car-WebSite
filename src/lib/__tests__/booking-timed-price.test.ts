import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({ insert:vi.fn(), customer:vi.fn(), office:vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({createAdminClient:() => ({
  from:(table:string) => table === 'vehicles'
    ? { select:() => ({ eq:() => ({ single:async () => ({ data:{make:'Test',model:'Car',year:2025,price_per_day:200,minimum_daily_price:100,category:'SEDAN',is_available:true},error:null }) }) }) }
    : { insert:(rows:Record<string,unknown>[]) => {m.insert(rows);return {select:() => ({ single:async () => ({ data:{...rows[0],id:'test-only-booking'},error:null }) })};} },
})}));
vi.mock('@/lib/ratelimit',()=>({checkRateLimit:async()=>({success:true})}));
vi.mock('@/lib/turnstile',()=>({verifyTurnstile:async()=>true}));
vi.mock('@/lib/db/pricing',()=>({getActiveSeasons:async()=>[],getOverridesForVehicle:async()=>[]}));
vi.mock('@/lib/booking-customer-email',()=>({sendBookingCustomerEmail:m.customer}));
vi.mock('@/lib/email-delivery',()=>({sendTemplateEmail:m.office}));
import { POST } from '@/app/api/bookings/route';

describe('timed booking server price', () => {
  beforeEach(()=>{vi.clearAllMocks();m.customer.mockResolvedValue({ok:true});m.office.mockResolvedValue({ok:true});});
  it.each([['08:00','18:00',3],['08:00','08:00',2],['08:00','07:30',2]])('uses %s to %s for %i billed days in storage and office mail', async (pickup, returned, days) => {
    const req = new NextRequest('https://example.test/api/bookings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
      vehicleId:'synthetic',customerName:'Test Customer',customerEmail:'test@example.test',customerPhone:'+972501234567',driverAgeRange:'24-plus',
      pickupDate:'2030-12-29',dropoffDate:'2030-12-31',pickupLocation:'herzliya',dropoffLocation:'telaviv',
      pickup_time:pickup,return_time:returned,agreeTerms:true,locale:'he',extras:['baby_seat'],totalPrice:1,
    })});
    const result = await POST(req);
    expect(result.status).toBe(201);
    expect(m.insert).toHaveBeenCalledWith([expect.objectContaining({total_days:days,total_price:220*days,price_per_day:200,pickup_time:pickup,return_time:returned})]);
    expect(m.office).toHaveBeenCalledWith(expect.objectContaining({params:expect.objectContaining({total_days:String(days),mileage_allowance:expect.stringContaining(String(days*200)),total_price:expect.stringContaining(String(days*220))})}));
    expect(m.customer).toHaveBeenCalledTimes(1);
  });
});
