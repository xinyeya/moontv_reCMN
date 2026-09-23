// Android WebView 原生投屏桥。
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

  // 投屏电视剧时把完整播放列表交给 Android
  playlist?: CineCastPlaylistItem[];
  currentIndex?: number;
  autoPlayNext?: boolean;
}

export interface CineCastEvent {
  event: string;
  state?: CineCastState;
  deviceName?: string;
  errorCode?: string;
  message?: string;
  currentTime?: number;
  duration?: number;
}

export interface CineCastEvent {
  event: string;
  state?: CineCastState;
  deviceName?: string;
  errorCode?: string;
  message?: string;
  currentTime?: number;
  duration?: number;

  // Android 自动切集后返回的集数索引
  episodeIndex?: number;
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

/**
 * 当前页面是否运行在 CineCast Android WebView 中。
 */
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

/**
 * 将当前真实媒体 URL 交给 Android 原生层开始 DLNA 投屏。
 */
export function startCineCast(media: CineCastMedia): boolean {
  const url = media.url?.trim();

  if (!url) {
    console.warn('[CineCast] 当前没有可投屏的视频地址');
    return false;
  }

  // blob: 地址只能在当前浏览器上下文使用，DLNA 设备无法访问。
  if (url.startsWith('blob:')) {
    console.warn('[CineCast] blob URL 无法用于 DLNA 投屏:', url);
    return false;
  }

  // 第一版只允许可被大屏设备直接请求的 HTTP/HTTPS 地址。
  if (!/^https?:\/\//i.test(url)) {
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

/**
 * 后续播放器需要控制大屏时可以直接复用。
 */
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

/**
 * 接收 Android 原生层返回的投屏状态。
 *
 * Android 使用 WebViewCompat.addWebMessageListener 注入 CineCastBridge 时，
 * replyProxy.postMessage(...) 会通过此 message 事件返回网页。
 */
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

  // 兼容不提供 EventTarget 接口的简单桥实现。
  const oldHandler = bridge.onmessage || null;
  bridge.onmessage = handleMessage;

  return () => {
    if (bridge.onmessage === handleMessage) {
      bridge.onmessage = oldHandler;
    }
  };
}
