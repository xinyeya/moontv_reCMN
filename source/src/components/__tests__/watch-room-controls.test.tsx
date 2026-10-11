import { render } from '@testing-library/react';
import { createRef } from 'react';

import WatchRoomPlayEntry from '@/components/watch-room/WatchRoomPlayEntry';

const context = {
  currentRoom: { id: 'ROOM', name: 'room', memberCount: 2 },
  isOwner: false, canControl: false, isEnabled: true, members: [],
};
jest.mock('@/components/WatchRoomProvider', () => ({ useWatchRoomContextSafe: () => context }));
jest.mock('@/lib/auth', () => ({ getAuthInfoFromBrowserCookie: () => ({ username: 'guest' }) }));

test('grant, revoke and leave immediately update input protection without rebuilding the player', () => {
  const artRef = createRef<HTMLDivElement>();
  const fixture = () => <><div ref={artRef}><video /></div><WatchRoomPlayEntry artRef={artRef} /></>;
  const view = render(fixture());
  const video = artRef.current?.querySelector('video');
  if (!video) throw new Error('Player video did not mount');
  const toggle = jest.fn(); video.addEventListener('dblclick', toggle);
  video.dispatchEvent(new Event('dblclick', { bubbles: true, cancelable: true }));
  expect(toggle).not.toHaveBeenCalled();
  context.canControl = true;
  view.rerender(fixture());
  expect(artRef.current?.dataset.watchGuest).toBeUndefined();
  video.dispatchEvent(new Event('dblclick', { bubbles: true }));
  expect(toggle).toHaveBeenCalledTimes(1);
  context.canControl = false;
  view.rerender(fixture());
  expect(artRef.current?.dataset.watchGuest).toBe('true');
  video.dispatchEvent(new Event('dblclick', { bubbles: true, cancelable: true }));
  expect(toggle).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }))).toBe(true);
});
