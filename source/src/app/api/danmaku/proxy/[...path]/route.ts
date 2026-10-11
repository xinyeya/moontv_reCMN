import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function forward(request: NextRequest, context: { params: { path: string[] } }) {
  const route = context.params.path.join('/');
  const allowed = request.method === 'POST'
    ? route === 'api/v2/match'
    : /^(api\/v2\/search\/(anime|episodes)|api\/v2\/(bangumi|comment)\/[^/]+)$/.test(route);
  if (!allowed) return NextResponse.json({ error: '不支持的弹幕接口' }, { status: 404 });

  try {
    let config: { baseUrl?: string; token?: string } = {};
    try {
      config = JSON.parse(await readFile(path.join(process.cwd(), 'config', 'danmaku-auth.json'), 'utf8'));
    } catch {
      // Environment variables can supply configuration without a bundled file.
    }
    const baseUrl = process.env.DANMU_API_URL || config.baseUrl || 'https://danmu.xinyehome.top';
    const token = process.env.DANMU_API_TOKEN ?? config.token;
    if (!token) return NextResponse.json({ error: '服务端尚未配置弹幕 TOKEN' }, { status: 503 });
    const base = new URL(baseUrl);
    if (!['http:', 'https:'].includes(base.protocol)) throw new Error('Invalid endpoint');
    base.pathname = `${base.pathname.replace(/\/+$/, '')}/${encodeURIComponent(token)}/${route}`;
    base.search = request.nextUrl.search;
    const response = await fetch(base, {
      method: request.method,
      headers: { 'Content-Type': 'application/json' },
      body: request.method === 'POST' ? await request.text() : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    return new NextResponse(response.body, {
      status: response.status,
      headers: {
        'Content-Type': response.headers.get('content-type') || 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json({ error: '弹幕服务连接失败' }, { status: 502 });
  }
}

export const GET = forward;
export const POST = forward;
