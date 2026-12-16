import { audit } from '@/lib/office-audit';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/server';
import { verifyAdminToken } from '@/lib/admin-auth';
import { requireManagerOrAdmin } from '@/lib/driver-route-auth';

async function checkAuth() {
  const cookieStore = await cookies();
  return verifyAdminToken(cookieStore.get('admin_auth')?.value ?? '');
}

export async function GET() {
  if (!(await requireManagerOrAdmin()).ok) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const supabase = createAdminClient();
  const { data, error } = await supabase.from('vehicles').select('*').order('make');
  if (error) { console.error(error.message); return NextResponse.json({ error: 'שגיאת שרת, נסה שוב' }, { status: 500 }); }
  return NextResponse.json(data ?? []);
}

const ALLOWED_CATEGORIES = ['MINI','ECONOMY','COMPACT','SEDAN','CROSSOVER','SUV','LUXURY','VAN','ELECTRIC','COMMERCIAL'];
const ALLOWED_FUEL = ['GASOLINE','DIESEL','ELECTRIC','HYBRID'];
const ALLOWED_TRANSMISSION = ['AUTOMATIC','MANUAL'];

export async function POST(request: Request) {
  if (!await checkAuth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const supabase = createAdminClient();
  const body = await request.json();
  if (body.category && !ALLOWED_CATEGORIES.includes(body.category)) {
    return NextResponse.json({ error: 'Invalid category' }, { status: 400 });
  }
  if (body.fuel_type && !ALLOWED_FUEL.includes(body.fuel_type)) {
    return NextResponse.json({ error: 'Invalid fuel_type' }, { status: 400 });
  }
  if (body.transmission && !ALLOWED_TRANSMISSION.includes(body.transmission)) {
    return NextResponse.json({ error: 'Invalid transmission' }, { status: 400 });
  }
  // Explicit allowlist rather than insert(body). Passing the request body
  // straight through under the service role is mass assignment: any column
  // the table gains later becomes writable from this endpoint without anyone
  // deciding it should be, including ones the admin UI never exposes.
  const allowed = [
    'make', 'model', 'year', 'category', 'fuel_type', 'transmission',
    'price_per_day', 'price_per_month', 'seats', 'doors', 'image_urls', 'is_available',
    'display_price_per_day', 'minimum_daily_price',
    'is_featured', 'total_units', 'deposit_amount', 'color_he', 'color_en',
    'description_he', 'description_en', 'features', 'license_plate',
  ] as const;

  // The database requires this column; zero means no separate monthly price.
  const monthlyPrice = body.price_per_month ?? 0;
  if (typeof monthlyPrice !== 'number' || !Number.isFinite(monthlyPrice) || monthlyPrice < 0) {
    return NextResponse.json({ error: 'מחיר לחודש חייב להיות מספר לא שלילי' }, { status: 400 });
  }
  const payload: Record<string, unknown> = {};
  for (const field of ['display_price_per_day', 'minimum_daily_price']) {
    if (body[field] != null && (typeof body[field] !== 'number' || !Number.isFinite(body[field]) || body[field] <= 0)) {
      return NextResponse.json({ error: 'המחיר חייב להיות מספר חיובי' }, { status: 400 });
    }
  }
  for (const key of allowed) {
    if (body[key] !== undefined) payload[key] = body[key];
  }

  payload.price_per_month = monthlyPrice;

  if (!payload.make || !payload.model) {
    return NextResponse.json({ error: 'make and model are required' }, { status: 400 });
  }

  const { data, error } = await supabase.from('vehicles').insert(payload).select().single();
  if (error) { console.error(error.message); return NextResponse.json({ error: 'שגיאת שרת, נסה שוב' }, { status: 500 }); }
  revalidatePath('/', 'layout');
  await audit('הוספת רכב',data?.id);
  return NextResponse.json(data);
}
