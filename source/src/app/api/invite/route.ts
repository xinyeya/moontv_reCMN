import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';
import { getEnhancedSession } from '@/lib/enhanced-access.server';
import { personalInvite } from '@/lib/personal-invite';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const session = await getEnhancedSession(request);
    if (!session.authenticated || !session.username) {
      return NextResponse.json(
        { error: '请先登录账号再邀请用户' },
        { status: 401 }
      );
    }
    const config = await getConfig();
    if (!config.UserConfig.AllowRegister) {
      return NextResponse.json(
        { error: '站点暂未开放注册，无法邀请用户' },
        { status: 403 }
      );
    }
    const invites = config.UserConfig.InviteCodes;
    const existing = invites.find(
      (invite) => invite.personalFor === session.username
    );
    if (existing && !existing.enabled) {
      return NextResponse.json(
        { error: '你的邀请码已被管理员停用' },
        { status: 403 }
      );
    }
    const invite = personalInvite(invites, session.username);
    if (!existing) {
      try {
        await getStorage().setAdminConfig(config);
      } catch (error) {
        // Do not return or reuse a code which failed to reach persistent storage.
        const index = invites.indexOf(invite);
        if (index >= 0) invites.splice(index, 1);
        throw error;
      }
    }
    return NextResponse.json(
      { code: invite.code, siteName: config.SiteConfig.SiteName },
      {
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch {
    return NextResponse.json(
      { error: '生成邀请失败，请稍后重试' },
      { status: 500 }
    );
  }
}
