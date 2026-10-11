import { NextRequest, NextResponse } from 'next/server';

import { getEnhancedSession } from '@/lib/enhanced-access.server';
import { getOnlinePresence } from '@/lib/online-presence';
import { ONLINE_STATS_ENABLED } from '@/lib/online-settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  if (!ONLINE_STATS_ENABLED) return NextResponse.json({ error: '在线统计已关闭' }, { status: 404 });
  const session = await getEnhancedSession(request);
  if (!session.authenticated) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  if (!session.owner) return NextResponse.json({ error: '仅站长可查看在线用户' }, { status: 403 });
  const presence = getOnlinePresence();
  const self = presence.users.some(user => user.username === (session.username || process.env.USERNAME));
  return NextResponse.json({ ...presence, otherOnline: presence.online - Number(self) }, { headers: { 'Cache-Control': 'no-store' } });
}
