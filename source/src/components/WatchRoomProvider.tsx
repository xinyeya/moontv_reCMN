'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, react-hooks/exhaustive-deps */

// WatchRoom 全局状态管理 Provider

import { usePathname } from 'next/navigation';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { watchRoomSocketManager } from '@/lib/watch-room-socket';
import {
  getStoredRoomInfo,
  useWatchRoom,
} from '@/hooks/useWatchRoom';

import type {
  ChatMessage,
  Member,
  MusicSyncState,
  Room,
  RoomType,
  ScreenState,
  WatchRoomConfig,
} from '@/types/watch-room';

// Import type from watch-room-socket
type WatchRoomSocket = import('@/lib/watch-room-socket').WatchRoomSocket;

const WATCH_ROOM_NO_CONNECT_KEY = 'watch_room_no_connect';
const WATCH_ROOM_SCREEN_PATH = '/enhanced/watch-room/screen';
const WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY = 'watch_room_no_connect_timestamp';
const WATCH_ROOM_NO_CONNECT_TTL_MS = 10 * 60 * 1000;
// 猫影适配：只有这些页面可能用到观影室，其余页面不维持长连接。
const WATCH_ROOM_PAGE_PATHS = ['/enhanced/watch-room'];

function isTVPagePath(pathname: string | null) {
  return pathname === '/tv' || Boolean(pathname?.startsWith('/tv/'));
}

interface WatchRoomContextType {
  socket: WatchRoomSocket | null;
  isConnected: boolean;
  reconnectFailed: boolean;
  currentRoom: Room | null;
  members: Member[];
  chatMessages: ChatMessage[];
  isOwner: boolean;
  isEnabled: boolean;
  config: WatchRoomConfig | null;

  // 猫影适配：播放控制权（房主始终可控；房主可把控制权授予其他成员）
  canControl: boolean;
  controllers: string[];
  grantControl: (userId: string) => Promise<void>;
  revokeControl: (userId: string) => Promise<void>;

  // 房间操作
  createRoom: (data: {
    name: string;
    description: string;
    password?: string;
    isPublic: boolean;
    roomType: RoomType;
    userName: string;
  }) => Promise<Room>;
  joinRoom: (data: {
    roomId: string;
    password?: string;
    userName: string;
    ownerToken?: string;
  }) => Promise<{ room: Room; members: Member[] }>;
  leaveRoom: () => void;
  getRoomList: () => Promise<Room[]>;

  // 聊天
  sendChatMessage: (content: string, type?: 'text' | 'emoji') => void;

  // 播放控制（供 play/live 页面使用）
  updatePlayState: (state: any) => void;
  seekPlayback: (currentTime: number) => void;
  play: () => void;
  pause: () => void;
  changeVideo: (state: any) => void;
  changeLiveChannel: (state: any) => void;
  startScreenShare: (state: ScreenState) => void;
  stopScreenShare: () => void;
  changeMusic: (state: MusicSyncState) => void;
  updateMusicState: (state: MusicSyncState) => void;
  updateMusicQueue: (state: MusicSyncState) => void;
  playMusic: (state: MusicSyncState) => void;
  pauseMusic: (state: MusicSyncState) => void;
  seekMusic: (state: MusicSyncState) => void;
  clearRoomState: () => void;

  // 重连
  manualReconnect: () => Promise<void>;
  ensureConnected: () => Promise<void>;
}

const WatchRoomContext = createContext<WatchRoomContextType | null>(null);

export const useWatchRoomContext = () => {
  const context = useContext(WatchRoomContext);
  if (!context) {
    throw new Error(
      'useWatchRoomContext must be used within WatchRoomProvider'
    );
  }
  return context;
};

// 安全版本，可以在非 Provider 内使用
export const useWatchRoomContextSafe = () => {
  return useContext(WatchRoomContext);
};

// 猫影适配：目标项目的 Toast 组件已删除（该项目的弹窗库只用于阻塞式确认弹窗），
// 因此这里改用本文件内的内联通知，保留原有通知的文案与时长。
interface WatchRoomNotice {
  message: string;
  type: 'error' | 'info';
  duration: number;
}

