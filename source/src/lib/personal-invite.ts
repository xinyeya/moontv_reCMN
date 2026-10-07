import { randomBytes } from 'node:crypto';

import type { InviteCode } from './admin.types';

export function personalInvite(
  invites: InviteCode[],
  username: string
): InviteCode {
  const existing = invites.find((invite) => invite.personalFor === username);
  if (existing) {
    if (!existing.enabled) throw new Error('你的邀请码已被管理员停用');
    return existing;
  }
  let code: string;
  do {
    code = randomBytes(8).toString('hex').toUpperCase();
  } while (invites.some((invite) => invite.code === code));
  const invite: InviteCode = {
    code,
    enabled: true,
    createdAt: Date.now(),
    createdBy: username,
    personalFor: username,
    useCount: 0,
  };
  invites.unshift(invite);
  return invite;
}
