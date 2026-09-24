import { NextRequest } from 'next/server';

import { getAuthInfoFromCookie } from './auth';
import { getConfig } from './config';

export async function requireAdmin(request: NextRequest): Promise<{
  username: string;
  role: 'owner' | 'admin';
}> {
  const auth = getAuthInfoFromCookie(request);
  if (!auth?.username) throw new Error('UNAUTHORIZED');

  if (auth.username === process.env.USERNAME) {
    return { username: auth.username, role: 'owner' };
  }

  const config = await getConfig();
  const user = config.UserConfig.Users.find(
    (item) => item.username === auth.username
  );
  if (!user || user.banned || user.role !== 'admin') {
    throw new Error('FORBIDDEN');
  }
  return { username: auth.username, role: 'admin' };
}
