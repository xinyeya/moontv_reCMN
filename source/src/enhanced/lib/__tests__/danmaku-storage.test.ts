import { recallSelection, rememberSelection } from '../danmaku-storage';

const anime = {
  animeId: 1,
  animeTitle: '测试',
  type: 'tv',
  typeDescription: '剧集',
  episodeCount: 2,
  episodes: [
    { episodeId: 11, episodeTitle: '第一集' },
    { episodeId: 12, episodeTitle: '第二集' },
  ],
};
beforeEach(() => localStorage.clear());

test('manual corrections are scoped to title and video episode', () => {
  rememberSelection('测试', 0, anime, 2);
  expect(recallSelection('测试', 0)?.episodeNumber).toBe(2);
  expect(recallSelection('测试', 1)).toBeNull();
  expect(recallSelection('其他', 0)).toBeNull();
});

test('expired and broken memories do not break automatic matching', () => {
  localStorage.setItem('maoying-danmaku-selections', 'broken');
  expect(recallSelection('测试', 0)).toBeNull();
  rememberSelection('测试', 0, anime, 9);
  expect(recallSelection('测试', 0)).toBeNull();
  rememberSelection('测试', 0, anime, 1);
  const now = jest
    .spyOn(Date, 'now')
    .mockReturnValue(Date.now() + 4 * 86400000);
  expect(recallSelection('测试', 0)).toBeNull();
  now.mockRestore();
});