// 内联通知的通用样式与主题色（含 dark 变体）
const NOTICE_BASE =
  'flex min-w-[300px] max-w-[min(90vw,560px)] items-start gap-3 rounded-lg px-6 py-3 shadow-lg';
const NOTICE_THEME: Record<WatchRoomNotice['type'], string> = {
  error: 'bg-red-500/90 text-white dark:bg-red-600/90',
  info: 'bg-blue-500/90 text-white dark:bg-blue-600/90',
};

interface WatchRoomProviderProps {
  children: React.ReactNode;
}

export function WatchRoomProvider({ children }: WatchRoomProviderProps) {
  const pathname = usePathname();
  const [config, setConfig] = useState<WatchRoomConfig | null>(null);
  const [isEnabled, setIsEnabled] = useState(false);
  // 猫影适配：原 Toast 状态替换为内联通知状态
  const [notice, setNotice] = useState<WatchRoomNotice | null>(null);
  const [reconnectFailed, setReconnectFailed] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [
    shouldDisableWatchRoomConnection,
    setShouldDisableWatchRoomConnection,
  ] = useState<boolean | null>(null);

  // 猫影适配：内联通知的自动消失定时器（对应原 Toast 组件的 duration 行为）
  useEffect(() => {
    if (!notice) return;

    const timer = window.setTimeout(() => {
      setNotice(null);
    }, notice.duration);

    return () => window.clearTimeout(timer);
  }, [notice]);

  // 处理房间删除的回调
  const handleRoomDeleted = useCallback((data?: { reason?: string }) => {
    console.log('[WatchRoomProvider] Room deleted:', data);

    // 显示提示（猫影适配：改为内联通知，错误样式 4000ms / 普通样式 3000ms）
    if (data?.reason === 'owner_left') {
      setNotice({
        message: '房主已解散房间',
        type: 'error',
        duration: 4000,
      });
    } else {
      setNotice({
        message: '房间已被删除',
        type: 'info',
        duration: 3000,
      });
    }
  }, []);

  // 处理房间状态清除的回调（房主离开超过30秒）
  const handleStateCleared = useCallback(() => {
    console.log('[WatchRoomProvider] Room state cleared');

    setNotice({
      message: '房主已离开，播放状态已清除',
      type: 'info',
      duration: 4000,
    });
  }, []);

  // 猫影适配：同一账号在另一个页签重新入房，服务端已接管本页签的连接。
  // 依然复用本文件的内联通知（不使用已删除的 @/components/Toast）。
  const handleSessionReplaced = useCallback(() => {
    console.log('[WatchRoomProvider] Session replaced by another tab');

    setNotice({
      message: '该账号已在另一个页签打开观影室，本页签的连接已被接管',
      type: 'error',
      duration: 5000,
    });
  }, []);

  const watchRoom = useWatchRoom(
    handleRoomDeleted,
    handleStateCleared,
    // 猫影适配：同一账号在另一个页签加入观影室时，服务端会接管本页签的连接
    // （本页签随之断开），这里用内联通知告知用户，避免被误认为掉线。
    handleSessionReplaced
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const refreshWatchRoomConnectionState = () => {
      const noConnect =
        window.localStorage.getItem(WATCH_ROOM_NO_CONNECT_KEY) === '1';
      const lastActiveAt = Number(
        window.localStorage.getItem(WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY) || 0
      );
      const isScreenPage = pathname === WATCH_ROOM_SCREEN_PATH;
      const isTVPage = isTVPagePath(pathname);
      const isExpired =
        !lastActiveAt ||
        Date.now() - lastActiveAt > WATCH_ROOM_NO_CONNECT_TTL_MS;

      if (noConnect && isExpired) {
        window.localStorage.removeItem(WATCH_ROOM_NO_CONNECT_KEY);
        window.localStorage.removeItem(WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY);
      }

      setShouldDisableWatchRoomConnection(
        isTVPage || (!isScreenPage && noConnect && !isExpired)
      );
    };

    refreshWatchRoomConnectionState();
    const interval = window.setInterval(refreshWatchRoomConnectionState, 30_000);

    return () => window.clearInterval(interval);
  }, [pathname]);

  // 检查登录状态
  useEffect(() => {
    const checkLoginStatus = () => {
      const authInfo = getAuthInfoFromBrowserCookie();
      // 猫影适配：localstorage 模式的认证 Cookie 里只有 password、没有 username，
      // 因此这里判断「Cookie 是否存在」而不是「是否有用户名」。
      // 真正的鉴权由 /api/watch-room-auth 完成，未登录会返回 401。
      const loggedIn = Boolean(authInfo);
      setIsLoggedIn(loggedIn);
    };

    // 初始检查
    checkLoginStatus();

    // 定期检查登录状态（每秒检查一次）
    const interval = setInterval(checkLoginStatus, 1000);

    return () => clearInterval(interval);
  }, []);

  // 手动重连
  const manualReconnect = useCallback(async () => {
    console.log('[WatchRoomProvider] Manual reconnect initiated');
    setReconnectFailed(false);

    const { watchRoomSocketManager } = await import('@/lib/watch-room-socket');
    const success = await watchRoomSocketManager.reconnect();

    if (success) {
      console.log('[WatchRoomProvider] Manual reconnect succeeded');
      // 尝试重新加入房间
      const storedInfo = getStoredRoomInfo();
      if (storedInfo && watchRoom.socket) {
        try {
          const info = storedInfo;
          console.log(
            '[WatchRoomProvider] Attempting to rejoin room after reconnect'
          );
          await watchRoom.joinRoom({
            roomId: info.roomId,
            password: info.password,
            userName: info.userName,
            ownerToken: info.ownerToken,
          });
        } catch (error) {
          console.error(
            '[WatchRoomProvider] Failed to rejoin room after reconnect:',
            error
          );
        }
      }
    } else {
      console.error('[WatchRoomProvider] Manual reconnect failed');
      setReconnectFailed(true);
    }
  }, [watchRoom]);

  // 猫影适配：按需连接。
  // 观影室是「中转式」的实时通道：服务端只负责把播放状态和聊天转发给同房间的人，
  // 不做任何持久化。既然如此，就不该让每个打开网站的页签都白占一条长连接——
  // 只有可能用到观影室的页面（观影室/播放页），或本人已在房间里时，才维持连接。
  const currentRoomId = watchRoom.currentRoom?.id ?? null;
  const [hasStoredCredential, setHasStoredCredential] = useState(false);
  useEffect(() => {
    // 只在房间或路径变化时读一次 localStorage，避免每次渲染都解析
    setHasStoredCredential(Boolean(getStoredRoomInfo()));
  }, [currentRoomId, pathname]);

  const isWatchRoomPage = WATCH_ROOM_PAGE_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  const shouldHoldConnection =
    isWatchRoomPage || Boolean(currentRoomId) ||
    (pathname === '/enhanced/play' && hasStoredCredential);

  const ensureConnected = useCallback(async () => {
    if (!config?.enabled) throw new Error('观影室未启用');
    await watchRoom.connect(config);
    if (!watchRoomSocketManager.isConnected()) throw new Error('连接观影室失败，请登录后重试');
  }, [config, watchRoom.connect]);

  // 加载配置
  useEffect(() => {
    if (shouldDisableWatchRoomConnection === null) {
      return;
    }

    if (shouldDisableWatchRoomConnection) {
      watchRoom.disconnect();
      setConfig({
        enabled: false,
        serverType: 'internal',
      });
      setIsEnabled(false);
      return;
    }

    // 猫影适配：当前页面用不到观影室、本人也不在房间里时断开长连接。
    // 注意这里不能 return —— 配置仍要加载，否则 isEnabled 会停在 false，
    // 侧边栏的「观影室」入口会在别的页面上消失。
    if (!shouldHoldConnection || !isLoggedIn) {
      watchRoom.disconnect();
    }

    let cancelled = false;
    const loadConfig = async () => {
      try {
        // 使用公共 API 获取观影室配置（不需要管理员权限）
        const response = await fetch('/api/server-config');
        if (cancelled) return;
        if (response.ok) {
          const data = await response.json();
          // API 返回格式: { SiteName, StorageType, Version, WatchRoom }
          const watchRoomConfig: WatchRoomConfig = {
            enabled: data.WatchRoom?.enabled ?? false, // 默认不启用
            canCreateRoom: data.WatchRoom?.canCreateRoom === true,
            serverType: data.WatchRoom?.serverType ?? 'internal',
            externalServerUrl: data.WatchRoom?.externalServerUrl,
          };

          // 如果使用外部服务器，需要获取认证信息（需要登录）
          // 猫影适配：内置服务器的握手票据由 socket 客户端在每次（重）连时
          // 通过 fetchWatchRoomTicket() 自行换取，这里不再请求 /api/watch-room-auth。
          if (
            watchRoomConfig.serverType === 'external' &&
            watchRoomConfig.enabled
          ) {
            // 检查用户是否已登录
            if (!isLoggedIn) {
              console.log(
                '[WatchRoom] User not logged in, skipping auth info request'
              );
              // 用户未登录，不调用认证接口
            } else {
              try {
                const authResponse = await fetch('/api/watch-room-auth');
                if (authResponse.ok) {
                  const authData = await authResponse.json();
                  // 猫影适配：该接口返回 { token, username }，
                  // 因此把 token 映射到 externalServerAuth，并忽略 externalAppId。
                  watchRoomConfig.externalServerAuth = authData.token;
                } else {
                  console.error(
                    '[WatchRoom] Failed to load auth info:',
                    authResponse.status
                  );
                  // 如果无法获取认证信息，禁用观影室
                  watchRoomConfig.enabled = false;
                }
              } catch (error) {
                console.error('[WatchRoom] Error loading auth info:', error);
                // 如果无法获取认证信息，禁用观影室
                watchRoomConfig.enabled = false;
              }
            }
          }

          if (cancelled) return;
          setConfig(watchRoomConfig);
          setIsEnabled(watchRoomConfig.enabled);

          // 只在启用了观影室、已登录、且当前页面确实需要时才连接。
          // 内置服务器的握手票据来自 /api/watch-room-auth，未登录必然取不到，
          // 提前跳过可以避免无意义的 5 次重连尝试和「重连失败」提示。
          const shouldConnect =
            watchRoomConfig.enabled &&
            shouldHoldConnection &&
            (watchRoomConfig.serverType === 'external' || isLoggedIn);
          if (shouldConnect) {
            console.log('[WatchRoom] Connecting with config:', watchRoomConfig);

            // 设置重连回调
            const { watchRoomSocketManager } = await import(
              '@/lib/watch-room-socket'
            );
            if (cancelled) return;
            watchRoomSocketManager.setReconnectFailedCallback(() => {
              console.log(
                '[WatchRoomProvider] Reconnect failed callback triggered'
              );
              setReconnectFailed(true);
            });

            watchRoomSocketManager.setReconnectSuccessCallback(() => {
              console.log(
                '[WatchRoomProvider] Reconnect success callback triggered'
              );
              setReconnectFailed(false);
            });

            await watchRoom.connect(watchRoomConfig);
          } else if (!watchRoomConfig.enabled) {
            console.log(
              '[WatchRoom] Watch room is disabled, skipping connection'
            );
          } else if (!shouldHoldConnection) {
            console.log(
              '[WatchRoom] Current page does not need the watch room, skipping connection'
            );
          } else {
            console.log('[WatchRoom] Not logged in, skipping connection');
          }
        } else {
          console.error('[WatchRoom] Failed to load config:', response.status);
          // 加载配置失败时，不连接，保持禁用状态
          const defaultConfig: WatchRoomConfig = {
            enabled: false,
            serverType: 'internal',
          };
          setConfig(defaultConfig);
          setIsEnabled(false);
        }
      } catch (error) {
        console.error('[WatchRoom] Error loading config:', error);
        // 加载配置失败时，不连接，保持禁用状态
        const defaultConfig: WatchRoomConfig = {
          enabled: false,
          serverType: 'internal',
        };
        setConfig(defaultConfig);
        setIsEnabled(false);
      }
    };

    loadConfig();
    return () => { cancelled = true; };
  }, [isLoggedIn, shouldDisableWatchRoomConnection, shouldHoldConnection]);

  // 授权改变或切回页面时只刷新创建权限，不重建已有房间连接。
  useEffect(() => {
    let cancelled = false;
    const refreshPermission = async () => {
      try {
        const response = await fetch('/api/server-config', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled) setConfig(previous => previous ? { ...previous, canCreateRoom: data.WatchRoom?.canCreateRoom === true } : previous);
      } catch { /* 服务端仍会在创建时校验权限。 */ }
    };
    window.addEventListener('focus', refreshPermission);
    window.addEventListener('enhanced-access-changed', refreshPermission);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refreshPermission);
      window.removeEventListener('enhanced-access-changed', refreshPermission);
    };
  }, []);

  // 仅在 Provider 卸载时断开，避免路由切换时误断开房间连接
  useEffect(() => {
    return () => {
      watchRoom.disconnect();
    };
  }, []);

  const contextValue: WatchRoomContextType = useMemo(
    () => ({
      socket: watchRoom.socket,
      isConnected: watchRoom.isConnected,
      reconnectFailed,
      currentRoom: watchRoom.currentRoom,
      members: watchRoom.members,
      chatMessages: watchRoom.chatMessages,
      isOwner: watchRoom.isOwner,
      isEnabled,
      config,
      // 猫影适配：透出播放控制权相关状态与操作
      canControl: watchRoom.canControl,
      controllers: watchRoom.controllers,
      grantControl: watchRoom.grantControl,
      revokeControl: watchRoom.revokeControl,
      createRoom: watchRoom.createRoom,
      joinRoom: watchRoom.joinRoom,
      leaveRoom: watchRoom.leaveRoom,
      getRoomList: watchRoom.getRoomList,
      sendChatMessage: watchRoom.sendChatMessage,
      updatePlayState: watchRoom.updatePlayState,
      seekPlayback: watchRoom.seekPlayback,
      play: watchRoom.play,
      pause: watchRoom.pause,
      changeVideo: watchRoom.changeVideo,
      changeLiveChannel: watchRoom.changeLiveChannel,
      startScreenShare: watchRoom.startScreenShare,
      stopScreenShare: watchRoom.stopScreenShare,
      changeMusic: watchRoom.changeMusic,
      updateMusicState: watchRoom.updateMusicState,
      updateMusicQueue: watchRoom.updateMusicQueue,
      playMusic: watchRoom.playMusic,
      pauseMusic: watchRoom.pauseMusic,
      seekMusic: watchRoom.seekMusic,
      clearRoomState: watchRoom.clearRoomState,
      manualReconnect,
      ensureConnected,
    }),
    // 猫影适配：这个 Provider 包住了整个应用。不 memo 的话，任何一次
    // 「重连失败」「内联通知」之类的局部 state 变化都会让整棵应用树重渲染。
    [watchRoom, reconnectFailed, isEnabled, config, manualReconnect, ensureConnected]
  );

  return (
    <WatchRoomContext.Provider value={contextValue}>
      {children}
      {/* 猫影适配：内联通知取代原 Toast 组件 */}
      {notice && (
        <div className='fixed top-20 left-1/2 z-[9999] -translate-x-1/2'>
          <div className={`${NOTICE_BASE} ${NOTICE_THEME[notice.type]}`}>
            <div className='flex-1 text-sm font-medium break-words whitespace-pre-wrap'>
              {notice.message}
            </div>
            <button
              type='button'
              onClick={() => setNotice(null)}
              aria-label='关闭通知'
              className='shrink-0 rounded p-1 transition-colors hover:bg-white/20'
            >
              ×
            </button>
          </div>
        </div>
      )}
    </WatchRoomContext.Provider>
  );
}
