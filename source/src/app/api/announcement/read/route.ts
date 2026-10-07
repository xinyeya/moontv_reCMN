import { NextRequest, NextResponse } from 'next/server';

import { getStorage } from '@/lib/db';
import { getEnhancedSession } from '@/lib/enhanced-access.server';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const session = await getEnhancedSession(request);
    if (!session.authenticated || !session.username)
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    const body = await request.json();
    const storage = getStorage();
    const current = await storage.getReleaseAnnouncement?.();
    if (!current || current.id !== body.id)
      return NextResponse.json(
        { error: '公告已更新，请刷新后阅读' },
        { status: 409 }
      );
    if (!storage.setAnnouncementRead)
      return NextResponse.json(
        { error: '当前存储不支持已读记录' },
        { status: 503 }
      );
    await storage.setAnnouncementRead(session.username, current.id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: '保存已读状态失败' }, { status: 500 });
  }
}
