import { getOnlinePresence, ONLINE_TTL_MS, recordPresence } from '@/lib/online-presence';
import { ONLINE_STATS_ENABLED } from '@/lib/online-settings';

const entry = (identity: string, username?: string) => ({ identity, username, playing: false, inRoom: false, lastSeen: 0 });
beforeEach(() => { getOnlinePresence(Number.MAX_SAFE_INTEGER); });

test('online statistics are disabled by default', () => {
  expect(ONLINE_STATS_ENABLED).toBe(false);
});

test('deduplicates accounts and guests, merges playback and expires old tabs', () => {
  recordPresence('tab1', entry('user:a', 'a'), 100000);
  recordPresence('tab2', { ...entry('user:a', 'a'), playing: true, inRoom: true }, 100000);
  recordPresence('tab3', entry('guest:b'), 100000);
  recordPresence('tab4', entry('guest:b'), 100000);
  expect(getOnlinePresence(100000)).toMatchObject({ online: 2, loggedIn: 1, guests: 1, playing: 1, inRoom: 1, tabs: 4 });
  expect(getOnlinePresence(100000 + ONLINE_TTL_MS + 1).online).toBe(0);
});

test('identity changes update immediately, capacity is bounded and released after expiry', () => {
  recordPresence('tab', entry('guest:a'), 100000);
  recordPresence('tab', entry('user:a', 'a'), 100001);
  expect(getOnlinePresence(100001).loggedIn).toBe(1);
  for (let i = 0; i < 2047; i++) expect(recordPresence(`tab${i}`, entry(`guest:${i}`), 100001)).toBe(true);
  expect(recordPresence('overflow', entry('guest:extra'), 100001)).toBe(false);
  expect(recordPresence('new', entry('guest:new'), 100001 + ONLINE_TTL_MS + 1)).toBe(true);
});
