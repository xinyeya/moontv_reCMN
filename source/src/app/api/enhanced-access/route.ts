import { NextRequest, NextResponse } from 'next/server';

import { getEnhancedSession } from '@/lib/enhanced-access.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await getEnhancedSession(request);
  return NextResponse.json(session, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
