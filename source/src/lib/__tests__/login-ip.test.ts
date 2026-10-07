import type { NextRequest } from 'next/server';

import { activityForDisplay, getLoginIp, recordActivity } from '@/lib/activity';
import { getStorage } from '@/lib/db';
import type { ActivityLog } from '@/lib/types';

jest.mock('@/lib/db', () => ({ getStorage: jest.fn() }));

function request(headers: Record<string, string>, ip?: string) {
  return {
    headers: { get: (key: string) => headers[key] || null },
    ip,
  } as unknown as NextRequest;
}

test('extracts the original forwarded IPv4 or IPv6 instead of the proxy', () => {
  expect(
    getLoginIp(request({ 'x-forwarded-for': '203.0.113.12, 10.0.0.1' }))
  ).toBe('203.0.113.12');
  expect(getLoginIp(request({ 'x-forwarded-for': '2001:db8::10' }))).toBe(
    '2001:db8::10'
  );
});

test('rejects invalid IP input and uses available server fallbacks', () => {
  expect(
    getLoginIp(
      request({ 'x-forwarded-for': 'invalid', 'x-real-ip': '198.51.100.4' })
    )
  ).toBe('198.51.100.4');
  expect(getLoginIp(request({}, '127.0.0.1'))).toBe('127.0.0.1');
  expect(getLoginIp(request({ 'x-real-ip': '<script>' }))).toBeUndefined();
});

const login: ActivityLog = {
  id: 'test',
  action: 'login',
  device: 'pc',
  created_at: 1,
  ip: '203.0.113.12',
};

test('only the owner receives login IP, without changing the stored record', () => {
  expect(activityForDisplay(login, 'owner').ip).toBe(login.ip);
  for (const role of ['admin', 'user', undefined]) {
    expect(activityForDisplay(login, role)).not.toHaveProperty('ip');
  }
  expect(login.ip).toBe('203.0.113.12');
  expect(
    activityForDisplay({ ...login, action: 'play' }, 'owner')
  ).not.toHaveProperty('ip');
});

test('stores the IP on login audits without adding it to other activity', async () => {
  const addActivityLog = jest.fn().mockResolvedValue(undefined);
  (getStorage as jest.Mock).mockReturnValue({ addActivityLog });
  const incoming = request({ 'x-real-ip': '203.0.113.12' });
  await recordActivity('reader', incoming, { action: 'login' });
  expect(addActivityLog).toHaveBeenLastCalledWith(
    'reader',
    expect.objectContaining({ action: 'login', ip: '203.0.113.12' })
  );
  await recordActivity('reader', incoming, { action: 'play' });
  expect(addActivityLog.mock.calls[1][1]).not.toHaveProperty('ip');
});
