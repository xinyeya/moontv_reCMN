import type Artplayer from 'artplayer';

import type { Anime4KRendererOptions } from '@/lib/anime4k';
import { anime4kPlugin } from '@/lib/anime4k-plugin';

const mockCreate = jest.fn();
jest.mock('@/lib/anime4k', () => ({
  createAnime4KRenderer: (options: unknown) => mockCreate(options),
}));
jest.mock('anime4k-webgpu', () => ({
  __esModule: true,
  default: {
    ModeA: class {},
    ModeB: class {},
    ModeC: class {},
    ModeAA: class {},
    ModeBB: class {},
    ModeCA: class {},
  },
}));

function fixture() {
  const container = document.createElement('div'),
    video = document.createElement('video');
  container.append(video);
  document.body.append(container);
  Object.defineProperties(video, {
    videoWidth: { value: 320 },
    videoHeight: { value: 180 },
  });
  const items: Record<
    string,
    { name: string; switch?: boolean; selector?: unknown[] }
  > = {};
  const events: Record<string, () => void> = {};
  const art = {
    video,
    notice: { show: '' },
    setting: {
      add: (item: (typeof items)[string]) => {
        items[item.name] = item;
      },
      find: (name: string) => items[name],
    },
    on: (name: string, handler: () => void) => {
      events[name] = handler;
    },
  };
  const plugin = anime4kPlugin(art as unknown as Artplayer);
  return {
    container,
    video,
    art,
    items,
    events,
    plugin,
    destroy: () => {
      events.destroy();
      container.remove();
    },
  };
}
beforeEach(() => {
  localStorage.clear();
  mockCreate.mockReset();
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: true,
  });
  Object.defineProperty(navigator, 'gpu', { configurable: true, value: {} });
});

test('default off does not create a GPU renderer or canvas; exposes four scales', () => {
  const f = fixture();
  expect(f.plugin.enabled).toBe(false);
  expect(mockCreate).not.toHaveBeenCalled();
  expect(f.container.querySelector('canvas')).toBeNull();
  expect(f.items['anime4k-scale'].selector).toHaveLength(4);
  f.destroy();
});

test('only hides video after a valid frame; disabling releases GPU and restores original video', async () => {
  const stop = jest.fn();
  mockCreate.mockResolvedValue({ stop });
  const f = fixture();
  f.video.style.opacity = '0.8';
  await f.plugin.toggle(true);
  const options = mockCreate.mock.calls[0][0] as Anime4KRendererOptions;
  expect(f.video.style.opacity).toBe('0.8');
  expect(options.canvas.width).toBe(640);
  options.onFrame?.();
  expect(f.video.style.opacity).toBe('0');
  expect(options.canvas.style.pointerEvents).toBe('none');
  await f.plugin.toggle(false);
  expect(stop).toHaveBeenCalledTimes(1);
  expect(f.video.style.opacity).toBe('0.8');
  expect(f.container.querySelector('canvas')).toBeNull();
  f.destroy();
});

test('CORS or GPU failure disables enhancement without changing the video source', async () => {
  mockCreate.mockRejectedValue(new Error('Cross-origin frame denied'));
  const f = fixture();
  f.video.src = 'https://video.example/a.mp4';
  await f.plugin.toggle(true);
  expect(f.plugin.enabled).toBe(false);
  expect(f.items['anime4k-enabled'].switch).toBe(false);
  expect(f.video.src).toBe('https://video.example/a.mp4');
  expect(f.art.notice.show).toContain('继续原画');
  expect(f.container.querySelector('canvas')).toBeNull();
  expect(localStorage.getItem('enable_anime4k')).toBe('false');
  f.destroy();
});

test('disabling during async initialization stops the stale renderer', async () => {
  let resolve: (value: { stop: jest.Mock }) => void = () => undefined;
  mockCreate.mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      })
  );
  const f = fixture();
  const enabling = f.plugin.toggle(true);
  for (let i = 0; i < 10 && !mockCreate.mock.calls.length; i++)
    await Promise.resolve();
  expect(mockCreate).toHaveBeenCalledTimes(1);
  await f.plugin.toggle(false);
  const stop = jest.fn();
  resolve({ stop });
  await enabling;
  expect(stop).toHaveBeenCalledTimes(1);
  expect(f.plugin.enabled).toBe(false);
  expect(f.container.querySelector('canvas')).toBeNull();
  f.destroy();
});

test('unsupported browser never starts GPU processing and leaves original video visible', async () => {
  Object.defineProperty(navigator, 'gpu', {
    configurable: true,
    value: undefined,
  });
  const f = fixture();
  await f.plugin.toggle(true);
  expect(mockCreate).not.toHaveBeenCalled();
  expect(f.plugin.enabled).toBe(false);
  expect(f.video.style.opacity).toBe('');
  f.destroy();
});
