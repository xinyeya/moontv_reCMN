/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';

let cachedRequireLogin = true;
let requireLoginCachedAt = 0;
const userActiveCache = new Map<
  string,
  { active: boolean; cachedAt: number }
>();

function internalOrigin(request: NextRequest): string {
  return process.env.DOCKER_ENV === 'true'
    ? `http://127.0.0.1:${process.env.PORT || 3000}`
    : request.nextUrl.origin;
}

async function getRequireLogin(request: NextRequest): Promise<boolean> {
  // Public browsing remains available; account routes are checked separately.
  if (process.env.NEXT_PUBLIC_REQUIRE_LOGIN === 'false') return false;
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return process.env.NEXT_PUBLIC_REQUIRE_LOGIN !== 'false';
  }

  if (Date.now() - requireLoginCachedAt < 10_000) {
    return cachedRequireLogin;
  }

  try {
    const response = await fetch(
      new URL('/api/server-config', internalOrigin(request)),
      {
        cache: 'no-store',
      }
    );
    if (response.ok) {
      const data = (await response.json()) as { RequireLogin?: boolean };
      cachedRequireLogin = data.RequireLogin !== false;
      requireLoginCachedAt = Date.now();
    }
  } catch (error) {
    console.error('读取前置登录设置失败:', error);
  }
  return cachedRequireLogin;
}

async function isUserActive(
  request: NextRequest,
  username: string
): Promise<boolean> {
  const cached = userActiveCache.get(username);
  if (cached && Date.now() - cached.cachedAt < 10_000) return cached.active;

  try {
    const url = new URL('/api/server-config', internalOrigin(request));
    url.searchParams.set('username', username);
    const response = await fetch(url, {
      cache: 'no-store',
      headers: {
        'x-maoying-internal-token': process.env.PASSWORD || '',
      },
    });
    if (!response.ok) return false;
    const data = (await response.json()) as { UserActive?: boolean };
    const active = data.UserActive === true;
    userActiveCache.set(username, { active, cachedAt: Date.now() });
    return active;
  } catch (error) {
    console.error('检查用户状态失败:', error);
    return false;
  }
}

function isAccountProtectedPath(pathname: string): boolean {
  return [
    '/admin',
    '/api/admin',
    '/api/change-password',
    '/api/favorites',
    '/api/playrecords',
    '/api/searchhistory',
    '/api/skipconfigs',
    '/api/migrate',
    '/api/invite',
    '/api/announcement/read',
    '/api/downloads',
    '/api/danmaku',
    '/api/enhanced',
    '/enhanced',
    // 观影室依赖登录态换取 Socket.IO 握手票据，未登录进去也无法使用，
    // 因此在允许游客浏览（RequireLogin=false）时也强制登录。
    '/watch-room',
  ].some((path) => pathname.startsWith(path));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 跳过不需要认证的路径
  if (shouldSkipAuth(pathname)) {
    return NextResponse.next();
  }

  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';

  const requireLogin = await getRequireLogin(request);
  if (!requireLogin && !isAccountProtectedPath(pathname)) {
    return NextResponse.next();
  }

  if (!process.env.PASSWORD) {
    // 如果没有设置密码，重定向到警告页面
    const warningUrl = new URL('/warning', request.url);
    return NextResponse.redirect(warningUrl);
  }

  // 从cookie获取认证信息
  const authInfo = getAuthInfoFromCookie(request);

  if (!authInfo) {
    return handleAuthFailure(request, pathname);
  }

  // localstorage模式：在middleware中完成验证
  if (storageType === 'localstorage') {
    if (!authInfo.password || authInfo.password !== process.env.PASSWORD) {
      return handleAuthFailure(request, pathname);
    }
    return NextResponse.next();
  }

  // 其他模式：只验证签名
  // 检查是否有用户名（非localStorage模式下密码不存储在cookie中）
  if (!authInfo.username || !authInfo.signature) {
    return handleAuthFailure(request, pathname);
  }
  if (
    !authInfo.timestamp ||
    Date.now() - authInfo.timestamp > 8 * 24 * 60 * 60 * 1000
  ) {
    return handleAuthFailure(request, pathname);
  }

  // 验证签名（如果存在）
  if (authInfo.signature) {
    const isValidSignature = await verifySignature(
      authInfo.username,
      authInfo.signature,
      process.env.PASSWORD || ''
    );

    // 签名验证通过即可
    if (isValidSignature) {
      if (await isUserActive(request, authInfo.username)) {
        return enhancedResponse(request, authInfo.username);
      }
      return handleAuthFailure(request, pathname);
    }
  }

  // 签名验证失败或不存在签名
  return handleAuthFailure(request, pathname);
}

// 验证签名
async function verifySignature(
  data: string,
  signature: string,
  secret: string
): Promise<boolean> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);
  const messageData = encoder.encode(data);

  try {
    // 导入密钥
    const key = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    // 将十六进制字符串转换为Uint8Array
    const signatureBuffer = new Uint8Array(
      signature.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []
    );

    // 验证签名
    return await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBuffer,
      messageData
    );
  } catch (error) {
    console.error('签名验证失败:', error);
    return false;
  }
}

// 处理认证失败的情况
function handleAuthFailure(
  request: NextRequest,
  pathname: string
): NextResponse {
  // 如果是 API 路由，返回 401 状态码
  if (pathname.startsWith('/api')) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  // 否则重定向到登录页面
  const loginUrl = new URL('/login', request.url);
  // 保留完整的URL，包括查询参数
  const fullUrl = `${pathname}${request.nextUrl.search}`;
  loginUrl.searchParams.set('redirect', fullUrl);
  return NextResponse.redirect(loginUrl);
}

// 判断是否需要跳过认证的路径
function shouldSkipAuth(pathname: string): boolean {
  // The installation guide is public so guests can download before logging in.
  if (pathname === '/tv' || pathname === '/tv/') return true;
  if (
    pathname === '/mine' ||
    pathname === '/api/enhanced-access' ||
    pathname === '/api/announcement'
  )
    return true;
  if (
    pathname === '/api/enhanced/tvbox/config' ||
    pathname === '/api/enhanced/tvbox/categories'
  )
    return true;
  const skipPaths = [
    '/_next',
    '/favicon.ico',
    '/favicon.png',
    '/robots.txt',
    '/manifest.json',
    '/icons/',
    '/logo.png',
    '/maoying_logo.png',
    '/screenshot.png',
    '/app',
  ];

  return skipPaths.some((path) => pathname.startsWith(path));
}

// 配置middleware匹配规则
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|login|warning|api/login|api/register|api/logout|api/cron|api/server-config).*)',
  ],
};
async function enhancedResponse(request: NextRequest, username?: string) {
  const path = request.nextUrl.pathname;
  if (
    !(
      path === '/enhanced' ||
      path.startsWith('/enhanced/') ||
      path.startsWith('/api/enhanced/')
    )
  )
    return NextResponse.next();
  if (
    (process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage'
  )
    return NextResponse.next();
  const url = new URL('/api/server-config', internalOrigin(request));
  url.searchParams.set('username', username || '');
  let allowed = false;
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      headers: { 'x-maoying-internal-token': process.env.PASSWORD || '' },
    });
    if (response.ok) allowed = (await response.json()).EnhancedAllowed === true;
  } catch {
    /* Access remains closed if the configuration cannot be read. */
  }
  if (allowed) return NextResponse.next();
  if (path.startsWith('/api/'))
    return NextResponse.json({ error: '未获增强模式权限' }, { status: 403 });
  return NextResponse.redirect(new URL('/', request.url));
}
