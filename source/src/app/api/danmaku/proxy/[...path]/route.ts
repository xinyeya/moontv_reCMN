import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { fetchDanmakuUpstream } from '@/lib/danmaku-upstream';

import { getConfig } from '@/enhanced/lib/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function forward(
  request: NextRequest,
  context: { params: { path: string[] } }
) {
  const route = context.params.path.join('/');
  const allowed =
    request.method === 'POST'
      ? route === 'api/v2/match'
      : /^(api\/v2\/search\/(anime|episodes)|api\/v2\/(bangumi|comment)\/[^/]+)$/.test(
          route
        );
  if (!allowed)
    return NextResponse.json({ error: '不支持的弹幕接口' }, { status: 404 });

  try {
    let config: { baseUrl?: string; token?: string } = {};
    try {
      config = JSON.parse(
        await readFile(
          path.join(process.cwd(), 'config', 'danmaku-auth.json'),
          'utf8'
        )
      );
    } catch {
      // Environment variables can supply configuration without a bundled file.
    }
    const baseUrl =
      process.env.DANMU_API_URL ||
      config.baseUrl ||
      'https://danmu.xinyehome.top';
    const token = process.env.DANMU_API_TOKEN ?? config.token;
    const siteConfig = (await getConfig()).SiteConfig;
    const base = new URL(siteConfig.DanmakuApiBaseUrl || baseUrl);
    if (!['http:', 'https:'].includes(base.protocol))
      throw new Error('Invalid endpoint');
    const requiresToken = /^danmu\.xinyehome\.top$/i.test(base.hostname);
    if (requiresToken && token)
      base.pathname = `${base.pathname.replace(
        /\/+$/,
        ''
      )}/${encodeURIComponent(token)}`;
    base.pathname = `${base.pathname.replace(/\/+$/, '')}/${route}`;
    base.search = request.nextUrl.search;
    const body = request.method === 'POST' ? await request.text() : undefined;
    const response = await fetchDanmakuUpstream({
      mode: siteConfig.DanmakuSourceMode || 'public-fallback',
      selfUrl: base.toString(),
      selfAvailable: !requiresToken || !!token,
      route,
      search: request.nextUrl.search,
      init: {
        method: request.method,
        headers: { 'Content-Type': 'application/json' },
        body,
        cache: 'no-store',
        redirect: 'error',
      },
    });
    return new NextResponse(response.body, {
      status: response.status,
      headers: {
        'Content-Type':
          response.headers.get('content-type') || 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json({ error: '弹幕服务连接失败' }, { status: 502 });
  }
}

export const GET = forward;
export const POST = forward;
