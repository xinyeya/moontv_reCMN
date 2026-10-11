import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import EnhancedAccessSettings from '@/components/admin/EnhancedAccessSettings';

import MobileBottomNav from '@/enhanced/components/MobileBottomNav';

jest.mock('next/navigation', () => ({ usePathname: () => '/enhanced' }));
let mockEnabled = true;
jest.mock('@/components/WatchRoomProvider', () => ({
  useWatchRoomContextSafe: () => ({ isEnabled: mockEnabled }),
}));

afterEach(() => { jest.restoreAllMocks(); mockEnabled = true; });

test('站长勾选 VIP 后保存授权名单，全员增强开关不自动加入名单', async () => {
  const fetchMock = jest.fn().mockResolvedValueOnce({
    ok: true,
    json: async () => ({ policy: { everyone: true, usernames: [] }, users: ['alice', 'bob'] }),
  } as Response).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) } as Response);
  global.fetch = fetchMock;
  render(<EnhancedAccessSettings />);
  const alice = await screen.findByRole('checkbox', { name: 'alice 普通 · 可加入' });
  fireEvent.click(alice);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'alice' } });
  expect(screen.queryByText('bob')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '保存 VIP 与增强权限' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/enhanced-access', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ everyone: true, usernames: ['alice'] }),
  })));
  expect(await screen.findByText('VIP 建房与增强模式权限已保存')).toBeInTheDocument();
});

test('增强版手机导航显示已启用的观影室，关闭功能后隐藏', () => {
  const { unmount } = render(<MobileBottomNav />);
  expect(screen.getByRole('link', { name: '观影室' })).toHaveAttribute('href', '/enhanced/watch-room');
  unmount();
  mockEnabled = false;
  render(<MobileBottomNav />);
  expect(screen.queryByRole('link', { name: '观影室' })).not.toBeInTheDocument();
});
