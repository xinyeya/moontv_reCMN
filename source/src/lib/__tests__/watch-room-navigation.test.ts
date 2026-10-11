import { buildPlayerUrl, isSamePlayback } from '@/lib/watch-room-navigation';

import type { PlayState } from '@/types/watch-room';

const state: PlayState = {
  type: 'play',
  url: 'https://source.test/video.m3u8',
  currentTime: 50,
  isPlaying: true,
  videoId: 'v',
  videoName: '剧集',
  source: 's',
  episode: 2,
  page: '/enhanced/play',
};
test('following includes room identity, exact source and episode to disable personal source selection', () => {
  const url = new URL(buildPlayerUrl(state, 'ROOM'), 'http://localhost');
  expect(url.pathname).toBe('/enhanced/play');
  expect(url.searchParams.get('room')).toBe('ROOM');
  expect(url.searchParams.get('ep')).toBe('2');
  expect(url.searchParams.get('source')).toBe('s');
  expect(
    isSamePlayback(state, {
      videoId: 'v',
      source: 's',
      episode: 1,
      page: '/enhanced/play',
    })
  ).toBe(false);
});

test('legacy room playback stays in enhanced mode', () => {
  const legacy: PlayState = { ...state, page: '/play' };
  expect(new URL(buildPlayerUrl(legacy), 'http://localhost').pathname).toBe(
    '/enhanced/play'
  );
  expect(
    isSamePlayback(legacy, {
      videoId: 'v',
      source: 's',
      episode: 2,
      page: '/enhanced/play',
    })
  ).toBe(true);
  expect(
    isSamePlayback(legacy, {
      videoId: 'v',
      source: 's',
      episode: 2,
      page: '/play',
    })
  ).toBe(false);
});
