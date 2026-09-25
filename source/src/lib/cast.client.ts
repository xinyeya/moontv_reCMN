// Android WebView 原生桥：DLNA 投屏 + 离线下载。
// 普通浏览器中不会存在 window.CineCastBridge，因此不会影响网页正常使用。

export type CineCastState =
  | 'idle'
  | 'searching'
  | 'connecting'
  | 'connected'
  | 'playing'
  | 'paused'
  | 'stopped'
  | 'error';

export interface CineCastPlaylistItem {
  url: string;
  title?: string;
  episode?: string;
  poster?: string;
}

export interface CineCastMedia {
  url: string;
  title?: string;
  episode?: string;
  poster?: string;
  currentTime?: number;
  playlist?: CineCastPlaylistItem[];
  currentIndex?: number;
  autoPlayNext?: boolean;
}

export type CineDownloadQuality = '480p' | '720p' | '1080p' | 'best';

export interface CineDownloadMedia {
  url: string;
  title: string;
  episodeTitle?: string;
  poster?: string;
  source: string;
  sourceName?: string;
  mediaId: string;
  episodeId?: string;
  totalEpisodes?: number;
  quality: CineDownloadQuality;
}

export interface CineCastEvent {
  event: string;
  state?: CineCastState | 'preparing' | 'queued' | 'downloading' | 'completed';
  deviceName?: string;
  errorCode?: string;
  message?: string;
  currentTime?: number;
  duration?: number;
  episodeIndex?: number;
  id?: string;
  done?: number;
  total?: number;
}

type CineCastBridgeMessageEvent = {
  data: string;
};

interface CineCastNativeBridge {
  postMessage(message: string): void;
  addEventListener?(
    type: 'message',
    listener: (event: CineCastBridgeMessageEvent) => void
  ): void;
  removeEventListener?(
    type: 'message',
    listener: (event: CineCastBridgeMessageEvent) => void
  ): void;
  onmessage?: ((event: CineCastBridgeMessageEvent) => void) | null;
}

declare global {
  interface Window {
    CineCastBridge?: CineCastNativeBridge;
  }
}

function getBridge(): CineCastNativeBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.CineCastBridge;
  if (!bridge || typeof bridge.postMessage !== 'function') return null;
  return bridge;
}

export function isCineCastAvailable(): boolean {
  return getBridge() !== null;
}

function postMessage(payload: unknown): boolean {
  const bridge = getBridge();
  if (!bridge) return false;

  try {
    bridge.postMessage(JSON.stringify(payload));
    return true;
  } catch (error) {
    console.error('[CineCast] 发送原生消息失败:', error);
    return false;
  }
}

export function startCineCast(media: CineCastMedia): boolean {
  const url = media.url?.trim();
  if (!url || url.startsWith('blob:') || !/^https?:\/\//i.test(url)) {
    console.warn('[CineCast] 不支持的投屏地址:', url);
    return false;
  }

  return postMessage({
    action: 'startCast',
    media: {
      ...media,
      url,
      currentTime: Math.max(0, Number(media.currentTime) || 0),
    },
  });
}

export function sendCineCastCommand(
  command: 'play' | 'pause' | 'stop' | 'seek',
  value?: number
): boolean {
  return postMessage({
    action: 'castCommand',
    command,
    ...(typeof value === 'number' ? { value } : {}),
  });
}

/** 将单集交给 Android 原生下载器。 */
export function startCineDownload(media: CineDownloadMedia): boolean {
  const url = media.url?.trim();
  if (!url || !/^https?:\/\//i.test(url)) return false;
  return postMessage({ action: 'startDownload', media: { ...media, url } });
}

/** 将选中的多集交给 Android 后台分批加入下载队列。 */
export function startCineBatchDownload(items: CineDownloadMedia[]): boolean {
  const validItems = items.filter(
    (item) => item.url && /^https?:\/\//i.test(item.url)
  );
  if (validItems.length === 0) return false;
  return postMessage({ action: 'startSeasonDownload', items: validItems });
}

/** 打开 Android 原生下载管理页。 */
export function openCineDownloads(): boolean {
  return postMessage({ action: 'openDownloads' });
}

export function subscribeCineCastEvents(
  listener: (event: CineCastEvent) => void
): () => void {
  const bridge = getBridge();
  if (!bridge) return () => undefined;

  const handleMessage = (messageEvent: CineCastBridgeMessageEvent) => {
    try {
      const data =
        typeof messageEvent.data === 'string'
          ? JSON.parse(messageEvent.data)
          : messageEvent.data;

      if (data && typeof data === 'object') {
        listener(data as CineCastEvent);
      }
    } catch (error) {
      console.warn('[CineCast] 无法解析原生消息:', messageEvent.data, error);
    }
  };

  if (
    typeof bridge.addEventListener === 'function' &&
    typeof bridge.removeEventListener === 'function'
  ) {
    bridge.addEventListener('message', handleMessage);
    return () => {
      try {
        bridge.removeEventListener?.('message', handleMessage);
      } catch {
        // WebView 已销毁时无需额外处理
      }
    };
  }

  const oldHandler = bridge.onmessage || null;
  bridge.onmessage = handleMessage;
  return () => {
    if (bridge.onmessage === handleMessage) {
      bridge.onmessage = oldHandler;
    }
  };
}
