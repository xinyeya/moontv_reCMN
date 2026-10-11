// Socket.IO 客户端管理
import type { Socket } from 'socket.io-client';
import { io } from 'socket.io-client';

import type {
  ClientToServerEvents,
  ServerToClientEvents,
  WatchRoomConfig,
} from '@/types/watch-room';

export type WatchRoomSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * 猫影适配：内置观影室服务器（scripts/watch-room-server.cjs 配合 start.js）要求
 * Socket.IO 握手携带登录票据，票据由 /api/watch-room-auth 用登录 Cookie 换取，
 * 内容是 `<base64url(JSON)>.<HMAC-SHA256 hex>`，有效期 5 分钟。
 */
export async function fetchWatchRoomTicket(): Promise<string> {
  const response = await fetch('/api/watch-room-auth', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (response.status === 401) {
    throw new Error('请先登录猫影再使用观影室');
  }
  if (!response.ok) {
    throw new Error('观影室服务暂不可用');
  }
  const data = (await response.json()) as { token?: string };
  if (!data || typeof data.token !== 'string' || !data.token) {
    throw new Error('无法获取观影室登录票据');
  }
  return data.token;
}

class WatchRoomSocketManager {
  private serverClockOffset = 0;
  serverNow() { return Date.now() + this.serverClockOffset; }
  private socket: WatchRoomSocket | null = null;
  private config: WatchRoomConfig | null = null;
  private connectionPromise: Promise<WatchRoomSocket> | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private visibilityChangeHandler: (() => void) | null = null;
  private reconnectFailedCallback: (() => void) | null = null;
  private reconnectSuccessCallback: (() => void) | null = null;

  async connect(config: WatchRoomConfig): Promise<WatchRoomSocket> {
    if (this.socket?.connected) {
      return this.socket;
    }

    if (this.connectionPromise) {
      return this.connectionPromise;
    }

    if (this.socket) {
      this.connectionPromise = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          this.connectionPromise = null;
          reject(new Error('Socket connection timeout'));
        }, 10000);

        this.socket!.once('connect', () => {
          clearTimeout(timeout);
          this.connectionPromise = null;
          resolve(this.socket!);
        });

        this.socket!.once('connect_error', (error) => {
          clearTimeout(timeout);
          this.connectionPromise = null;
          reject(error);
        });

        if (!this.socket!.connected) {
          this.socket!.connect();
        }
      });

      return this.connectionPromise;
    }

    this.config = config;

    const socketOptions = {
      transports: ['websocket', 'polling'] as ('websocket' | 'polling')[],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 5,
    };

    if (config.serverType === 'internal') {
      // 内部服务器 - 连接到同一个域名的Socket.IO服务器
      // 使用函数形式的 auth：Socket.IO 会在每次（含自动重连）握手前重新调用，
      // 因此每次都去换取一张新票据，避免票据 5 分钟过期后重连被服务端拒绝。
      this.socket = io({
        ...socketOptions,
        path: '/socket.io', // 使用服务器配置的path
        auth: (done: (data: Record<string, unknown>) => void) => {
          fetchWatchRoomTicket()
            .then((token) => done({ token }))
            .catch(() => done({ token: '' }));
        },
      });
    } else {
      // 外部服务器
      if (!config.externalServerUrl) {
        throw new Error('External server URL is required');
      }

      this.socket = io(config.externalServerUrl, {
        ...socketOptions,
        auth: {
          token: config.externalServerAuth,
          // 多应用隔离 ID，仅在配置时携带（未配置兼容旧版外部服务器）
          ...(config.externalAppId ? { appId: config.externalAppId } : {}),
        },
        extraHeaders: config.externalServerAuth
          ? {
              Authorization: `Bearer ${config.externalServerAuth}`,
            }
          : undefined,
      });
    }

    // 设置事件监听
    this.setupEventListeners();

    // 开始心跳
    this.startHeartbeat();

    // 设置浏览器可见性监听
    this.setupVisibilityListener();

    this.connectionPromise = new Promise((resolve, reject) => {
      if (!this.socket) {
        this.connectionPromise = null;
        reject(new Error('Socket not initialized'));
        return;
      }

      // 使用 once 而不是 on，避免重复注册
      this.socket.once('connect', () => {
        // eslint-disable-next-line no-console
        console.log('[WatchRoom] Connected to server');
        this.connectionPromise = null;
        if (this.socket) {
          resolve(this.socket);
        }
      });

      this.socket.once('connect_error', (error) => {
        // eslint-disable-next-line no-console
        console.error('[WatchRoom] Connection error:', error);
        this.connectionPromise = null;
        reject(error);
      });
    });

    return this.connectionPromise;
  }

  disconnect() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }

    // 移除浏览器可见性监听
    this.removeVisibilityListener();

    if (this.socket) {
      // 移除所有事件监听器
      this.socket.off('connect');
      this.socket.off('disconnect');
      this.socket.off('error');
      this.socket.io.off('reconnect_attempt');
      this.socket.io.off('reconnect');
      this.socket.io.off('reconnect_failed');

      this.socket.disconnect();
      this.socket = null;
    }

    this.connectionPromise = null;
  }

  getSocket(): WatchRoomSocket | null {
    return this.socket;
  }

  isConnected(): boolean {
    return this.socket?.connected ?? false;
  }

  private setupEventListeners() {
    if (!this.socket) return;

    this.socket.on('heartbeat:pong', (data: { timestamp: number }) => {
      if (Number.isFinite(data.timestamp)) this.serverClockOffset = data.timestamp - Date.now();
    });
    this.socket.emit('heartbeat');

    this.socket.on('connect', () => {
      // eslint-disable-next-line no-console
      console.log('[WatchRoom] Socket connected');
    });

    this.socket.on('disconnect', (reason) => {
      // eslint-disable-next-line no-console
      console.log('[WatchRoom] Socket disconnected:', reason);
    });

    this.socket.on('error', (error) => {
      // eslint-disable-next-line no-console
      console.error('[WatchRoom] Socket error:', error);
    });

    // 监听重连尝试
    this.socket.io.on('reconnect_attempt', (attemptNumber) => {
      // eslint-disable-next-line no-console
      console.log('[WatchRoom] Reconnect attempt:', attemptNumber);
    });

    // 监听重连成功
    this.socket.io.on('reconnect', (attemptNumber) => {
      // eslint-disable-next-line no-console
      console.log('[WatchRoom] Reconnected after', attemptNumber, 'attempts');
      this.reconnectSuccessCallback?.();
    });

    // 监听重连失败
    this.socket.io.on('reconnect_failed', () => {
      // eslint-disable-next-line no-console
      console.error('[WatchRoom] Reconnect failed after all attempts');
      this.reconnectFailedCallback?.();
    });
  }

  private startHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }

    this.heartbeatInterval = setInterval(() => {
      if (this.socket?.connected) {
        this.socket.emit('heartbeat');
      }
    }, 15000); // 房间状态无须高频心跳；与 60 秒离线阈值配套
  }

  // 设置浏览器可见性监听
  private setupVisibilityListener() {
    if (typeof document === 'undefined') return;

    this.visibilityChangeHandler = () => {
      if (document.visibilityState === 'visible') {
        // eslint-disable-next-line no-console
        console.log('[WatchRoom] Page became visible, checking connection...');

        // 页面可见时检查连接状态
        if (this.socket && !this.socket.connected) {
          // eslint-disable-next-line no-console
          console.log('[WatchRoom] Socket disconnected, attempting to reconnect...');
          this.socket.connect();
        }
      }
    };

    document.addEventListener('visibilitychange', this.visibilityChangeHandler);
  }

  // 移除浏览器可见性监听
  private removeVisibilityListener() {
    if (typeof document === 'undefined' || !this.visibilityChangeHandler) return;

    document.removeEventListener('visibilitychange', this.visibilityChangeHandler);
    this.visibilityChangeHandler = null;
  }

  // 设置重连失败回调
  setReconnectFailedCallback(callback: () => void) {
    this.reconnectFailedCallback = callback;
  }

  // 设置重连成功回调
  setReconnectSuccessCallback(callback: () => void) {
    this.reconnectSuccessCallback = callback;
  }

  // 手动重连
  async reconnect(): Promise<boolean> {
    if (!this.config) {
      console.error('[WatchRoom] No config available for reconnection');
      return false;
    }

    try {
      // eslint-disable-next-line no-console
      console.log('[WatchRoom] Manual reconnection initiated...');

      // 如果socket存在且未连接，尝试重新连接
      if (this.socket && !this.socket.connected) {
        this.socket.connect();

        // 等待连接结果
        return new Promise((resolve) => {
          const timeout = setTimeout(() => {
            resolve(false);
          }, 5000); // 5秒超时

          this.socket!.once('connect', () => {
            clearTimeout(timeout);
            resolve(true);
          });

          this.socket!.once('connect_error', () => {
            clearTimeout(timeout);
            resolve(false);
          });
        });
      }

      // 如果socket不存在，重新创建连接
      await this.connect(this.config);
      return true;
    } catch (error) {
      console.error('[WatchRoom] Manual reconnection failed:', error);
      return false;
    }
  }
}

// 单例实例
export const watchRoomSocketManager = new WatchRoomSocketManager();
