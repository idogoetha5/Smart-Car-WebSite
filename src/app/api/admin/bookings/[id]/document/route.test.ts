import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ verify:vi.fn(), select:vi.fn(), eq:vi.fn(), single:vi.fn(), create:vi.fn() }));
vi.mock('next/headers', () => ({cookies: async () => ({get: () => ({value:'mock'})})}));
vi.mock('@/lib/admin-auth', () => ({verifyAdminToken:mocks.verify}));
vi.mock('@/lib/supabase/server', () => ({createAdminClient:mocks.create}));
import { GET } from './route';
const params = {params:Promise.resolve({id:'synthetic-id'})};
const request = (mode='quote') => new Request(`https://www.smartcar.co.il/api/admin/bookings/synthetic-id/document?mode=${mode}`);
beforeEach(() => { vi.clearAllMocks(); mocks.verify.mockResolvedValue(true); mocks.create.mockReturnValue({from:()=>({select:mocks.select})}); mocks.select.mockReturnValue({eq:mocks.eq}); mocks.eq.mockReturnValue({maybeSingle:mocks.single}); mocks.single.mockResolvedValue({ data:{ id:'synthetic-id',vehicle_id:'exact-picanto-id',customer_name:'Synthetic',customer_phone:'0501234567',total_price:255,pickup_date:'2026-12-10',dropoff_date:'2026-12-11',vehicle:{make:'Kia',model:'Picanto',image_urls:['/images/vehicle-gallery/kia-picanto-2025-front-v2.webp']} },error:null }); });
describe('booking document API', () => {
  it('does not query anything if unauthorized or request is invalid', async () => { mocks.verify.mockResolvedValueOnce(false); expect((await GET(request(), params)).status).toBe(401); expect((await GET(request('invalid'),params)).status).toBe(400); expect(mocks.create).not.toHaveBeenCalled(); });
  it('returns only preferred document fields, no cache and one matching booking', async () => { const r=await GET(request('confirmation'),params); expect(r.status).toBe(200); expect(r.headers.get('cache-control')).toContain('no-store'); expect(mocks.eq).toHaveBeenCalledWith('id','synthetic-id'); expect(mocks.select.mock.calls[0][0]).not.toContain('customer_id_number'); expect(await r.json()).toMatchObject({vehicleId:'exact-picanto-id',document:{documentMode:'confirmation',customerName:'Synthetic',vehicles:[{name:'Kia Picanto',dailyPrice:255,imageUrl:'https://www.smartcar.co.il/images/vehicle-gallery/kia-picanto-2025-front-v2.webp'}]}}); });
  it('does not silently load a different booking when missing', async () => {mocks.single.mockResolvedValueOnce({data:null,error:null}); expect((await GET(request(),params)).status).toBe(404);});
});
