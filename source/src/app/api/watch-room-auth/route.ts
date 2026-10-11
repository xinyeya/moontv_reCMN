import { createHmac } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

import { getEnhancedSession } from '@/lib/enhanced-access.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  const session = await getEnhancedSession(request);
  if (!session.authenticated || !process.env.PASSWORD) return NextResponse.json({ error: '请先登录猫影' }, { status: 401 });
  const payload = Buffer.from(JSON.stringify({ name: session.username || process.env.USERNAME || '观众', allowed: session.canCreateRoom, exp: Date.now() + 300000 })).toString('base64url');
  const signature = createHmac('sha256', process.env.PASSWORD).update(payload).digest('hex');
  return NextResponse.json({ token: `${payload}.${signature}`, username: session.username || process.env.USERNAME || '观众' }, { headers: { 'Cache-Control': 'no-store' } });
}
