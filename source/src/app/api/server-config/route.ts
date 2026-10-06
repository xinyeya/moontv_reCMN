/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { getEnhancedConfig } from '@/lib/enhanced-access.server';
import { canAccessEnhanced } from '@/lib/enhanced-policy';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  console.log('server-config called: ', request.url);

  const config = await getConfig();
  const enhancedConfig =
    request.headers.get('x-maoying-internal-token') === process.env.PASSWORD
      ? await getEnhancedConfig()
      : config;
  const result = {
    SiteName: config.SiteConfig.SiteName,
    StorageType: process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage',
    AllowRegister: config.UserConfig.AllowRegister,
    RequireLogin: config.UserConfig.RequireLogin,
    ...(request.headers.get('x-maoying-internal-token') ===
      process.env.PASSWORD && request.nextUrl.searchParams.get('username')
      ? {
          EnhancedAllowed: canAccessEnhanced(
            enhancedConfig,
            request.nextUrl.searchParams.get('username') || undefined,
            process.env.USERNAME
          ),
          UserActive: (() => {
            const username = request.nextUrl.searchParams.get('username');
            if (username === process.env.USERNAME) return true;
            const user = config.UserConfig.Users.find(
              (item) => item.username === username
            );
            return Boolean(user && !user.banned);
          })(),
        }
      : {}),
  };
  return NextResponse.json(result);
}
