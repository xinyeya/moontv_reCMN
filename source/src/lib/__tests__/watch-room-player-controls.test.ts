import { lockWatchRoomPlayer } from '@/lib/watch-room-player-controls';

test('viewer clicks, double clicks and touch cannot reach player handlers; unlock restores controls', () => {
  const container = document.createElement('div');
  const video = document.createElement('video');
  container.append(video); document.body.append(container);
  const toggle = jest.fn();
  ['click', 'dblclick', 'touchstart', 'pointerdown', 'contextmenu'].forEach(name => video.addEventListener(name, toggle));
  const unlock = lockWatchRoomPlayer(container);
  expect(container.dataset.watchGuest).toBe('true');
  for (const name of ['click', 'dblclick', 'touchstart', 'pointerdown', 'contextmenu']) {
    expect(video.dispatchEvent(new Event(name, { bubbles: true, cancelable: true }))).toBe(false);
  }
  expect(toggle).not.toHaveBeenCalled();
  unlock();
  expect(container.dataset.watchGuest).toBeUndefined();
  video.dispatchEvent(new Event('dblclick', { bubbles: true }));
  expect(toggle).toHaveBeenCalledTimes(1);
  container.remove();
});

test('viewer keyboard shortcuts are blocked but chat input and cleanup remain usable', () => {
  const container = document.createElement('div'); document.body.append(container);
  const unlock = lockWatchRoomPlayer(container);
  const shortcut = jest.fn(); document.addEventListener('keydown', shortcut);
  for (const key of [' ', 'ArrowRight', 'MediaPlayPause', 'f']) document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  expect(shortcut).not.toHaveBeenCalled();
  const input = document.createElement('textarea'); document.body.append(input);
  expect(input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))).toBe(true);
  expect(shortcut).toHaveBeenCalledTimes(1);
  unlock();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  expect(shortcut).toHaveBeenCalledTimes(2);
  document.removeEventListener('keydown', shortcut); input.remove(); container.remove();
});
