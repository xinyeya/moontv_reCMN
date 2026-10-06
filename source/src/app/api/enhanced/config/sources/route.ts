/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/enhanced/lib/auth';
import { getAvailableApiSites, getCacheTime } from '@/enhanced/lib/config';

export const dynamic = 'force-dynamic';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const auth = getAuthInfoFromCookie(request);
    const username = auth?.username;
    const sites = await getAvailableApiSites(username);
    const cacheTime = await getCacheTime();
    return NextResponse.json(sites, {
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('获取按用户过滤的视频源失败:', error);
    return NextResponse.json(
      { error: '获取视频源失败' },
      { status: 500 }
    );
  }
}