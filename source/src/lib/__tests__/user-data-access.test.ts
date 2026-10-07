import type { NextRequest } from 'next/server';

import { requireAdmin } from '@/lib/admin-auth';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';

import { GET } from '@/app/api/admin/user-data/route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, options?: { status?: number }) => ({
      body,
      status: options?.status || 200,
    }),
  },
}));
jest.mock('@/lib/admin-auth', () => ({ requireAdmin: jest.fn() }));
jest.mock('@/lib/config', () => ({ getConfig: jest.fn() }));
jest.mock('@/lib/db', () => ({ getStorage: jest.fn() }));
const request = {
  nextUrl: new URL('http://localhost/api/admin/user-data?username=reader'),
} as NextRequest;
beforeEach(() => jest.clearAllMocks());

test('rejects administrators before loading any viewing or login data', async () => {
  (requireAdmin as jest.Mock).mockResolvedValue({
    role: 'admin',
    username: 'manager',
  });
  const result = await GET(request);
  expect(result.status).toBe(403);
  expect(getConfig).not.toHaveBeenCalled();
  expect(getStorage).not.toHaveBeenCalled();
});

test('the owner can inspect user viewing data and login IP', async () => {
  (requireAdmin as jest.Mock).mockResolvedValue({
    role: 'owner',
    username: 'owner',
  });
  (getConfig as jest.Mock).mockResolvedValue({
    UserConfig: { Users: [{ username: 'reader' }] },
  });
  (getStorage as jest.Mock).mockReturnValue({
    getAllPlayRecords: async () => ({
      film: { title: 'test film', save_time: 1 },
    }),
    getAllFavorites: async () => ({}),
    getActivityLogs: async () => [
      {
        id: '1',
        action: 'login',
        ip: '203.0.113.12',
        created_at: 1,
        device: 'pc',
      },
    ],
  });
  const result = (await GET(request)) as unknown as {
    status: number;
    body: { playRecords: unknown[]; activities: { ip: string }[] };
  };
  expect(result.status).toBe(200);
  expect(result.body.playRecords).toHaveLength(1);
  expect(result.body.activities[0].ip).toBe('203.0.113.12');
});
