import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const m=vi.hoisted(()=>({authorize:vi.fn(),from:vi.fn(),select:vi.fn(),eq:vi.fn(),order:vi.fn()}));
vi.mock('@/lib/supabase/server',()=>({createAdminClient:()=>({from:m.from})}));
vi.mock('@/lib/driver-route-auth',()=>({requireDriverOrAdmin:m.authorize}));
import { GET as publicFleet } from '@/app/api/vehicles/route';
import { GET as staffFleet } from '@/app/api/driver/vehicles/route';
beforeEach(()=>{vi.clearAllMocks();m.authorize.mockResolvedValue({ok:true});const query={select:m.select,eq:m.eq,order:m.order,then:(resolve:(v:unknown)=>void)=>resolve({data:[],error:null})};m.from.mockReturnValue(query);m.select.mockReturnValue(query);m.eq.mockReturnValue(query);m.order.mockReturnValue(query);});
describe('separate catalogue publication and internal rental matching',()=>{
  it.each(['','?available=false','?available=true'])('public list always honours deliberate website visibility (%s)',async suffix=>{
    const r=await publicFleet(new NextRequest('https://www.smartcar.co.il/api/vehicles'+suffix));
    expect(r.status).toBe(200);
    expect(m.eq).toHaveBeenCalledWith('is_available',true);
    expect(m.select.mock.calls[0][0]).not.toContain('license_plate');
  });
  it('lets authenticated staff choose any internal fleet record, not just published vehicles',async()=>{
    const r=await staffFleet();expect(r.status).toBe(200);expect(m.eq).not.toHaveBeenCalled();expect(m.select.mock.calls[0][0]).toContain('license_plate');
  });
  it('does not expose internal fleet data to unauthenticated callers',async()=>{
    m.authorize.mockResolvedValueOnce({ok:false});expect((await staffFleet()).status).toBe(401);expect(m.from).not.toHaveBeenCalled();
  });
});
