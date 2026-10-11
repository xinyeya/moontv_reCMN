import { fetchArtplayerDanmaku } from '../danmaku.client';

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

test('loads XML asynchronously and converts modes for the player', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async () =>
      '<i><d p="1.5,1,25,16711680,0,0,0,0">测试</d><d p="2,5,25,16777215,0,0,0,0">顶部</d></i>',
  });
  const controller = new AbortController();
  const result = await fetchArtplayerDanmaku('/comments', controller.signal);
  expect(result).toEqual([
    { text: '测试', time: 1.5, mode: 0, color: '#ff0000' },
    { text: '顶部', time: 2, mode: 1, color: '#ffffff' },
  ]);
  expect(global.fetch).toHaveBeenCalledWith('/comments', {
    signal: controller.signal,
  });
});

test('rejects obsolete loads before returning comments to the player', async () => {
  const controller = new AbortController();
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async () => {
      controller.abort();
      return '<i></i>';
    },
  });
  await expect(
    fetchArtplayerDanmaku('/comments', controller.signal)
  ).rejects.toMatchObject({ name: 'AbortError' });
});

test('HTTP failures are not reported as successful empty comments', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 502 });
  await expect(
    fetchArtplayerDanmaku('/comments', new AbortController().signal)
  ).rejects.toThrow('502');
});

test('malformed service responses fail instead of silently clearing comments', async () => {
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, text: async () => '<html>error</html>' });
  await expect(
    fetchArtplayerDanmaku('/invalid', new AbortController().signal)
  ).rejects.toThrow('XML');
});

test('preserves black and drops oversized comments before plugin loading', async () => {
  global.fetch = jest
    .fn()
    .mockResolvedValue({
      ok: true,
      text: async () =>
        `<i><d p="1,4,25,0">底部</d><d p="2,1,25,1">${'长'.repeat(
          101
        )}</d></i>`,
    });
  expect(
    await fetchArtplayerDanmaku('/bounded', new AbortController().signal)
  ).toEqual([{ text: '底部', time: 1, mode: 2, color: '#000000' }]);
});
