import type { AdminConfig } from '@/lib/admin.types';
import { canAccessEnhanced } from '@/lib/enhanced-policy';

import { getConfig } from './config';
export async function getTvboxAccess(request: Request) {
  const url = new URL(request.url),
    config = await getConfig();
  const local =
    (process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage';
  const enabled = local
    ? process.env.TVBOX_ENABLED === 'true'
    : config.SiteConfig.TVBoxEnabled === true;
  if (!enabled) return { status: 403, error: 'TVBox 接口未开启' };
  const password = local
    ? process.env.PASSWORD
    : config.SiteConfig.TVBoxPassword;
  const input = url.searchParams.get('pwd') || url.searchParams.get('password');
  if (!password || input !== password)
    return { status: 401, error: '密码错误或未提供' };
  let username = '';
  if (!local) {
    try {
      username = Buffer.from(
        url.searchParams.get('un') || '',
        'base64'
      ).toString('utf8');
    } catch {
      return { status: 400, error: '用户参数无效' };
    }
    const user = config.UserConfig.Users.find((u) => u.username === username);
    if (!user || user.banned)
      return { status: 403, error: '用户不存在或已禁用' };
    if (
      !canAccessEnhanced(
        config as unknown as AdminConfig,
        username,
        process.env.USERNAME
      )
    )
      return { status: 403, error: '未获增强模式权限' };
  }
  return { status: 200, username };
}
