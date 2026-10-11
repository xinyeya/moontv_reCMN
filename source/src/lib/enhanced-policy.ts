import type { AdminConfig } from './admin.types';

export interface EnhancedAccessPolicy {
  everyone: boolean;
  usernames: string[];
}

// 房间创建仅授予站长和明确授权的 VIP；全员开放增强模式不授予此权限。
export function canCreateWatchRoom(config: AdminConfig, username: string | undefined, owner: string | undefined): boolean {
  if (!username) return false;
  if (owner && username === owner) return true;
  const user = config.UserConfig.Users.find(item => item.username === username);
  return Boolean(user && !user.banned && config.SiteConfig.EnhancedAccess?.usernames?.includes(username));
}

export function canAccessEnhanced(
  config: AdminConfig,
  username: string | undefined,
  owner: string | undefined
): boolean {
  if (!username) return false;
  if (owner && username === owner) return true;
  const user = config.UserConfig.Users.find(
    (item) => item.username === username
  );
  if (!user || user.banned) return false;
  const policy = config.SiteConfig.EnhancedAccess;
  return (
    policy?.everyone === true || policy?.usernames?.includes(username) === true
  );
}
