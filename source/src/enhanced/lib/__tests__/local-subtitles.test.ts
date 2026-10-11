import { setLocalSubtitlesEnabled } from '../local-subtitle-preference';
import {
  attachLocalSubtitles,
  subtitleFormat,
  toWebVtt,
} from '../local-subtitles';

test('converts SRT and BOM/CRLF VTT without losing multiline captions', () => {
  expect(
    toWebVtt('\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\n你好\r\n世界', 'srt')
  ).toContain('00:00:01.500 --> 00:00:03.000\n你好\n世界');
  expect(
    toWebVtt('WEBVTT\r\n\r\n00:01.000 --> 00:03.000\r\n字幕', 'vtt').match(
      /WEBVTT/g
    )
  ).toHaveLength(1);
  expect(() => toWebVtt('not a subtitle', 'srt')).toThrow('时间轴');
});

test('accepts required subtitle types and rejects unsupported files', () => {
  expect(subtitleFormat('test.SUP')).toBe('sup');
  expect(subtitleFormat('test.ssa')).toBe('ssa');
  expect(() => subtitleFormat('test.zip')).toThrow('字幕');
});

test('disabled feature starts no renderer and removes file input on exit', () => {
  localStorage.clear();
  const player = document.createElement('div');
  const events: Record<string, () => void> = {};
  const art = {
    template: { $player: player },
    subtitle: { show: false },
    setting: { add: jest.fn(), update: jest.fn() },
    notice: { show: '' },
    on: (event: string, callback: () => void) => {
      events[event] = callback;
    },
  };
  const controller = attachLocalSubtitles(art);
  expect(art.setting.add.mock.calls[0][0].switch).toBe(false);
  expect(player.querySelector('input')?.accept).toContain('.pgs');
  setLocalSubtitlesEnabled(true);
  expect(art.setting.update).toHaveBeenCalledWith({
    name: 'local-subtitle-toggle',
    switch: true,
  });
  events.restart();
  expect(art.subtitle.show).toBe(false);
  events.destroy();
  controller.destroy();
  expect(player.querySelector('input')).toBeNull();
  localStorage.clear();
});
