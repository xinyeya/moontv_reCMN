/* eslint-disable @typescript-eslint/no-var-requires, @typescript-eslint/no-explicit-any */
import { fetchWithSession } from '@/lib/session.client';

jest.mock('@/lib/session.client', () => ({ fetchWithSession: jest.fn() }));
jest.mock('../auth', () => ({
  getAuthInfoFromBrowserCookie: () => ({ username: 'collection-test' }),
}));

// Load after setting the runtime storage type, as in the real browser bootstrap.
(window as any).RUNTIME_CONFIG = { STORAGE_TYPE: 'redis' };
const db = require('../db.client');

const item = {
  title: '测试动漫',
  source_name: '樱花动漫',
  year: '2026',
  cover: '',
  total_episodes: 12,
  save_time: 1,
  watched_episodes: 0,
};

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
});

test.each([
  ['saveFavorite', 'favoritesUpdated'],
  ['saveFollowing', 'followingsUpdated'],
])(
  '%s publishes an update only after the server confirms persistence',
  async (method, event) => {
    let resolve!: (value: unknown) => void;
    (fetchWithSession as jest.Mock).mockReturnValue(
      new Promise((r) => {
        resolve = r;
      })
    );
    const listener = jest.fn();
    window.addEventListener(event, listener);
    const pending = db[method]('anime-yinhua', '123', item);
    expect(listener).not.toHaveBeenCalled();
    resolve({ ok: true });
    await pending;
    expect(listener).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(listener.mock.calls[0][0].detail)).toContain(
      '测试动漫'
    );
    window.removeEventListener(event, listener);
  }
);

test.each([
  ['saveFavorite', 'favoritesUpdated'],
  ['saveFollowing', 'followingsUpdated'],
  ['deleteFavorite', 'favoritesUpdated'],
  ['deleteFollowing', 'followingsUpdated'],
])(
  '%s does not publish a false success on a failed write',
  async (method, event) => {
    (fetchWithSession as jest.Mock).mockRejectedValue(new Error('HTTP 400'));
    const listener = jest.fn();
    window.addEventListener(event, listener);
    await expect(db[method]('anime-yinhua', '123', item)).rejects.toThrow(
      'HTTP 400'
    );
    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(event, listener);
  }
);
