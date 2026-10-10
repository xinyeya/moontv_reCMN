/* eslint-disable @typescript-eslint/no-explicit-any */
import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';

import { POST as originalPost } from '@/app/api/admin/user/route';
import { POST as enhancedPost } from '@/app/api/enhanced/admin/user/route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, options?: { status?: number }) => ({
      body,
      status: options?.status || 200,
    }),
  },
}));
jest.mock('@/lib/auth', () => ({ getAuthInfoFromCookie: jest.fn() }));
jest.mock('@/lib/config', () => ({ getConfig: jest.fn() }));
jest.mock('@/lib/db', () => ({ getStorage: jest.fn() }));
jest.mock('@/enhanced/lib/config', () => ({
  getConfig: (...args: unknown[]) => (getConfig as jest.Mock)(...args),
}));
jest.mock('@/enhanced/lib/db', () => ({
  getStorage: (...args: unknown[]) => (getStorage as jest.Mock)(...args),
}));

const save = jest.fn();
let config: any;
beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
  process.env.USERNAME = 'owner-test';
  config = {
    UserConfig: {
      Users: [
        { username: 'owner-test', role: 'owner' },
        { username: 'manager', role: 'admin' },
        { username: 'reader', role: 'user' },
      ],
    },
  };
  (getConfig as jest.Mock).mockResolvedValue(config);
  (getStorage as jest.Mock).mockReturnValue({ setAdminConfig: save });
  (getAuthInfoFromCookie as jest.Mock).mockReturnValue({ username: 'manager' });
});

describe.each([
  ['original', originalPost],
  ['enhanced', enhancedPost],
])('%s user notes', (_, post) => {
  const request = (body: object) => ({ json: async () => body } as any);
  test('persists notes and supports clearing them', async () => {
    expect(
      (
        await post(
          request({
            action: 'setNote',
            targetUsername: 'reader',
            note: ' 同学 ',
          })
        )
      ).status
    ).toBe(200);
    expect(config.UserConfig.Users[2].note).toBe('同学');
    expect(save).toHaveBeenCalledWith(config);
    await post(
      request({ action: 'setNote', targetUsername: 'reader', note: '' })
    );
    expect(config.UserConfig.Users[2].note).toBe('');
  });
  test('allows notes on self and owner without changing roles', async () => {
    expect(
      (
        await post(
          request({
            action: 'setNote',
            targetUsername: 'manager',
            note: '自己',
          })
        )
      ).status
    ).toBe(200);
    expect(
      (
        await post(
          request({
            action: 'setNote',
            targetUsername: 'owner-test',
            note: '站长',
          })
        )
      ).status
    ).toBe(200);
    expect(config.UserConfig.Users[0].role).toBe('owner');
  });
  test('rejects ordinary users, missing targets, and oversized notes', async () => {
    expect(
      (
        await post(
          request({ action: 'setNote', targetUsername: 'missing', note: '' })
        )
      ).status
    ).toBe(404);
    expect(
      (
        await post(
          request({
            action: 'setNote',
            targetUsername: 'reader',
            note: 'x'.repeat(201),
          })
        )
      ).status
    ).toBe(400);
    (getAuthInfoFromCookie as jest.Mock).mockReturnValue({
      username: 'reader',
    });
    expect(
      (
        await post(
          request({
            action: 'setNote',
            targetUsername: 'manager',
            note: 'test',
          })
        )
      ).status
    ).toBe(401);
    expect(save).not.toHaveBeenCalled();
  });
});
