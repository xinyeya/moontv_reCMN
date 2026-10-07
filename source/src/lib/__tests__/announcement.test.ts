import type { NextRequest } from 'next/server';

import { requireAdmin } from '@/lib/admin-auth';
import { getStorage } from '@/lib/db';
import { getEnhancedSession } from '@/lib/enhanced-access.server';

import {
  GET as manage,
  POST as publish,
} from '@/app/api/admin/announcement/route';
import { POST as markRead } from '@/app/api/announcement/read/route';
import { GET as read } from '@/app/api/announcement/route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, options?: { status?: number }) => ({
      body,
      status: options?.status || 200,
    }),
  },
}));
jest.mock('@/lib/admin-auth', () => ({ requireAdmin: jest.fn() }));
jest.mock('@/lib/db', () => ({ getStorage: jest.fn() }));
jest.mock('@/lib/enhanced-access.server', () => ({
  getEnhancedSession: jest.fn(),
}));

const announcement = {
  id: 'version-1',
  title: '更新',
  content: '新增功能',
  publishedAt: 1,
};
const storage = {
  getReleaseAnnouncement: jest.fn(),
  setReleaseAnnouncement: jest.fn(),
  getAnnouncementRead: jest.fn(),
  setAnnouncementRead: jest.fn(),
};
const request = (body = {}, signedIn = false) =>
  ({
    cookies: { get: () => (signedIn ? { value: 'cookie' } : undefined) },
    json: async () => body,
  } as unknown as NextRequest);
beforeEach(() => {
  jest.resetAllMocks();
  (getStorage as jest.Mock).mockReturnValue(storage);
  (requireAdmin as jest.Mock).mockResolvedValue({ role: 'owner' });
  (getEnhancedSession as jest.Mock).mockResolvedValue({
    authenticated: true,
    username: 'reader',
  });
  storage.getReleaseAnnouncement.mockResolvedValue(announcement);
});

test('administrators cannot manage or publish announcements', async () => {
  (requireAdmin as jest.Mock).mockResolvedValue({ role: 'admin' });
  expect((await manage(request())).status).toBe(403);
  expect(
    (await publish(request({ title: '更新', content: '功能' }))).status
  ).toBe(403);
  expect(getStorage).not.toHaveBeenCalled();
});
test('unauthenticated publishing is rejected', async () => {
  (requireAdmin as jest.Mock).mockRejectedValue(new Error('UNAUTHORIZED'));
  expect((await publish(request())).status).toBe(401);
  expect(storage.setReleaseAnnouncement).not.toHaveBeenCalled();
});
test('each owner publication creates a new version and trims text', async () => {
  const body = { title: ' 更新 ', content: ' 新增功能 ' };
  expect((await publish(request(body))).status).toBe(200);
  expect((await publish(request(body))).status).toBe(200);
  const [first, second] = storage.setReleaseAnnouncement.mock.calls.map(
    ([value]) => value
  );
  expect(first).toMatchObject({ title: '更新', content: '新增功能' });
  expect(first.id).not.toBe(second.id);
});
test.each([
  { title: '', content: '功能' },
  { title: '更新', content: ' ' },
  { title: 'a'.repeat(101), content: '功能' },
  { title: '更新', content: 'a'.repeat(10001) },
])('invalid announcement is not saved', async (body) => {
  expect((await publish(request(body))).status).toBe(400);
  expect(storage.setReleaseAnnouncement).not.toHaveBeenCalled();
});
test('guests can read the announcement without logging in', async () => {
  const result = (await read(request())) as unknown as { body: unknown };
  expect(result.body).toEqual({ announcement, read: false, reader: null });
  expect(getEnhancedSession).not.toHaveBeenCalled();
});
test('account read status applies only to the current version', async () => {
  storage.getAnnouncementRead.mockResolvedValue('version-1');
  expect(
    ((await read(request({}, true))) as unknown as { body: { read: boolean } })
      .body.read
  ).toBe(true);
  storage.getAnnouncementRead.mockResolvedValue('older-version');
  expect(
    ((await read(request({}, true))) as unknown as { body: { read: boolean } })
      .body.read
  ).toBe(false);
  expect(storage.getAnnouncementRead).toHaveBeenCalledWith('reader');
});
test('marking read persists the verified account and current version', async () => {
  expect((await markRead(request({ id: 'version-1' }))).status).toBe(200);
  expect(storage.setAnnouncementRead).toHaveBeenCalledWith(
    'reader',
    'version-1'
  );
});
test('stale announcement cannot mark the new announcement read', async () => {
  expect((await markRead(request({ id: 'older-version' }))).status).toBe(409);
  expect(storage.setAnnouncementRead).not.toHaveBeenCalled();
});
test('guests cannot write account read state', async () => {
  (getEnhancedSession as jest.Mock).mockResolvedValue({ authenticated: false });
  expect((await markRead(request({ id: 'version-1' }))).status).toBe(401);
  expect(storage.setAnnouncementRead).not.toHaveBeenCalled();
});
