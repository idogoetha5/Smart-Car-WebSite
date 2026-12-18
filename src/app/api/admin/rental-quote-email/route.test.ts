import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ verify: vi.fn(), render: vi.fn(), send: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'mock' }) }) }));
vi.mock('@/lib/admin-auth', () => ({ verifyAdminToken: mocks.verify }));
vi.mock('@/lib/rental-quote-server', () => ({ renderRentalQuotePdf: mocks.render }));
vi.mock('resend', () => ({ Resend: class { emails = { send: mocks.send }; } }));
import { POST } from './route';
import { bookingDocumentData } from '@/lib/booking-document';
import { addIsoDays, isoToday } from '@/lib/rental-quote';
const valid = () => ({ ...bookingDocumentData({ id: 'mock-booking', customer_name: 'Synthetic', customer_email: 'synthetic@example.test', customer_phone: '0501234567', pickup_date: isoToday(), dropoff_date: addIsoDays(isoToday(), 3), pickup_time: '11:00', return_time: '11:00', pickup_location: 'herzliya', dropoff_location: 'herzliya', total_price: 1500, vehicle: { make:'Toyota', model:'Sienna' } }, 'confirmation'), insuranceCoverage: 'Synthetic test coverage' });
const request = (data: unknown) => new Request('https://www.smartcar.co.il/api/admin/rental-quote-email', { method:'POST', body: JSON.stringify(data) });
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('RESEND_API_KEY','mock'); mocks.verify.mockResolvedValue(true); mocks.render.mockResolvedValue(Buffer.from('synthetic pdf')); mocks.send.mockResolvedValue({ data: { id: 'mock' }, error: null }); });
describe('rental document email', () => {
  it('rejects unauthorized and invalid recipient without rendering or sending', async () => { mocks.verify.mockResolvedValueOnce(false); expect((await POST(request(valid()))).status).toBe(401); expect((await POST(request({...valid(), customerEmail:'invalid'}))).status).toBe(400); expect(mocks.render).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled(); });
  it('sends rendered confirmation to selected recipient with PDF and deterministic idempotency key', async () => { const data = valid(); expect((await POST(request(data))).status).toBe(200); expect(mocks.send.mock.calls[0][0]).toMatchObject({ to:'synthetic@example.test', attachments: expect.arrayContaining([expect.objectContaining({ filename: 'SmartCar_Booking_Confirmation.pdf', contentType:'application/pdf' })]) }); const key = mocks.send.mock.calls[0][1].idempotencyKey; await POST(request(data)); expect(mocks.send.mock.calls[1][1].idempotencyKey).toBe(key); });
  it('allows a confirmed attachment after the link expires while rejecting expired quotations', async () => {
    const data = { ...valid(), validUntil: '2020-01-01' };
    expect((await POST(request({ ...data, documentMode: 'quote' }))).status).toBe(400);
    expect((await POST(request({ ...data, documentMode: 'confirmation' }))).status).toBe(200);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
  it('reports provider failure', async () => { mocks.send.mockResolvedValueOnce({error: {message:'mock'}, data:null}); expect((await POST(request(valid()))).status).toBe(502); });
});
