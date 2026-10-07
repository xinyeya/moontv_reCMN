import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';

import { requireAdmin } from '@/lib/admin-auth';
import { getStorage } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    if ((await requireAdmin(request)).role !== 'owner')
      return NextResponse.json(
        { error: '仅站长可以管理公告' },
        { status: 403 }
      );
    const announcement =
      (await getStorage()?.getReleaseAnnouncement?.()) || null;
    return NextResponse.json(
      { announcement },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const message = (error as Error).message;
    return NextResponse.json(
      { error: '无法读取公告' },
      {
        status:
          message === 'UNAUTHORIZED'
            ? 401
            : message === 'FORBIDDEN'
            ? 403
            : 500,
      }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    if ((await requireAdmin(request)).role !== 'owner')
      return NextResponse.json(
        { error: '仅站长可以发布公告' },
        { status: 403 }
      );
    const body = await request.json();
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!title || title.length > 100 || !content || content.length > 10000)
      return NextResponse.json(
        { error: '标题需为1–100字，正文需为1–10000字' },
        { status: 400 }
      );
    const storage = getStorage();
    if (!storage?.setReleaseAnnouncement)
      return NextResponse.json(
        { error: '当前存储不支持公告发布' },
        { status: 503 }
      );
    const announcement = {
      id: randomUUID(),
      title,
      content,
      publishedAt: Date.now(),
    };
    await storage.setReleaseAnnouncement(announcement);
    return NextResponse.json(
      { announcement },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const message = (error as Error).message;
    return NextResponse.json(
      { error: '发布公告失败' },
      {
        status:
          message === 'UNAUTHORIZED'
            ? 401
            : message === 'FORBIDDEN'
            ? 403
            : 500,
      }
    );
  }
}
