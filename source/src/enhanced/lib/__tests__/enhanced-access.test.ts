import type { NextRequest } from 'next/server';

import type { AdminConfig } from '@/lib/admin.types';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { canAccessEnhanced, canCreateWatchRoom } from '@/lib/enhanced-policy';

const config = {
  SiteConfig: {},
  UserConfig: {
    Users: [
      { username: 'reader', role: 'user' },
      { username: 'manager', role: 'admin' },
      { username: 'blocked', role: 'user', banned: true },
    ],
  },
} as AdminConfig;

test('only owner and explicit VIP may create rooms, even when enhanced mode is open to everyone', () => {
  const selected = { ...config, SiteConfig: { ...config.SiteConfig, EnhancedAccess: { everyone: true, usernames: ['reader', 'blocked', 'deleted'] } } };
  expect(canCreateWatchRoom(selected, 'owner', 'owner')).toBe(true);
  expect(canCreateWatchRoom(selected, 'reader', 'owner')).toBe(true);
  for (const user of ['manager', 'blocked', 'deleted', undefined]) expect(canCreateWatchRoom(selected, user, 'owner')).toBe(false);
  selected.SiteConfig.EnhancedAccess.usernames = [];
  expect(canCreateWatchRoom(selected, 'reader', 'owner')).toBe(false);
});

test('defaults to owner only, including denying administrators and guests', () => {
  expect(canAccessEnhanced(config, 'owner', 'owner')).toBe(true);
  for (const user of ['reader', 'manager', undefined])
    expect(canAccessEnhanced(config, user, 'owner')).toBe(false);
});

test('grants selected users and revokes them without affecting the owner', () => {
  const selected = {
    ...config,
    SiteConfig: {
      ...config.SiteConfig,
      EnhancedAccess: { everyone: false, usernames: ['reader'] },
    },
  };
  expect(canAccessEnhanced(selected, 'reader', 'owner')).toBe(true);
  expect(canAccessEnhanced(selected, 'manager', 'owner')).toBe(false);
  selected.SiteConfig.EnhancedAccess.usernames = [];
  expect(canAccessEnhanced(selected, 'reader', 'owner')).toBe(false);
  expect(canAccessEnhanced(selected, 'owner', 'owner')).toBe(true);
});

test('everyone still excludes banned, deleted and unauthenticated users', () => {
  const all = {
    ...config,
    SiteConfig: {
      ...config.SiteConfig,
      EnhancedAccess: { everyone: true, usernames: ['blocked'] },
    },
  };
  expect(canAccessEnhanced(all, 'reader', 'owner')).toBe(true);
  expect(canAccessEnhanced(all, 'manager', 'owner')).toBe(true);
  for (const user of ['blocked', 'deleted', undefined])
    expect(canAccessEnhanced(all, user, 'owner')).toBe(false);
});

test.each([0, 1, 2])(
  'shares original authentication cookies with %i encoding layers',
  (layers) => {
    const auth = { username: 'reader%name', signature: 'test', timestamp: 1 };
    let value = JSON.stringify(auth);
    for (let i = 0; i < layers; i++) value = encodeURIComponent(value);
    const request = {
      cookies: { get: () => ({ value }) },
    } as unknown as NextRequest;
    expect(getAuthInfoFromCookie(request)).toEqual(auth);
  }
);
