import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { useWatchRoomContextSafe,WatchRoomProvider } from '@/components/WatchRoomProvider';

let mockPath = '/enhanced/play';
const mockConnect = jest.fn().mockResolvedValue(undefined);
const mockDisconnect = jest.fn();
jest.mock('next/navigation', () => ({ usePathname: () => mockPath }));
jest.mock('@/lib/auth', () => ({ getAuthInfoFromBrowserCookie: () => ({ username: 'admin' }) }));
jest.mock('@/lib/watch-room-socket', () => ({ watchRoomSocketManager: { isConnected: () => true, setReconnectFailedCallback: jest.fn(), setReconnectSuccessCallback: jest.fn() } }));
jest.mock('@/hooks/useWatchRoom', () => ({ getStoredRoomInfo: () => null, useWatchRoom: () => ({ currentRoom: null, members: [], chatMessages: [], connect: mockConnect, disconnect: mockDisconnect }) }));
function Probe() {
  const context = useWatchRoomContextSafe();
  return <button onClick={() => context?.ensureConnected()}>{context?.isEnabled ? '创建房间' : '加载中'}</button>;
}
beforeEach(() => {
  mockPath = '/enhanced/play'; localStorage.clear(); mockConnect.mockClear(); mockDisconnect.mockClear();
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ WatchRoom: { enabled: true, serverType: 'internal' } }) });
});
test('ordinary playback does not open a socket until explicitly creating a room', async () => {
  render(<WatchRoomProvider><Probe /></WatchRoomProvider>);
  const button = await screen.findByText('创建房间');
  expect(mockConnect).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(mockConnect).toHaveBeenCalledTimes(1));
});
test('room lobby opens a connection automatically', async () => {
  mockPath = '/enhanced/watch-room';
  render(<WatchRoomProvider><Probe /></WatchRoomProvider>);
  await waitFor(() => expect(mockConnect).toHaveBeenCalledTimes(1));
});
