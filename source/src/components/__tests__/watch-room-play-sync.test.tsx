import { act, render } from '@testing-library/react';

import { usePlaySync } from '@/hooks/usePlaySync';

const handlers: Record<string, (state?: unknown) => void> = {};
const socket = { on: jest.fn((event, fn) => { handlers[event] = fn; }), off: jest.fn(), emit: jest.fn() };
const context = {
  isOwner: true, canControl: true, socket,
  currentRoom: { id: 'ROOM', currentState: null },
  updatePlayState: jest.fn(), changeVideo: jest.fn(), play: jest.fn(), pause: jest.fn(), seekPlayback: jest.fn(),
};
jest.mock('@/components/WatchRoomProvider', () => ({ useWatchRoomContextSafe: () => context }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/watch-room-socket', () => ({ watchRoomSocketManager: { serverNow: () => Date.now(), getSocket: () => socket, isConnected: () => true } }));

const player = { on: jest.fn(), off: jest.fn(), currentTime: 10, playbackRate: 1, playing: false, play: jest.fn(() => Promise.resolve()), pause: jest.fn(), notice: { show: '' } };
const playerRef = { current: player };
function Fixture({page = '/enhanced/play'}: {page?: '/play' | '/enhanced/play'}) {
  usePlaySync({ artPlayerRef: playerRef, videoId: 'video', videoName: 'video', currentEpisode: 1, currentSource: 'source', videoUrl: 'https://source.test/v.m3u8', page });
  return null;
}
const location = window.location;
beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks();
  context.isOwner = true; context.canControl = true;
  Reflect.deleteProperty(window, 'location');
  Object.defineProperty(window, 'location', { configurable: true, value: { replace: jest.fn() } });
});
afterEach(() => {
  jest.useRealTimers();
  Object.defineProperty(window, 'location', { configurable: true, value: location });
});
test('host follows an authorized member changing episode with a real page reload', () => {
  const view = render(<Fixture />);
  act(() => handlers['play:change']({ type: 'play', videoId: 'video', source: 'source', episode: 2, page: '/play', currentTime: 0, isPlaying: false }));
  const url = new URL((window.location.replace as jest.Mock).mock.calls[0][0], 'http://localhost');
  expect(url.pathname).toBe('/enhanced/play');
  expect(url.searchParams.get('ep')).toBe('2');
  expect(url.searchParams.get('room')).toBe('ROOM');
  view.unmount();
});
test('granted member retains controls without periodically competing with host updates', () => {
  context.isOwner = false;
  const view = render(<Fixture />);
  act(() => { jest.advanceTimersByTime(5500); });
  expect(context.changeVideo).toHaveBeenCalled();
  expect(context.updatePlayState).not.toHaveBeenCalled();
  view.unmount();
});

test('original player does not subscribe or broadcast room playback', () => {
  const view = render(<Fixture page='/play' />);
  act(() => { jest.advanceTimersByTime(5500); });
  expect(socket.on).not.toHaveBeenCalled();
  expect(context.changeVideo).not.toHaveBeenCalled();
  expect(context.updatePlayState).not.toHaveBeenCalled();
  view.unmount();
});
