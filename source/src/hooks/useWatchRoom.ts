// React Hook for Watch Room
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import {
  type WatchRoomSocket,
  watchRoomSocketManager,
} from '@/lib/watch-room-socket';

import type {
  ChatMessage,
  LiveState,
  Member,
  MusicSyncState,
  PlayState,
  Room,
  RoomType,
  ScreenState,
  StoredRoomInfo,
  WatchRoomConfig,
} from '@/types/watch-room';

const STORAGE_KEY = 'watch_room_info';

export function useWatchRoom(
  onRoomDeleted?: (data?: { reason?: string }) => void,
  onStateCleared?: () => void,
  onSessionReplaced?: () => void
) {
  const [socket, setSocket] = useState<WatchRoomSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [currentRoom, setCurrentRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  // 猫影适配：当前登录账号（建房 / 入房时提交给服务端的 userName）。
  // 服务端用「账号」而不是连接 id 判定播放控制权，本地也要用同一个名字
  // 去比对 room.controllers，否则被授权的成员本地仍会以为自己不可控。
  const [myAccount, setMyAccount] = useState('');
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const rejoinInFlightRef = useRef(false);
  // 猫影适配：镜像当前房间/成员，供 joinRoom 判断「是否已经在同一个房间里」，
  // 又不至于把 currentRoom 放进 useCallback 依赖里导致身份频繁变化。
  const currentRoomRef = useRef<Room | null>(null);
  const membersRef = useRef<Member[]>([]);
  const currentRoomIdRef = useRef<string | null>(null);
  useEffect(() => {
    currentRoomRef.current = currentRoom;
    membersRef.current = members;
    currentRoomIdRef.current = currentRoom?.id ?? null;
  }, [currentRoom, members]);

  // 猫影适配：被房主授予播放控制权的账号列表（房主本人不在其中）。
  const controllers = useMemo(
    () => currentRoom?.controllers ?? [],
    [currentRoom?.controllers]
  );

  // 猫影适配：播放控制权 = 房主，或账号出现在 controllers 里；
  // 旧版服务端不下发 controllers，此时回退到成员上的 canControl 标记。
  const canControl = useMemo(() => {
    if (isOwner) return true;
    if (!myAccount) return false;
    if (controllers.includes(myAccount)) return true;
    return members.some(
      (m) =>
        m.canControl === true &&
        (m.name === myAccount || m.account === myAccount)
    );
  }, [isOwner, myAccount, controllers, members]);

  // 重新加入房间（自动重连）
  const rejoinRoom = useCallback(async (info: StoredRoomInfo) => {
    if (rejoinInFlightRef.current) {
      return;
    }

    rejoinInFlightRef.current = true;
    console.log('[WatchRoom] Auto-rejoining room:', info.roomId);
    try {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !watchRoomSocketManager.isConnected()) {
        console.error('[WatchRoom] Not connected, cannot rejoin');
        return;
      }

      const result = await new Promise<{ room: Room; members: Member[] }>((resolve, reject) => {
        sock.emit('room:join', {
          roomId: info.roomId,
          password: info.password,
          userName: info.userName,
          ownerToken: info.ownerToken, // 发送房主令牌
        }, (response) => {
          if (response.success && response.room && response.members) {
            resolve({ room: response.room, members: response.members });
          } else {
            reject(new Error(response.error || '重新加入房间失败'));
          }
        });
      });

      setCurrentRoom(result.room);
      setMembers(result.members);
      // 猫影适配：记录本次重连使用的账号，供控制权判定使用。
      setMyAccount(info.userName);
      // 根据服务器返回的 room.ownerId 判断是否是房主
      setIsOwner(result.room.ownerId === sock.id);
      console.log('[WatchRoom] Successfully rejoined room:', result.room.name);
    } catch (error) {
      console.error('[WatchRoom] Failed to rejoin room:', error);
      clearStoredRoomInfo();
    } finally {
      rejoinInFlightRef.current = false;
    }
  }, []);

  const scheduleRejoin = useCallback((info: StoredRoomInfo, delay = 300) => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
    }

    reconnectTimeoutRef.current = setTimeout(() => {
      rejoinRoom(info);
    }, delay);
  }, [rejoinRoom]);

  // 连接到服务器
  const connect = useCallback(async (config: WatchRoomConfig) => {
    try {
      const sock = await watchRoomSocketManager.connect(config);
      setSocket(sock);
      setIsConnected(true);

      // 尝试自动重连房间
      const storedInfo = getStoredRoomInfo();
      if (storedInfo) {
        console.log('[WatchRoom] Attempting to reconnect to room:', storedInfo.roomId);
        scheduleRejoin(storedInfo);
      }
    } catch (error) {
      console.error('[WatchRoom] Failed to connect:', error);
      setIsConnected(false);
    }
  }, [scheduleRejoin]);

  // 断开连接
  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
    }
    watchRoomSocketManager.disconnect();
    setSocket(null);
    setIsConnected(false);
    setCurrentRoom(null);
    setMembers([]);
    setChatMessages([]);
    setIsOwner(false);
  }, []);

  // 创建房间
  const createRoom = useCallback(
    async (data: { name: string; description: string; password?: string; isPublic: boolean; roomType: RoomType; userName: string }) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !watchRoomSocketManager.isConnected()) {
        throw new Error('Not connected');
      }

      return new Promise<Room>((resolve, reject) => {
        sock.emit('room:create', data, (response) => {
          if (response.success && response.room) {
            setCurrentRoom(response.room);
            setIsOwner(true);
            // 猫影适配：房主账号即本次建房使用的 userName。
            setMyAccount(data.userName);
            // 创建房间时，手动设置房主的成员信息
            setMembers([{
              id: sock.id!,
              name: data.userName,
              isOwner: true,
              lastHeartbeat: Date.now(),
            }]);
            storeRoomInfo({
              roomId: response.room.id,
              roomName: response.room.name,
              isOwner: true,
              userName: data.userName,
              password: data.password,
              ownerToken: response.room.ownerToken, // 保存房主令牌
              timestamp: Date.now(),
            });
            resolve(response.room);
          } else {
            reject(new Error(response.error || '创建房间失败'));
          }
        });
      });
    },
    []
  );

  // 加入房间
  const joinRoom = useCallback(
    async (data: { roomId: string; password?: string; userName: string; ownerToken?: string }) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !watchRoomSocketManager.isConnected()) {
        throw new Error('Not connected');
      }

      // 猫影适配：已经在同一个房间里就不再发一次入房请求。
      // 否则同一个账号（例如换个页签打开邀请链接）会在服务端多占一个成员位，
      // 房间人数虚增，连接也被重复建立。
      if (currentRoomIdRef.current === data.roomId) {
        const existing = currentRoomRef.current;
        if (existing) {
          return { room: existing, members: membersRef.current };
        }
      }

      return new Promise<{ room: Room; members: Member[] }>((resolve, reject) => {
        sock.emit('room:join', data, (response) => {
          if (response.success && response.room && response.members) {
            setCurrentRoom(response.room);
            setMembers(response.members);
            // 猫影适配：记录入房账号，用于比对 room.controllers。
            setMyAccount(data.userName);
            // 根据服务器返回的 room.ownerId 判断是否是房主
            const isRoomOwner = response.room.ownerId === sock.id;
            setIsOwner(isRoomOwner);
            storeRoomInfo({
              roomId: response.room.id,
              roomName: response.room.name,
              isOwner: isRoomOwner,
              userName: data.userName,
              password: data.password,
              ownerToken: isRoomOwner ? (response.room.ownerToken || data.ownerToken) : undefined,
              timestamp: Date.now(),
            });
            resolve({ room: response.room, members: response.members });
          } else {
            reject(new Error(response.error || '加入房间失败'));
          }
        });
      });
    },
    []
  );

  // 离开房间
  const leaveRoom = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock) return;

    sock.emit('room:leave');
    setCurrentRoom(null);
    setMembers([]);
    setChatMessages([]);
    setIsOwner(false);
    clearStoredRoomInfo();
  }, []);

  // 获取房间列表
  const getRoomList = useCallback(async (): Promise<Room[]> => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock || !watchRoomSocketManager.isConnected()) {
      throw new Error('Not connected');
    }

    return new Promise((resolve) => {
      sock.emit('room:list', (rooms) => {
        resolve(rooms);
      });
    });
  }, []);

  // 发送聊天消息
  const sendChatMessage = useCallback(
    (content: string, type: 'text' | 'emoji' = 'text') => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !currentRoom) return;

      sock.emit('chat:message', { content, type });
    },
    [currentRoom]
  );

  // 更新播放状态
  const updatePlayState = useCallback(
    (state: PlayState) => {
      const sock = watchRoomSocketManager.getSocket();
      // 猫影适配：控制权不再只属于房主，被授权的成员同样可以操作。
      if (!sock || !canControl) {
        console.log('[WatchRoom] Cannot update play state - 无播放控制权', {
          hasSocket: !!sock,
          canControl,
        });
        return;
      }

      console.log('[WatchRoom] Emitting play:update with state:', state);
      sock.emit('play:update', state);
    },
    [canControl]
  );

  // 跳转播放进度
  const seekPlayback = useCallback(
    (currentTime: number) => {
      const sock = watchRoomSocketManager.getSocket();
      // 猫影适配：跳转进度同样按「房主或被授权成员」放行。
      if (!sock || !canControl) {
        console.log('[WatchRoom] Cannot seek - 无播放控制权', { canControl });
        return;
      }

      console.log('[WatchRoom] Emitting play:seek with time:', currentTime);
      sock.emit('play:seek', currentTime);
    },
    [canControl]
  );

  // 播放
  const play = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    // 猫影适配：被授权的成员也可以播放。
    if (!sock || !canControl) {
      console.log('[WatchRoom] Cannot play - 无播放控制权', { canControl });
      return;
    }

    console.log('[WatchRoom] Emitting play:play');
    sock.emit('play:play');
  }, [canControl]);

  // 暂停
  const pause = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    // 猫影适配：被授权的成员也可以暂停。
    if (!sock || !canControl) {
      console.log('[WatchRoom] Cannot pause - 无播放控制权', { canControl });
      return;
    }

    console.log('[WatchRoom] Emitting play:pause');
    sock.emit('play:pause');
  }, [canControl]);

  // 切换视频
  const changeVideo = useCallback(
    (state: PlayState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock) {
        console.log('[WatchRoom] Cannot change video - no socket');
        return;
      }
      // 猫影适配：房主或被授权的成员都可以换集 / 换源。
      if (!canControl) {
        console.log('[WatchRoom] Cannot change video - 无播放控制权');
        return;
      }

      console.log('[WatchRoom] Emitting play:change with state:', state);
      sock.emit('play:change', state);
    },
    [canControl]
  );

  // 切换直播频道
  const changeLiveChannel = useCallback(
    (state: LiveState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('live:change', state);
    },
    [isOwner]
  );

  // 开始屏幕共享
  const startScreenShare = useCallback(
    (state: ScreenState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('screen:start', state);
    },
    [isOwner]
  );

  // 停止屏幕共享
  const stopScreenShare = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock || !isOwner) return;

    sock.emit('screen:stop');
  }, [isOwner]);

  const changeMusic = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:change', state);
    },
    [isOwner]
  );

  const updateMusicState = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:update', state);
    },
    [isOwner]
  );

  const updateMusicQueue = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:update', state);
    },
    [isOwner]
  );

  const playMusic = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:play', state);
    },
    [isOwner]
  );

  const pauseMusic = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:pause', state);
    },
    [isOwner]
  );

  const seekMusic = useCallback(
    (state: MusicSyncState) => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !isOwner) return;

      sock.emit('music:seek', state);
    },
    [isOwner]
  );

  // 清除房间播放状态（房主或被授权成员离开播放/直播页面时调用）
  const clearRoomState = useCallback(() => {
    const sock = watchRoomSocketManager.getSocket();
    if (!sock) {
      console.log('[WatchRoom] Cannot clear state - no socket');
      return;
    }
    // 猫影适配：控制权不限于房主，被授权的成员也可以清除播放状态。
    if (!canControl) {
      console.log('[WatchRoom] Cannot clear state - 无播放控制权');
      return;
    }

    console.log('[WatchRoom] Emitting state:clear');
    sock.emit('state:clear');
  }, [canControl]);

  // 猫影适配：房主授予 / 收回播放控制权的公共实现（targetUserId 为成员连接 id）。
  const changeControl = useCallback(
    (
      event: 'room:grant-control' | 'room:revoke-control',
      targetUserId: string,
      failMessage: string
    ): Promise<void> => {
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !watchRoomSocketManager.isConnected()) {
        return Promise.reject(new Error('Not connected'));
      }

      return new Promise<void>((resolve, reject) => {
        sock.emit(event, { targetUserId }, (response) => {
          if (response.success) {
            resolve();
          } else {
            reject(new Error(response.error || failMessage));
          }
        });
      });
    },
    []
  );

  // 猫影适配：授予播放控制权（仅房主可用，服务端会再次校验）。
  const grantControl = useCallback(
    (targetUserId: string): Promise<void> =>
      changeControl('room:grant-control', targetUserId, '授予播放控制权失败'),
    [changeControl]
  );

  // 猫影适配：收回播放控制权（仅房主可用，服务端会再次校验）。
  const revokeControl = useCallback(
    (targetUserId: string): Promise<void> =>
      changeControl('room:revoke-control', targetUserId, '收回播放控制权失败'),
    [changeControl]
  );

  // 设置事件监听
  // 猫影适配：依赖数组刻意很窄，不放 currentRoom。房主每 5 秒广播一次
  // play:update，每次都会生成新的 room 对象；一旦把 currentRoom 写进依赖，
  // 这 15 个监听器每 5 秒就会被整体摘除再重新注册，窗口期内到达的事件会直接
  // 丢失。房间状态一律用函数式 setCurrentRoom 读取，回调本身也是稳定的，
  // 因此这里只在 socket（以及稳定的回调）变化时重建监听。
  useEffect(() => {
    if (!socket) return;

    // 房间事件
    socket.on('room:joined', (data) => {
      setCurrentRoom(data.room);
      setMembers(data.members);
    });

    socket.on('room:member-joined', (member) => {
      setMembers((prev) => {
        const next = prev.filter((existing) => existing.id !== member.id);
        next.push(member);
        return next;
      });
    });

    socket.on('room:member-left', (userId) => {
      setMembers((prev) => prev.filter((m) => m.id !== userId));
    });

    // 猫影适配：播放控制权变更后服务端会下发完整快照（controllers + members），
    // 这里直接用服务端给的 members，避免丢掉 account / canControl 字段。
    socket.on('room:control-changed', (data) => {
      setCurrentRoom((prev) =>
        prev ? { ...prev, controllers: data.controllers } : null
      );
      setMembers(data.members);
    });

    socket.on('room:deleted', (data?: { reason?: string }) => {
      console.log('[WatchRoom] Room deleted:', data);

      // 调用回调显示Toast
      onRoomDeleted?.(data);

      setCurrentRoom(null);
      setMembers([]);
      setChatMessages([]);
      clearStoredRoomInfo();
    });

    // 猫影适配：同一账号在别的页签重新入房时，服务端会接管这条旧连接并随即
    // 断开它；此时本地必须清干净房间状态，否则界面会停在一个已经失效的房间上。
    socket.on('room:session-replaced', () => {
      console.log('[WatchRoom] Session replaced by another tab');

      onSessionReplaced?.();

      setCurrentRoom(null);
      setMembers([]);
      setChatMessages([]);
      setIsOwner(false);
      clearStoredRoomInfo();
    });

    // 播放事件
    // 猫影适配：这里不再用 currentRoom 做判断，交给函数式更新，
    // 这样监听器闭包里就不会读到过期的房间。
    socket.on('play:update', (state) => {
      setCurrentRoom((prev) =>
        prev ? { ...prev, currentState: state } : null
      );
    });

    // 视频切换事件（换集、换源）
    socket.on('play:change', (state) => {
      setCurrentRoom((prev) =>
        prev ? { ...prev, currentState: state } : null
      );
    });

    // 直播频道切换事件
    socket.on('live:change', (state) => {
      setCurrentRoom((prev) =>
        prev ? { ...prev, currentState: state } : null
      );
    });

    // 屏幕共享事件
    socket.on('screen:start', (state) => {
      setCurrentRoom((prev) =>
        prev ? { ...prev, currentState: state } : null
      );
    });

    socket.on('screen:stop', () => {
      setCurrentRoom((prev) => (prev ? { ...prev, currentState: null } : null));
    });

    // 猫影适配：同样去掉 currentRoom 判断，避免窄依赖下读到旧闭包。
    const handleMusicState = (state: MusicSyncState) => {
      setCurrentRoom((prev) =>
        prev ? { ...prev, currentState: state } : null
      );
    };

    socket.on('music:change', handleMusicState);
    socket.on('music:update', handleMusicState);
    socket.on('music:queue', handleMusicState);
    socket.on('music:play', (state) => {
      setCurrentRoom((prev) => {
        if (!prev || prev.currentState?.type !== 'music') return prev;
        return {
          ...prev,
          currentState: { ...prev.currentState, ...state, isPlaying: true },
        };
      });
    });
    socket.on('music:pause', (state) => {
      setCurrentRoom((prev) => {
        if (!prev || prev.currentState?.type !== 'music') return prev;
        return {
          ...prev,
          currentState: { ...prev.currentState, ...state, isPlaying: false },
        };
      });
    });
    socket.on('music:seek', (state) => {
      setCurrentRoom((prev) => {
        if (!prev || prev.currentState?.type !== 'music') return prev;
        return {
          ...prev,
          currentState: { ...prev.currentState, ...state },
        };
      });
    });

    // 聊天事件
    socket.on('chat:message', (message) => {
      setChatMessages((prev) => [...prev.slice(-199), message]);
    });

    // 状态清除事件（房主心跳超时）
    socket.on('state:cleared', () => {
      console.log('[WatchRoom] Room state cleared by server (owner inactive)');

      // 清除当前房间的播放/直播状态
      setCurrentRoom((prev) => (prev ? { ...prev, currentState: null } : null));

      // 调用回调显示Toast
      onStateCleared?.();
    });

    // 连接状态
    socket.on('connect', () => {
      setIsConnected(true);
      const storedInfo = getStoredRoomInfo();
      if (storedInfo) {
        scheduleRejoin(storedInfo);
      }
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    return () => {
      socket.off('room:joined');
      socket.off('room:member-joined');
      socket.off('room:member-left');
      socket.off('room:control-changed');
      socket.off('room:deleted');
      socket.off('room:session-replaced');
      socket.off('play:update');
      socket.off('play:change');
      socket.off('live:change');
      socket.off('screen:start');
      socket.off('screen:stop');
      socket.off('music:change');
      socket.off('music:update');
      socket.off('music:queue');
      socket.off('music:play');
      socket.off('music:pause');
      socket.off('music:seek');
      socket.off('chat:message');
      socket.off('state:cleared');
      socket.off('connect');
      socket.off('disconnect');
    };
  }, [
    socket,
    onRoomDeleted,
    onStateCleared,
    onSessionReplaced,
    scheduleRejoin,
  ]);

  // 清理
  useEffect(() => {
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, []);

  return {
    socket,
    isConnected,
    currentRoom,
    members,
    chatMessages,
    isOwner,
    // 猫影适配：播放控制权（房主或被授权成员）以及已授权账号列表
    canControl,
    controllers,
    connect,
    disconnect,
    createRoom,
    joinRoom,
    leaveRoom,
    getRoomList,
    sendChatMessage,
    updatePlayState,
    seekPlayback,
    play,
    pause,
    changeVideo,
    changeLiveChannel,
    startScreenShare,
    stopScreenShare,
    changeMusic,
    updateMusicState,
    updateMusicQueue,
    playMusic,
    pauseMusic,
    seekMusic,
    clearRoomState,
    grantControl,
    revokeControl,
  };
}

// 猫影适配：当前登录账号。房间里存的是账号，本地比对 controllers 时要用同一个值。
function currentAccountName(): string {
  try {
    return getAuthInfoFromBrowserCookie()?.username || '';
  } catch {
    return '';
  }
}

// 存储房间信息到 localStorage
function storeRoomInfo(info: StoredRoomInfo) {
  // 猫影适配：把房间凭据绑定到账号。否则同一个浏览器换个账号登录时，
  // 新账号会继承上一个账号的 ownerToken，被当成房主。
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...info, account: currentAccountName() })
  );
}

// 获取存储的房间信息
export function getStoredRoomInfo(): StoredRoomInfo | null {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return null;

  try {
    const info: StoredRoomInfo = JSON.parse(stored);
    // 检查是否过期（24小时）
    if (Date.now() - info.timestamp > 24 * 60 * 60 * 1000) {
      clearStoredRoomInfo();
      return null;
    }
    // 猫影适配：房间凭据属于另一个账号时一律作废，
    // 避免换账号后自动以别人的房主身份重连。
    const account = currentAccountName();
    if (info.account && account && info.account !== account) {
      clearStoredRoomInfo();
      return null;
    }
    return info;
  } catch {
    return null;
  }
}

// 清除存储的房间信息
function clearStoredRoomInfo() {
  localStorage.removeItem(STORAGE_KEY);
}
