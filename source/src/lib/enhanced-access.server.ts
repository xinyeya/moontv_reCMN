import { createHmac, timingSafeEqual } from 'crypto';
import { NextRequest } from 'next/server';

import { getAuthInfoFromCookie } from './auth';
import { getConfig } from './config';
import { getStorage } from './db';
import { canAccessEnhanced, canCreateWatchRoom } from './enhanced-policy';

export async function getEnhancedConfig() {
  const base = await getConfig();
  const stored = await getStorage()?.getAdminConfig();
  return stored || base;
}

export async function getEnhancedSession(request: NextRequest) {
  const auth = getAuthInfoFromCookie(request);
  const secret = process.env.PASSWORD;
  const config = await getEnhancedConfig();
  const local =
    (process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage';
  if (local) {
    const authenticated = Boolean(secret && auth?.password === secret);
    return {
      authenticated,
      owner: authenticated,
      allowed: authenticated,
      canCreateRoom: authenticated,
      username: undefined,
    };
  }
  let authenticated = false;
  if (
    secret &&
    auth?.username &&
    auth.signature &&
    auth.timestamp &&
    Date.now() - auth.timestamp <= 8 * 24 * 60 * 60 * 1000 &&
    auth.timestamp <= Date.now() + 60_000 &&
    /^[a-f0-9]{64}$/i.test(auth.signature)
  ) {
    const expected = createHmac('sha256', secret)
      .update(auth.username)
      .digest();
    const supplied = Buffer.from(auth.signature, 'hex');
    const user = config.UserConfig.Users.find(
      (item) => item.username === auth.username
    );
    authenticated =
      timingSafeEqual(expected, supplied) &&
      (auth.username === process.env.USERNAME || Boolean(user && !user.banned));
  }
  return {
    authenticated,
    owner: authenticated && auth?.username === process.env.USERNAME,
    canCreateRoom: authenticated && canCreateWatchRoom(config, auth?.username, process.env.USERNAME),
    allowed:
      authenticated &&
      canAccessEnhanced(config, auth?.username, process.env.USERNAME),
    username: authenticated ? auth?.username : undefined,
  };
}
