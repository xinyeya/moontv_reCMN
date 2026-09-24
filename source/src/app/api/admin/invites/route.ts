/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/admin-auth';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';

export const runtime = 'nodejs';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode(length = 10): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const config = await getConfig();
    return NextResponse.json(config.UserConfig.InviteCodes, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    const message = (error as Error).message;
    return NextResponse.json(
      { error: message === 'UNAUTHORIZED' ? '未登录' : '权限不足' },
      { status: message === 'UNAUTHORIZED' ? 401 : 403 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const operator = await requireAdmin(request);
    const body = await request.json();
    const action = body.action as 'generate' | 'toggle' | 'delete';
    const config = await getConfig();
    const invites = config.UserConfig.InviteCodes;

    if (action === 'generate') {
      let code = '';
      do {
        code = generateCode();
      } while (invites.some((item) => item.code === code));
      invites.unshift({
        code,
        enabled: true,
        createdAt: Date.now(),
        createdBy: operator.username,
        useCount: 0,
      });
    } else if (action === 'toggle') {
      const code = String(body.code || '').toUpperCase();
      const invite = invites.find((item) => item.code === code);
      if (!invite) {
        return NextResponse.json({ error: '邀请码不存在' }, { status: 404 });
      }
      invite.enabled = Boolean(body.enabled);
    } else if (action === 'delete') {
      const code = String(body.code || '').toUpperCase();
      const index = invites.findIndex((item) => item.code === code);
      if (index < 0) {
        return NextResponse.json({ error: '邀请码不存在' }, { status: 404 });
      }
      invites.splice(index, 1);
    } else {
      return NextResponse.json({ error: '未知操作' }, { status: 400 });
    }

    const storage = getStorage();
    await storage.setAdminConfig(config);
    return NextResponse.json({ ok: true, invites });
  } catch (error) {
    console.error('邀请码管理失败:', error);
    const message = (error as Error).message;
    return NextResponse.json(
      { error: message === 'UNAUTHORIZED' ? '未登录' : '邀请码管理失败' },
      { status: message === 'UNAUTHORIZED' ? 401 : 500 }
    );
  }
}
