/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

interface IkunDanmakuRecord {
  [index: number]: unknown;
}

const IKUN_PLAYER_ORIGIN = 'https://www.ikdmjx.com';

export async function GET(request: NextRequest) {
  const videoUrl = request.nextUrl.searchParams.get('url');

  if (!videoUrl || videoUrl.length > 4096) {
    return NextResponse.json({ comments: [] }, { status: 400 });
  }

  let parsedVideoUrl: URL;
  try {
    parsedVideoUrl = new URL(videoUrl);
  } catch {
    return NextResponse.json({ comments: [] }, { status: 400 });
  }

  if (
    parsedVideoUrl.protocol !== 'https:' ||
    !/\.m3u8$/i.test(parsedVideoUrl.pathname)
  ) {
    return NextResponse.json({ comments: [] }, { status: 400 });
  }

  try {
    const playerUrl = new URL('/', IKUN_PLAYER_ORIGIN);
    playerUrl.searchParams.set('url', videoUrl);

    const playerResponse = await fetch(playerUrl, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    if (!playerResponse.ok) {
      return NextResponse.json({ comments: [] });
    }

    const html = await playerResponse.text();
    const config =
      html.match(/var\s+config\s*=\s*\{([\s\S]*?)^\s*\}/m)?.[1] || '';
    const id = config.match(/"id"\s*:\s*"([^"]+)"/)?.[1];
    const sid = config.match(/"sid"\s*:\s*"([^"]*)"/)?.[1] || '';

    if (!id) {
      return NextResponse.json({ comments: [] });
    }

    const danmakuId = `${id} P${sid}`;
    const danmakuUrl = new URL('/dmku/', IKUN_PLAYER_ORIGIN);
    danmakuUrl.searchParams.set('ac', 'dm');
    danmakuUrl.searchParams.set('id', danmakuId);

    const danmakuResponse = await fetch(danmakuUrl, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    if (!danmakuResponse.ok) {
      return NextResponse.json({ comments: [] });
    }

    const payload = (await danmakuResponse.json()) as {
      code?: number;
      danmuku?: IkunDanmakuRecord[];
    };

    const comments = (payload.danmuku || [])
      .map((record, index) => {
        const time = Number(record[0]);
        const text = typeof record[4] === 'string' ? record[4].trim() : '';

        if (!Number.isFinite(time) || time < 0 || !text || !record[3]) {
          return null;
        }

        const rawColor = typeof record[2] === 'string' ? record[2] : '#ffffff';
        const color = /^(#[\da-f]{3,8}|rgba?\([\d.% ,]+\))$/i.test(rawColor)
          ? rawColor
          : '#ffffff';

        return {
          id: `${time}-${String(record[3])}-${index}`,
          time,
          mode: record[1] === 'top' ? 'top' : 'scroll',
          color,
          text,
        };
      })
      .filter((comment): comment is NonNullable<typeof comment> => comment !== null)
      .slice(0, 500);

    return NextResponse.json(
      { comments },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('获取 iKun 弹幕失败:', error);
    return NextResponse.json({ comments: [] });
  }
}
