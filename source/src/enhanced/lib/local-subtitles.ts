/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  LOCAL_SUBTITLE_EVENT,
  localSubtitlesEnabled,
  setLocalSubtitlesEnabled,
} from './local-subtitle-preference';

export const SUBTITLE_ACCEPT = '.srt,.vtt,.ass,.ssa,.pgs,.sup';
const BASE = '/assets/subtitles';
const MAX_SIZE = 50 * 1024 * 1024;

export function subtitleFormat(name: string) {
  const extension = name.split('.').pop()?.toLowerCase() || '';
  if (!SUBTITLE_ACCEPT.split(',').includes(`.${extension}`))
    throw new Error('请选择 SRT/VTT、ASS/SSA 或 PGS/SUP 字幕');
  return extension;
}

export function toWebVtt(text: string, format: string) {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const body =
    format === 'srt'
      ? normalized.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
      : normalized.replace(/^WEBVTT[^\n]*(\n|$)/, '');
  if (!/\d{2}:\d{2}[.:]\d{2,3}\s*-->/.test(body))
    throw new Error('字幕内容没有有效时间轴，请使用 UTF-8 编码');
  return `WEBVTT\n\n${body.trim()}\n`;
}

/** Local files never leave the browser. Attach once per Artplayer instance. */
export function attachLocalSubtitles(art: any) {
  let enabled = localSubtitlesEnabled();
  let generation = 0;
  let disposed = false;
  let renderer: any = null;
  let blobUrl = '';
  let cancelLoading: (() => void) | null = null;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = SUBTITLE_ACCEPT;
  input.hidden = true;
  art.template.$player.appendChild(input);

  const clear = () => {
    generation++;
    cancelLoading?.();
    cancelLoading = null;
    const previous = renderer;
    renderer = null;
    if (previous) {
      try {
        previous.dispose ? previous.dispose() : previous.destroy();
      } catch {
        /* Already destroyed. */
      }
    }
    art.subtitle.show = false;
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = '';
  };
  const update = () => {
    if (disposed) return;
    art.setting.update({ name: 'local-subtitle-toggle', switch: enabled });
    art.setting.update({
      name: 'local-subtitle-file',
      tooltip: enabled ? '选择本地文件' : '请先开启外挂字幕',
    });
  };
  const preferenceChanged = (event: Event) => {
    enabled = (event as CustomEvent<boolean>).detail;
    if (!enabled) clear();
    update();
  };
  window.addEventListener(LOCAL_SUBTITLE_EVENT, preferenceChanged);

  art.setting.add({
    name: 'local-subtitle-toggle',
    html: '外挂字幕',
    switch: enabled,
    onSwitch: (item: any) => {
      enabled = !item.switch;
      setLocalSubtitlesEnabled(enabled);
      return enabled;
    },
  });
  art.setting.add({
    name: 'local-subtitle-file',
    html: '选择本地字幕',
    tooltip: enabled ? '选择本地文件' : '请先开启外挂字幕',
    onClick: () => {
      if (enabled) input.click();
      else art.notice.show = '请先开启外挂字幕';
    },
  });
  art.setting.add({
    name: 'local-subtitle-clear',
    html: '清除外挂字幕',
    onClick: () => {
      clear();
      art.notice.show = '已清除外挂字幕';
    },
  });

  input.onchange = async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file || !enabled || disposed) return;
    let token = generation;
    try {
      const format = subtitleFormat(file.name);
      if (file.size > MAX_SIZE) throw new Error('字幕文件不能超过 50 MB');
      clear();
      token = generation;
      art.notice.show = '正在加载本地字幕…';
      const current = () => !disposed && enabled && token === generation;
      if (format === 'srt' || format === 'vtt') {
        const content = toWebVtt(await file.text(), format);
        if (!current()) return;
        blobUrl = URL.createObjectURL(
          new Blob([content], { type: 'text/vtt;charset=utf-8' })
        );
        art.subtitle.switch(blobUrl, { type: 'vtt', escape: true });
        art.subtitle.show = true;
      } else {
        const moduleUrl =
          format === 'ass' || format === 'ssa'
            ? `${BASE}/jassub/jassub.es.js`
            : `${BASE}/bitsub/dist/index.js`;
        const [module, content] = await Promise.all([
          import(/* webpackIgnore: true */ moduleUrl),
          format === 'ass' || format === 'ssa'
            ? file.text()
            : file.arrayBuffer(),
        ]);
        if (!current()) return;
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const finish = (error?: Error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            cancelLoading = null;
            error ? reject(error) : resolve();
          };
          const timer = setTimeout(
            () => finish(new Error('字幕渲染器加载超时')),
            30000
          );
          cancelLoading = () => finish(new Error('已取消字幕加载'));
          try {
            if (format === 'ass' || format === 'ssa') {
              const instance = new module.default({
                video: art.video,
                subContent: content,
                workerUrl: `${BASE}/jassub/jassub-worker.js`,
                wasmUrl: `${BASE}/jassub/jassub-worker.wasm`,
                modernWasmUrl: `${BASE}/jassub/jassub-worker-modern.wasm`,
                availableFonts: {
                  'noto sans cjk sc': `${BASE}/jassub/NotoSansCJK-Regular.ttc`,
                  'liberation sans': `${BASE}/jassub/default.woff2`,
                },
                fallbackFont: 'noto sans cjk sc',
                prescaleHeightLimit: 720,
                maxRenderHeight: 1080,
                targetFps: 30,
                libassMemoryLimit: 64,
                libassGlyphLimit: 16,
              });
              renderer = instance;
              instance._canvasParent.style.zIndex = '20';
              instance.addEventListener('ready', () => finish(), {
                once: true,
              });
              instance.addEventListener('error', (event: ErrorEvent) => {
                if (!current()) return;
                finish(event.error || new Error('ASS 字幕渲染失败'));
                clear();
                art.notice.show = 'ASS 字幕渲染失败，请尝试其他字幕';
              });
            } else {
              renderer = new module.PgsRenderer({
                video: art.video,
                subContent: content,
                cacheLimit: 8,
                prefetchWindow: { before: 0, after: 1 },
                devicePixelRatioCap: 1,
                backend: 'canvas2d',
                onLoaded: () => finish(),
                onError: (error: Error) => {
                  if (!current()) return;
                  finish(error);
                  clear();
                  art.notice.show = 'PGS 字幕渲染失败，请尝试其他字幕';
                },
              });
            }
          } catch (error) {
            finish(error instanceof Error ? error : new Error(String(error)));
          }
        });
      }
      if (current()) art.notice.show = '本地字幕已加载';
    } catch (error) {
      if (disposed || token !== generation) return;
      clear();
      art.notice.show = error instanceof Error ? error.message : '字幕加载失败';
    }
  };

  const destroy = () => {
    if (disposed) return;
    disposed = true;
    clear();
    input.remove();
    window.removeEventListener(LOCAL_SUBTITLE_EVENT, preferenceChanged);
  };
  art.on('destroy', destroy);
  // Source/episode replacement must not carry a subtitle into another video.
  art.on('restart', clear);
  art.on('video:loadstart', clear);
  return { clear, destroy };
}
