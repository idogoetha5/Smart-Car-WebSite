import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyAdminToken } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { bookingDocumentData, type BookingDocumentSource } from '@/lib/booking-document';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await verifyAdminToken((await cookies()).get('admin_auth')?.value ?? '')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,150}$/.test(id)) return NextResponse.json({ error: 'Invalid booking' }, { status: 400, headers });
  const mode = new URL(request.url).searchParams.get('mode');
  if (mode !== 'quote' && mode !== 'confirmation') return NextResponse.json({ error: 'Invalid document type' }, { status: 400, headers });
  const { data, error } = await createAdminClient().from('bookings').select('id,vehicle_id,customer_name,customer_email,customer_phone,pickup_date,dropoff_date,pickup_time,return_time,pickup_location,dropoff_location,total_price,total_days,price_per_day,extras,consent_locale,vehicle:vehicles(make,model,year,category,image_urls)').eq('id', id).maybeSingle();
  if (error) return NextResponse.json({ error: 'Unable to load booking' }, { status: 500, headers });
  if (!data) return NextResponse.json({ error: 'Booking not found' }, { status: 404, headers });
  const booking = data as unknown as BookingDocumentSource;
  return NextResponse.json({ document: bookingDocumentData(booking, mode), vehicleId: booking.vehicle ? booking.vehicle_id ?? null : null }, { headers });
}
