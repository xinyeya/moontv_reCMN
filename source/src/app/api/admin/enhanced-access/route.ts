import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';
import {
  getEnhancedConfig,
  getEnhancedSession,
} from '@/lib/enhanced-access.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await getEnhancedSession(request);
  if (!session.owner)
    return NextResponse.json(
      { error: '仅站长可管理增强权限' },
      { status: 403 }
    );
  const config = await getEnhancedConfig();
  return NextResponse.json(
    {
      policy: config.SiteConfig.EnhancedAccess || {
        everyone: false,
        usernames: [],
      },
      users: config.UserConfig.Users.filter(
        (user) => user.username !== process.env.USERNAME && !user.banned
      ).map((user) => user.username),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: NextRequest) {
  const session = await getEnhancedSession(request);
  if (!session.owner)
    return NextResponse.json(
      { error: '仅站长可管理增强权限' },
      { status: 403 }
    );
  const storage = getStorage();
  if (!storage)
    return NextResponse.json(
      { error: '共享密码模式不支持按用户授权' },
      { status: 400 }
    );
  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.everyone !== 'boolean' ||
    !Array.isArray(body.usernames) ||
    body.usernames.some((name: unknown) => typeof name !== 'string')
  ) {
    return NextResponse.json({ error: '参数格式错误' }, { status: 400 });
  }
  const config = await getEnhancedConfig();
  const users = new Set(
    config.UserConfig.Users.filter((user) => !user.banned).map(
      (user) => user.username
    )
  );
  const usernames = Array.from(new Set<string>(body.usernames));
  if (usernames.some((name) => !users.has(name)))
    return NextResponse.json(
      { error: '授权名单包含无效用户' },
      { status: 400 }
    );
  config.SiteConfig.EnhancedAccess = { everyone: body.everyone, usernames };
  await storage.setAdminConfig(config);
  // Keep the original configuration reader consistent within this process.
  (await getConfig()).SiteConfig.EnhancedAccess =
    config.SiteConfig.EnhancedAccess;
  return NextResponse.json(
    { ok: true },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
