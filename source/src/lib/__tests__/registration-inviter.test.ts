/** @jest-environment node */
import type { NextRequest } from 'next/server';
import { webcrypto } from 'node:crypto';

import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, options?: { status?: number }) => ({
      body,
      status: options?.status || 200,
      cookies: { set: jest.fn() },
    }),
  },
}));
jest.mock('@/lib/config', () => ({ getConfig: jest.fn() }));
jest.mock('@/lib/db', () => ({
  db: {
    checkUserExist: jest.fn().mockResolvedValue(false),
    registerUser: jest.fn().mockResolvedValue(undefined),
    saveAdminConfig: jest.fn().mockResolvedValue(undefined),
  },
}));
jest.mock('@/lib/activity', () => ({
  detectClientDevice: () => 'pc',
  recordActivity: jest.fn().mockResolvedValue(undefined),
}));

let register: typeof import('@/app/api/register/route');
const originalEnv = { ...process.env };
const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
beforeAll(async () => {
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
  process.env.PASSWORD = 'registration-test';
  process.env.USERNAME = 'owner';
  Object.defineProperty(globalThis, 'crypto', {
    value: webcrypto,
    configurable: true,
  });
  register = await import('@/app/api/register/route');
});
afterAll(() => {
  process.env = originalEnv;
  if (originalCrypto)
    Object.defineProperty(globalThis, 'crypto', originalCrypto);
  else Reflect.deleteProperty(globalThis, 'crypto');
});

test('successful registration records the owner of the supplied invite', async () => {
  const config = {
    UserConfig: {
      AllowRegister: true,
      Users: [] as { username: string; invitedBy?: string }[],
      InviteCodes: [
        {
          code: 'ALICE123',
          enabled: true,
          createdBy: 'owner',
          personalFor: 'alice',
          useCount: 0,
        },
      ],
    },
  };
  (getConfig as jest.Mock).mockResolvedValue(config);
  const request = {
    json: async () => ({
      username: 'bob',
      password: 'test-password',
      inviteCode: 'alice123',
    }),
  } as NextRequest;
  const response = await register.POST(request);
  expect(response.status).toBe(200);
  expect(config.UserConfig.Users[0]).toMatchObject({
    username: 'bob',
    invitedBy: 'alice',
  });
  expect(config.UserConfig.InviteCodes[0].useCount).toBe(1);
  expect(db.saveAdminConfig).toHaveBeenCalledWith(config);
});
