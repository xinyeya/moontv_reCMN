import type { AdminConfig } from './admin.types';

export interface EnhancedAccessPolicy {
  everyone: boolean;
  usernames: string[];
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
