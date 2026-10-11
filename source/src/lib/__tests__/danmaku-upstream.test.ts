/** @jest-environment node */
const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  jest.resetModules();
});
const options = {
  mode: 'public-fallback' as const,
  selfUrl: 'https://self.test/comments',
  selfAvailable: true,
  route: 'api/v2/comment/1',
  search: '?format=xml',
  init: { method: 'GET' },
};
test('successful public requests never call the self-hosted platform', async () => {
  const { fetchDanmakuUpstream } = await import('../danmaku-upstream');
  const response = { ok: true };
  global.fetch = jest.fn().mockResolvedValue(response);
  expect(await fetchDanmakuUpstream(options)).toBe(response);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect((global.fetch as jest.Mock).mock.calls[0][0]).toContain(
    'mtvpls-danmu.netlify.app'
  );
});
test('public failure falls back and cools down subsequent public attempts', async () => {
  const { fetchDanmakuUpstream } = await import('../danmaku-upstream');
  const cancel = jest.fn();
  const response = { ok: true };
  global.fetch = jest
    .fn()
    .mockResolvedValueOnce({ ok: false, body: { cancel } })
    .mockResolvedValue(response);
  expect(await fetchDanmakuUpstream(options)).toBe(response);
  await fetchDanmakuUpstream(options);
  expect(cancel).toHaveBeenCalled();
  expect((global.fetch as jest.Mock).mock.calls.map((call) => call[0])).toEqual(
    [expect.stringContaining('netlify.app'), options.selfUrl, options.selfUrl]
  );
});
test('self mode only requests the self-hosted platform', async () => {
  const { fetchDanmakuUpstream } = await import('../danmaku-upstream');
  global.fetch = jest.fn().mockResolvedValue({ ok: true });
  await fetchDanmakuUpstream({ ...options, mode: 'self' });
  expect(global.fetch).toHaveBeenCalledWith(
    options.selfUrl,
    expect.any(Object)
  );
});
test('public network errors retain the POST body when falling back', async () => {
  const { fetchDanmakuUpstream } = await import('../danmaku-upstream');
  global.fetch = jest
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ ok: true });
  await fetchDanmakuUpstream({
    ...options,
    init: { method: 'POST', body: '{}' },
  });
  expect(global.fetch).toHaveBeenLastCalledWith(
    options.selfUrl,
    expect.objectContaining({ method: 'POST', body: '{}' })
  );
});
export {};
