import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const imageUrl = request.nextUrl.searchParams.get('url');

    if (!imageUrl) {
      return new Response('缺少图片地址', { status: 400 });
    }

    let targetUrl: URL;

    try {
      targetUrl = new URL(imageUrl);
    } catch {
      return new Response('无效的图片地址', { status: 400 });
    }

    // 只允许代理豆瓣图片，防止这个接口变成任意网址代理
    const hostname = targetUrl.hostname;

    if (
      hostname !== 'doubanio.com' &&
      !hostname.endsWith('.doubanio.com')
    ) {
      return new Response('不允许代理该域名', { status: 403 });
    }

    const response = await fetch(targetUrl.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36',
        Referer: 'https://movie.douban.com/',
        Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      },
      redirect: 'follow',
    });

    if (!response.ok) {
      return new Response(`豆瓣图片请求失败: ${response.status}`, {
        status: response.status,
      });
    }

    const contentType =
      response.headers.get('content-type') || 'image/jpeg';

    const imageBuffer = await response.arrayBuffer();

    return new Response(imageBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch (error) {
    console.error('豆瓣图片代理失败:', error);

    return new Response('图片代理失败', {
      status: 500,
    });
  }
}