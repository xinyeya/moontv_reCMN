import { fetchArtplayerDanmaku, searchEpisodes } from '../danmaku.client';
import { readComments, writeComments } from '../danmaku-storage';

jest.mock('../danmaku-storage', () => ({
  readComments: jest.fn(),
  writeComments: jest.fn(),
}));
const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  jest.clearAllMocks();
});

test('local cache hit skips the server request and still honors cancellation', async () => {
  const comments = [{ text: '缓存', time: 1, mode: 0, color: '#ffffff' }];
  (readComments as jest.Mock).mockResolvedValue(comments);
  global.fetch = jest.fn();
  expect(
    await fetchArtplayerDanmaku('/cache', new AbortController().signal)
  ).toBe(comments);
  const controller = new AbortController();
  controller.abort();
  await expect(
    fetchArtplayerDanmaku('/cache', controller.signal)
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('successful network result is cached under its actual source URL', async () => {
  (readComments as jest.Mock).mockResolvedValue(null);
  global.fetch = jest
    .fn()
    .mockResolvedValue({
      ok: true,
      text: async () => '<i><d p="1,1,25,16777215">新弹幕</d></i>',
    });
  const result = await fetchArtplayerDanmaku(
    '/source-a/episode-1',
    new AbortController().signal
  );
  expect(writeComments).toHaveBeenCalledWith('/source-a/episode-1', result);
});

test('reopening a selector reuses successful episode searches', async () => {
  global.fetch = jest
    .fn()
    .mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        errorCode: 0,
        animes: [
          {
            animeId: 1,
            animeTitle: '缓存搜索测试',
            episodes: [{ episodeId: 11, episodeTitle: '第一集' }],
          },
        ],
      }),
    });
  const first = await searchEpisodes('缓存搜索测试');
  expect(await searchEpisodes('缓存搜索测试')).toBe(first);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});
