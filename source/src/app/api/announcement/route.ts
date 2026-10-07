import { NextRequest, NextResponse } from 'next/server';

import { getStorage } from '@/lib/db';
import { getEnhancedSession } from '@/lib/enhanced-access.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const storage = getStorage();
    const announcement = (await storage?.getReleaseAnnouncement?.()) || null;
    const session = request.cookies.get('auth')
      ? await getEnhancedSession(request)
      : null;
    const reader = session?.authenticated ? session.username : undefined;
    const readId = reader ? await storage?.getAnnouncementRead?.(reader) : null;
    return NextResponse.json(
      {
        announcement,
        read: Boolean(announcement && readId === announcement.id),
        reader: reader || null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: '读取公告失败' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
