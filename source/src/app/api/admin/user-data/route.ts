/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { activityForDisplay } from '@/lib/activity';
import { requireAdmin } from '@/lib/admin-auth';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const viewer = await requireAdmin(request);
    if (viewer.role !== 'owner') {
      return NextResponse.json(
        { error: '仅站长可以查看用户数据' },
        { status: 403 }
      );
    }
    const username = request.nextUrl.searchParams.get('username')?.trim();
    if (!username) {
      return NextResponse.json({ error: '缺少用户名' }, { status: 400 });
    }

    const config = await getConfig();
    const user = config.UserConfig.Users.find(
      (item) => item.username === username
    );
    if (!user) {
      return NextResponse.json({ error: '用户不存在' }, { status: 404 });
    }

    const storage = getStorage();
    const [playRecordMap, favoriteMap, downloads, activities] =
      await Promise.all([
        storage.getAllPlayRecords(username),
        storage.getAllFavorites(username),
        storage.getDownloadRecords?.(username) || Promise.resolve([]),
        storage.getActivityLogs?.(username, 300) || Promise.resolve([]),
      ]);

    const playRecords = Object.entries(playRecordMap)
      .map(([key, value]) => ({ key, ...value }))
      .sort((a, b) => b.save_time - a.save_time);
    const favorites = Object.entries(favoriteMap)
      .map(([key, value]) => ({ key, ...value }))
      .sort((a, b) => b.save_time - a.save_time);

    return NextResponse.json(
      {
        user,
        canViewLoginIp: viewer.role === 'owner',
        summary: {
          playRecords: playRecords.length,
          favorites: favorites.length,
          downloads: downloads.length,
          activities: activities.length,
        },
        playRecords,
        favorites,
        downloads,
        activities: activities.map((log) =>
          activityForDisplay(log, viewer.role)
        ),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('读取用户数据失败:', error);
    const message = (error as Error).message;
    return NextResponse.json(
      {
        error:
          message === 'UNAUTHORIZED'
            ? '未登录'
            : message === 'FORBIDDEN'
            ? '权限不足'
            : '读取用户数据失败',
      },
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
