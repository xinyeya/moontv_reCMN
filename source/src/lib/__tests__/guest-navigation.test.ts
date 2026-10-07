import type { NextRequest } from 'next/server';

import { middleware } from '@/middleware';

jest.mock('@/lib/auth', () => ({ getAuthInfoFromCookie: () => null }));
jest.mock('next/server', () => ({
  NextResponse: {
    next: () => ({ status: 200 }),
    redirect: (url: URL) => ({ status: 307, location: url.toString() }),
  },
}));

const originalEnv = { ...process.env };
beforeEach(() => {
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';
  process.env.NEXT_PUBLIC_REQUIRE_LOGIN = 'false';
  process.env.PASSWORD = 'guest-navigation-test';
});
afterAll(() => {
  process.env = originalEnv;
});

function request(path: string) {
  const url = new URL(path, 'http://localhost:3200');
  return { url: url.toString(), nextUrl: url } as NextRequest;
}

test.each([
  '/',
  '/search?q=test',
  '/douban?type=movie',
  '/play?source=test&id=1',
  '/mine',
])('guests can browse original page %s after logout', async (path) => {
  expect((await middleware(request(path))).status).toBe(200);
});

test.each([
  '/enhanced',
  '/enhanced/mine',
  '/enhanced/play?source=test&id=1',
  '/admin',
])(
  'guest access to %s still requires login and preserves the destination',
  async (path) => {
    const response = (await middleware(request(path))) as unknown as {
      status: number;
      location: string;
    };
    expect(response.status).toBe(307);
    const target = new URL(response.location);
    expect(target.pathname).toBe('/login');
    expect(target.searchParams.get('redirect')).toBe(path);
  }
);
