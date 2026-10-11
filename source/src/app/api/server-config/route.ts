/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { getEnhancedConfig, getEnhancedSession } from '@/lib/enhanced-access.server';
import { canAccessEnhanced, canCreateWatchRoom } from '@/lib/enhanced-policy';

export const runtime = 'nodejs';
// 配置来自运行时环境变量，禁止在构建期静态化。
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  console.log('server-config called: ', request.url);

  const config = await getConfig();
  const internal = Boolean(process.env.PASSWORD && request.headers.get('x-maoying-internal-token') === process.env.PASSWORD);
  const session = internal ? null : await getEnhancedSession(request);
  const enhancedConfig =
    internal
      ? await getEnhancedConfig()
      : config;

  // 猫影适配：观影室默认开启，显式设置 WATCH_ROOM_ENABLED=false 才关闭，
  // 这样更新镜像后无需额外改动服务器 .env 即可使用。
  // 这里只下发连接方式；外部服务器的密钥由 /api/watch-room-auth 单独发放（需登录）。
  const watchRoomServerType =
    process.env.WATCH_ROOM_SERVER_TYPE === 'external' ? 'external' : 'internal';
  const watchRoomExternalUrl = process.env.WATCH_ROOM_EXTERNAL_SERVER_URL;
  const watchRoomEnabled =
    process.env.WATCH_ROOM_ENABLED !== 'false' &&
    !(watchRoomServerType === 'external' && !watchRoomExternalUrl);

  const result = {
    SiteName: config.SiteConfig.SiteName,
    StorageType: process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage',
    AllowRegister: config.UserConfig.AllowRegister,
    RequireLogin: config.UserConfig.RequireLogin,
    WatchRoom: {
      enabled: watchRoomEnabled,
      canCreateRoom: session?.canCreateRoom === true,
      serverType: watchRoomServerType,
      externalServerUrl: watchRoomExternalUrl,
    },
    ...(internal && request.nextUrl.searchParams.get('username')
      ? {
          EnhancedAllowed: canAccessEnhanced(
            enhancedConfig,
            request.nextUrl.searchParams.get('username') || undefined,
            process.env.USERNAME
          ),
          WatchRoomCreateAllowed: canCreateWatchRoom(enhancedConfig, request.nextUrl.searchParams.get('username') || undefined, process.env.USERNAME),
          UserActive: (() => {
            const username = request.nextUrl.searchParams.get('username');
            if (username === process.env.USERNAME) return true;
            const user = enhancedConfig.UserConfig.Users.find(
              (item) => item.username === username
            );
            return Boolean(user && !user.banned);
          })(),
        }
      : {}),
  };
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
}
