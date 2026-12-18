import { NextResponse } from 'next/server';
import { requireDriverOrAdmin } from '@/lib/driver-route-auth';
import { verifyInspectionToken } from '@/lib/inspection-link';
import { documentLink, shortenInspectionPdfToken } from '@/lib/quote-short-link';

const headers = { 'Cache-Control': 'private, no-store' };

// Only shorten an existing signed PDF link at the moment the driver shares it.
// Never issue a fresh grant or create rows when the dashboard polls.
export async function POST(request: Request) {
  if (!(await requireDriverOrAdmin()).ok) return NextResponse.json({}, { status: 401, headers });
  const body = await request.json().catch(() => null);
  const token = body?.token;
  if (typeof token !== 'string' || token.length > 256 || !verifyInspectionToken(token).valid) {
    return NextResponse.json({}, { status: 400, headers });
  }
  try {
    const alias = await shortenInspectionPdfToken(token);
    const origin = process.env.NEXT_PUBLIC_APP_URL?.trim() || 'https://www.smartcar.co.il';
    return NextResponse.json({ url: documentLink(origin, 'report', alias) }, { headers });
  } catch {
    return NextResponse.json({}, { status: 503, headers });
  }
}
