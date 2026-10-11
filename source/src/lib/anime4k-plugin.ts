import type Artplayer from 'artplayer';

import type { Anime4KController } from '@/lib/anime4k';

const scales = [1.5, 2, 3, 4];
const modes = [
  'ModeA',
  'ModeB',
  'ModeC',
  'ModeAA',
  'ModeBB',
  'ModeCA',
] as const;
type Mode = (typeof modes)[number];
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Private browsing. */
  }
}

// No GPU allocation, frame loop or pipeline import until the viewer opts in.
export function anime4kPlugin(art: Artplayer) {
  let enabled = read('enable_anime4k') === 'true';
  let scale = Number(read('anime4k_scale'));
  if (!scales.includes(scale)) scale = 2;
  let mode = (read('anime4k_mode') || 'ModeA') as Mode;
  if (!modes.includes(mode)) mode = 'ModeA';
  let disposed = false;
  let generation = 0;
  let controller: Anime4KController | undefined;
  let canvas: HTMLCanvasElement | undefined;
  let previousOpacity: string | undefined;
  const video = art.video;
  const updateSwitch = () => {
    const item = art.setting.find('anime4k-enabled');
    if (item) item.switch = enabled;
  };
  const clear = () => {
    generation++;
    controller?.stop();
    controller = undefined;
    canvas?.remove();
    canvas = undefined;
    if (previousOpacity !== undefined) video.style.opacity = previousOpacity;
    previousOpacity = undefined;
  };
  const fail = (error: unknown) => {
    clear();
    enabled = false;
    save('enable_anime4k', 'false');
    updateSwitch();
    if (!disposed)
      art.notice.show = `超分未启用，继续原画播放：${
        error instanceof Error
          ? error.message
          : '设备或视频源不支持（可能跨域）'
      }`;
  };
  const restart = async () => {
    clear();
    if (
      disposed ||
      !enabled ||
      !video.videoWidth ||
      !video.videoHeight ||
      document.pictureInPictureElement === video
    )
      return;
    if (!window.isSecureContext || !navigator.gpu) {
      fail(new Error('需要 HTTPS 或 localhost，以及支持 WebGPU 的浏览器'));
      return;
    }
    const current = generation;
    try {
      const [{ createAnime4KRenderer }, pipelines] = await Promise.all([
        import('@/lib/anime4k'),
        import('anime4k-webgpu'),
      ]);
      if (disposed || !enabled || current !== generation) return;
      const output = document.createElement('canvas');
      output.className = 'maoying-anime4k-canvas';
      output.width = Math.floor(video.videoWidth * scale);
      output.height = Math.floor(video.videoHeight * scale);
      output.style.cssText =
        'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;z-index:1;visibility:hidden';
      canvas = output;
      video.parentElement?.insertBefore(output, video);
      // The package ships a CommonJS bundle; bundlers may expose it under default.
      const pipelineClass =
        pipelines[mode] ||
        (pipelines as unknown as { default?: typeof pipelines }).default?.[
          mode
        ];
      if (typeof pipelineClass !== 'function')
        throw new Error('超分管线加载失败');
      const created = await createAnime4KRenderer({
        video,
        canvas: output,
        scale,
        pipelineClass,
        onFrame: () => {
          if (disposed || current !== generation) return;
          previousOpacity = video.style.opacity;
          video.style.opacity = '0';
          output.style.visibility = 'visible';
        },
        onError: (error) => {
          if (!disposed && current === generation) fail(error);
        },
      });
      if (disposed || !enabled || current !== generation) {
        created.stop();
        output.remove();
        return;
      }
      controller = created;
    } catch (error) {
      if (!disposed && current === generation) fail(error);
    }
  };
  const toggle = async (value: boolean) => {
    enabled = value;
    save('enable_anime4k', String(value));
    await restart();
    updateSwitch();
    return enabled;
  };
  art.setting.add({
    name: 'anime4k-enabled',
    html: 'Anime4K 超分（本机 GPU）',
    tooltip: '默认关闭',
    switch: enabled,
    onSwitch: () => {
      void toggle(!enabled);
      return enabled;
    },
  });
  art.setting.add({
    name: 'anime4k-scale',
    html: '超分倍数',
    tooltip: `${scale}x`,
    selector: scales.map((value) => ({
      html: `${value}x`,
      value,
      default: value === scale,
    })),
    onSelect: (item) => {
      scale = Number(String(item.html).replace('x', ''));
      save('anime4k_scale', String(scale));
      void restart();
      return `${scale}x`;
    },
  });
  art.setting.add({
    name: 'anime4k-mode',
    html: '超分模式',
    tooltip: mode,
    selector: modes.map((value) => ({
      html: value,
      value,
      default: value === mode,
    })),
    onSelect: (item) => {
      mode = String(item.html) as Mode;
      save('anime4k_mode', mode);
      void restart();
      return mode;
    },
  });
  const suspend = () => clear();
  const resume = () => {
    void restart();
  };
  video.addEventListener('loadeddata', resume);
  video.addEventListener('resize', resume);
  video.addEventListener('emptied', suspend);
  video.addEventListener('enterpictureinpicture', suspend);
  video.addEventListener('leavepictureinpicture', resume);
  video.addEventListener('webkitbeginfullscreen', suspend);
  video.addEventListener('webkitendfullscreen', resume);
  art.on('destroy', () => {
    disposed = true;
    clear();
    video.removeEventListener('loadeddata', resume);
    video.removeEventListener('resize', resume);
    video.removeEventListener('emptied', suspend);
    video.removeEventListener('enterpictureinpicture', suspend);
    video.removeEventListener('leavepictureinpicture', resume);
    video.removeEventListener('webkitbeginfullscreen', suspend);
    video.removeEventListener('webkitendfullscreen', resume);
  });
  void restart();
  return {
    name: 'anime4k',
    toggle,
    get enabled() {
      return enabled;
    },
  };
}
