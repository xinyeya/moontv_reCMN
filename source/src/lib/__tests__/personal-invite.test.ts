import type { InviteCode } from '@/lib/admin.types';
import { personalInvite } from '@/lib/personal-invite';

test('creates and reuses a dedicated invite without reusing administrator codes', () => {
  const invites: InviteCode[] = [
    {
      code: 'ADMIN123',
      enabled: true,
      createdAt: 1,
      createdBy: 'reader',
      useCount: 0,
    },
  ];
  const first = personalInvite(invites, 'reader');
  expect(first.personalFor).toBe('reader');
  expect(first.code).toMatch(/^[A-F0-9]{16}$/);
  expect(personalInvite(invites, 'reader')).toBe(first);
  expect(invites).toHaveLength(2);
  expect(personalInvite(invites, 'other').code).not.toBe(first.code);
});

test('does not bypass an administrator-disabled personal invite', () => {
  const invites: InviteCode[] = [];
  personalInvite(invites, 'reader').enabled = false;
  expect(() => personalInvite(invites, 'reader')).toThrow('停用');
  expect(invites).toHaveLength(1);
});
