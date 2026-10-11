/* eslint-disable no-console */
// 观影室首页 - 选项卡式界面
'use client';

import {
  CheckCircle,
  Info,
  List as ListIcon,
  Lock,
  RefreshCw,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { buildPlayerUrl, isSamePlayback } from '@/lib/watch-room-navigation';
import { getStoredRoomInfo } from '@/hooks/useWatchRoom';

import { useWatchRoomContext } from '@/components/WatchRoomProvider';

import PageLayout from '@/enhanced/components/PageLayout';

import type { PlayState, Room, RoomType } from '@/types/watch-room';

type TabType = 'create' | 'join' | 'list';

type NoticeType = 'success' | 'error' | 'info';

interface NoticeState {
  message: string;
  type: NoticeType;
}

const NOTICE_COLORS: Record<NoticeType, string> = {
  success: 'bg-green-500/95 dark:bg-green-600/90',
  error: 'bg-red-500/95 dark:bg-red-600/90',
  info: 'bg-blue-500/95 dark:bg-blue-600/90',
};

function NoticeIcon({ type }: { type: NoticeType }) {
  if (type === 'success') return <CheckCircle className='h-5 w-5' />;
  if (type === 'error') return <XCircle className='h-5 w-5' />;
  return <Info className='h-5 w-5' />;
}

// 猫影适配：本项目没有 @/components/Toast，这里用页内自带的轻量提示条替代 Toast，
// 提示文案与来源项目保持一致（顶部居中，默认 3 秒后自动消失）。
function InlineNotice({
  notice,
  onDismiss,
}: {
  notice: NoticeState;
  onDismiss: () => void;
}) {
  return (
    <div className='fixed top-20 left-1/2 z-[9999] -translate-x-1/2'>
      <div
        role='status'
        className={`${
          NOTICE_COLORS[notice.type]
        } flex min-w-[300px] max-w-[min(90vw,560px)] items-start gap-3 rounded-lg px-6 py-3 text-white shadow-lg`}
      >
        <div className='flex-shrink-0'>
          <NoticeIcon type={notice.type} />
        </div>
        <div className='flex-1 text-sm font-medium whitespace-pre-wrap break-words'>
          {notice.message}
        </div>
        <button
          onClick={onDismiss}
          aria-label='关闭提示'
          className='flex-shrink-0 rounded p-1 transition-colors hover:bg-white/20'
        >
          <X className='h-4 w-4' />
        </button>
      </div>
    </div>
  );
}

// 猫影适配：用本地 state + 自行清理的 setTimeout 复刻 Toast 的自动消失行为
function useInlineNotice() {
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearNoticeTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // 组件卸载时清理定时器，避免在已卸载的组件上更新状态
  useEffect(() => clearNoticeTimer, [clearNoticeTimer]);

  const showNotice = useCallback(
    (message: string, type: NoticeType = 'info', duration = 3000) => {
      clearNoticeTimer();
      setNotice({ message, type });
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setNotice(null);
      }, duration);
    },
    [clearNoticeTimer]
  );

  const dismissNotice = useCallback(() => {
    clearNoticeTimer();
    setNotice(null);
  }, [clearNoticeTimer]);

  return { notice, showNotice, dismissNotice };
}

function getScreenShareHostSupportError() {
  if (typeof window === 'undefined') return null;

  if (!window.isSecureContext) {
    return '当前环境不是安全上下文（HTTPS/localhost），不支持屏幕共享';
  }

  if (!navigator.mediaDevices?.getDisplayMedia) {
    return '当前浏览器不支持屏幕共享';
  }

  if (typeof window.RTCPeerConnection === 'undefined') {
    return '当前浏览器不支持实时屏幕传输';
  }

  return null;
}

function getScreenShareViewerSupportError() {
  if (typeof window === 'undefined') return null;

  if (typeof window.RTCPeerConnection === 'undefined') {
    return '当前浏览器不支持实时屏幕传输';
  }

  return null;
}

// 猫影适配：来源项目用 catch (error: any) 读取 error.message，
// 这里改成类型安全的写法，避免 @typescript-eslint/no-explicit-any 警告。
function getErrorMessage(error: unknown): string | null {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return null;
}

// 猫影适配：本次迁移只支持「进度同步」与「屏幕共享」，一起听（music）与直播（live）
// 均不在范围内。但 RoomType / Room['currentState'] 的类型里仍然保留 music、live
// （服务端可能返回），所以下面两个函数只负责展示文案，不包含任何跳转。
function formatRoomType(roomType: RoomType) {
  if (roomType === 'screen') return '屏幕共享';
  if (roomType === 'music') return '一起听';
  return '进度同步';
}

type RoomState = NonNullable<Room['currentState']>;

// 房间卡片里的状态摘要
function summarizeRoomState(state: RoomState) {
  switch (state.type) {
    case 'play':
      return `正在播放: ${state.videoName}`;
    case 'live':
      return `正在观看: ${state.channelName}`;
    case 'music':
      return `正在听: ${state.song.name} - ${state.song.artist}`;
    case 'screen':
      return '正在共享屏幕';
  }
}

// 房员等待横幅里的一行说明
function describeRoomState(state: RoomState) {
  switch (state.type) {
    case 'play':
      return state.videoName || '未知视频';
    case 'live':
      return state.channelName || '未知频道';
    case 'music':
      return state.song.name;
    case 'screen':
      return '屏幕共享进行中';
  }
}

export default function WatchRoomPage() {
  return (
    <Suspense fallback={null}>
      <WatchRoomPageContent />
    </Suspense>
  );
}

function WatchRoomPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkRoomId = searchParams.get('room');
  const watchRoom = useWatchRoomContext();
  const {
    getRoomList,
    isConnected,
    createRoom,
    joinRoom,
    currentRoom,
    isOwner,
    members,
    socket,
    // 猫影适配：被房主授予播放控制权的账号列表
    controllers,
  } = watchRoom;
  const [activeTab, setActiveTab] = useState<TabType>('create');
  const canCreateRoom = watchRoom.config?.canCreateRoom === true;
  useEffect(() => {
    if (!canCreateRoom)
      setActiveTab((tab) => (tab === 'create' ? 'join' : tab));
  }, [canCreateRoom]);
  // 猫影适配：房间内可控制播放的人数。Room.controllers 只包含被授权的账号，
  // 房主始终可控且不在其中，因此这里只统计获授权的成员。
  const inRoomControllerCount = controllers.length;
  // 猫影适配：用页内提示条替代不存在 @/components/Toast
  const { notice, showNotice, dismissNotice } = useInlineNotice();

  // 获取当前登录用户（在客户端挂载后读取，避免 hydration 错误）
  const [currentUsername, setCurrentUsername] = useState<string>('游客');

  useEffect(() => {
    const authInfo = getAuthInfoFromBrowserCookie();
    setCurrentUsername(authInfo?.username || '游客');
  }, []);

  // 创建房间表单（猫影适配：只保留「进度同步」与「屏幕共享」两种类型）
  const [createForm, setCreateForm] = useState({
    roomName: '',
    description: '',
    password: '',
    isPublic: true,
    roomType: 'sync' as RoomType,
  });

  // 加入房间表单
  const [joinForm, setJoinForm] = useState({
    roomId: '',
    password: '',
  });

  // 房间列表
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [joinLoading, setJoinLoading] = useState(false);

  const getAvatarText = (name?: string) =>
    name?.trim().charAt(0).toUpperCase() || '用';

  // 加载房间列表
  const loadRooms = useCallback(
    async (showLoading = false) => {
      if (!isConnected) return;

      if (showLoading) {
        setLoading(true);
      }
      try {
        const roomList = await getRoomList();
        setRooms(roomList);
      } catch (error) {
        console.error('[WatchRoom] Failed to load rooms:', error);
      } finally {
        if (showLoading) {
          setLoading(false);
        }
      }
    },
    [getRoomList, isConnected]
  );

  // 切换到房间列表 tab 时加载房间
  useEffect(() => {
    if (activeTab !== 'list') return;

    loadRooms(true);
    // 每5秒刷新一次
    const interval = setInterval(() => loadRooms(false), 5000);
    return () => clearInterval(interval);
  }, [activeTab, loadRooms]);

  // 处理创建房间
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.roomName.trim()) {
      showNotice('请输入房间名称', 'error');
      return;
    }

    if (createForm.roomType === 'screen') {
      const supportError = getScreenShareHostSupportError();
      if (supportError) {
        showNotice(`当前设备无法创建屏幕共享房间：${supportError}`, 'error');
        return;
      }
    }

    setCreateLoading(true);
    try {
      await createRoom({
        name: createForm.roomName.trim(),
        description: createForm.description.trim(),
        password: createForm.password.trim() || undefined,
        isPublic: createForm.isPublic,
        roomType: createForm.roomType,
        userName: currentUsername,
      });

      // 清空表单
      setCreateForm({
        roomName: '',
        description: '',
        password: '',
        isPublic: true,
        roomType: 'sync',
      });
    } catch (error) {
      showNotice(getErrorMessage(error) || '创建房间失败', 'error');
    } finally {
      setCreateLoading(false);
    }
  };

  // 处理加入房间
  const handleJoinRoom = async (e: React.FormEvent, roomId?: string) => {
    e.preventDefault();
    const targetRoomId = roomId || joinForm.roomId.trim().toUpperCase();
    if (!targetRoomId) {
      showNotice('请输入房间ID', 'error');
      return;
    }

    const targetRoom = rooms.find((room) => room.id === targetRoomId);
    if (targetRoom?.roomType === 'screen') {
      const supportError = getScreenShareViewerSupportError();
      if (supportError) {
        showNotice(`当前设备无法加入屏幕共享房间：${supportError}`, 'error');
        return;
      }
    }

    setJoinLoading(true);
    try {
      await joinRoom({
        roomId: targetRoomId,
        password: joinForm.password.trim() || undefined,
        userName: currentUsername,
      });

      // 清空表单
      setJoinForm({
        roomId: '',
        password: '',
      });

      // 注意：加入房间后，isOwner 状态会在 useWatchRoom 中更新
      // 跳转逻辑会在 useEffect 中处理
    } catch (error) {
      showNotice(getErrorMessage(error) || '加入房间失败', 'error');
    } finally {
      setJoinLoading(false);
    }
  };

  // 通过邀请链接进入时自动加入房间（已加入则跳过）
  const autoJoinAttemptedRef = useRef(false);
  useEffect(() => {
    if (!linkRoomId || autoJoinAttemptedRef.current) return;

    const normalizedLinkRoomId = linkRoomId.trim().toUpperCase();

    // 猫影适配：已经在这个房间里时不再重复加入 —— 二次 joinRoom 会让成员数重复计入，
    // 并产生一次多余的连接/重连动作。这里只提示用户，不发任何加入请求。
    if (currentRoom?.id === normalizedLinkRoomId) {
      autoJoinAttemptedRef.current = true;
      showNotice('你已经在这个房间里了', 'info');
      return;
    }

    if (!isConnected || currentRoom) return;

    const storedRoomInfo = getStoredRoomInfo();

    // 房主不接受邀请链接：直接拒绝加入
    if (storedRoomInfo?.isOwner) {
      autoJoinAttemptedRef.current = true;
      showNotice('你是房间房主，无法通过邀请链接加入', 'error');
      return;
    }

    // 猫影适配：本地已经存有同一房间的房员凭据且连接正常时，
    // useWatchRoom 会自动（重新）加入该房间，这里同样跳过，避免重复入房。
    if (
      socket?.connected &&
      !storedRoomInfo?.isOwner &&
      storedRoomInfo?.roomId?.toUpperCase() === normalizedLinkRoomId
    ) {
      autoJoinAttemptedRef.current = true;
      return;
    }

    autoJoinAttemptedRef.current = true;
    joinRoom({
      roomId: normalizedLinkRoomId,
      userName: currentUsername,
    }).catch((error: unknown) => {
      showNotice(getErrorMessage(error) || '加入房间失败', 'error');
    });
  }, [
    linkRoomId,
    isConnected,
    currentRoom,
    socket,
    currentUsername,
    joinRoom,
    showNotice,
  ]);

  // 记录最近一次跟随房主跳转的播放状态，用于避免同一内容被重复跳转
  const followedPlaybackRef = useRef<PlayState | null>(null);

  // 跟随房主播放：猫影适配，用 buildPlayerUrl 生成播放页地址
  // （来源项目硬编码 `/play?id=…&source=…`，猫影还有增强版播放页），
  // 并用 isSamePlayback 判断内容未变化时不重复跳转。
  const followPlayback = useCallback(
    (state: PlayState) => {
      const followed = followedPlaybackRef.current;
      if (followed && isSamePlayback(state, followed)) return;

      followedPlaybackRef.current = state;
      router.push(buildPlayerUrl(state, currentRoom?.id));
    },
    [router, currentRoom?.id]
  );

  // 顶部等待横幅的「立即加入」：进度同步房跟随房主，屏幕共享房进入共享页
  const handleJoinNow = () => {
    const state = currentRoom?.currentState;
    if (!state) return;

    if (state.type === 'play') {
      followPlayback(state);
      return;
    }

    if (state.type === 'screen') {
      router.push('/enhanced/watch-room/screen');
    }
    // 猫影适配：直播 / 一起听不在本次迁移范围内，不做任何跳转
  };

  // 监听房间状态，房员加入后自动跟随房主播放
  useEffect(() => {
    if (!currentRoom || isOwner) return;

    if (currentRoom.roomType === 'screen') {
      router.push('/enhanced/watch-room/screen');
      return;
    }

    // 猫影适配：一起听（music）不在本次迁移范围内，已移除 /watch-room/music 跳转

    // 进度同步房：房主正在播放时自动跟随
    const state = currentRoom.currentState;
    if (state?.type === 'play') {
      followPlayback(state);
    }
    // 房主暂无播放状态时停留在本页等待，房主开始播放后会收到 play:change 自动跟随
  }, [currentRoom, isOwner, router, followPlayback]);

  // 监听房主的主动操作（切换视频）
  useEffect(() => {
    if (!currentRoom || isOwner) return;

    if (currentRoom.roomType === 'screen') return;

    const handlePlayChange = (state: PlayState) => {
      if (state.type === 'play') {
        followPlayback(state);
      }
    };

    // 监听房主切换视频的事件
    // 猫影适配：直播（live:change）不在本次迁移范围内，已移除对应监听
    if (socket) {
      socket.on('play:change', handlePlayChange);

      return () => {
        socket.off('play:change', handlePlayChange);
      };
    }
  }, [currentRoom, isOwner, socket, followPlayback]);

  // 屏幕共享房间创建/加入后直接进入共享页
  useEffect(() => {
    if (currentRoom?.roomType === 'screen') {
      router.push('/enhanced/watch-room/screen');
    }
  }, [currentRoom?.id, currentRoom?.roomType, router]);

  // 从房间列表加入房间
  const handleJoinFromList = (room: Room) => {
    if (room.roomType === 'screen') {
      const supportError = getScreenShareViewerSupportError();
      if (supportError) {
        showNotice(`当前设备无法加入屏幕共享房间：${supportError}`, 'error');
        return;
      }
    }

    setJoinForm({
      roomId: room.id,
      password: '',
    });
    setActiveTab('join');
  };

  const formatTime = (timestamp: number) => {
    const now = Date.now();
    const diff = now - timestamp;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}天前`;
    if (hours > 0) return `${hours}小时前`;
    if (minutes > 0) return `${minutes}分钟前`;
    return '刚刚';
  };

  const tabs = [
    { id: 'create' as TabType, label: '创建房间', icon: Users },
    { id: 'join' as TabType, label: '加入房间', icon: UserPlus },
    { id: 'list' as TabType, label: '房间列表', icon: ListIcon },
  ];

  return (
    <PageLayout activePath='/enhanced/watch-room'>
      <div className='flex flex-col gap-4 py-4 px-5 lg:px-[3rem] 2xl:px-20'>
        {/* 房员等待提示 */}
        {currentRoom && !isOwner && (
          <div className='mb-4 bg-gradient-to-r from-blue-500 to-purple-600 rounded-xl p-6 shadow-lg'>
            <div className='flex items-center justify-between gap-4 text-white'>
              <div className='flex items-center gap-4 flex-1'>
                <div className='relative'>
                  <div className='w-12 h-12 border-4 border-white/30 border-t-white rounded-full animate-spin' />
                </div>
                <div className='flex-1'>
                  <h3 className='text-lg font-bold mb-1'>
                    {currentRoom.roomType === 'screen'
                      ? currentRoom.currentState?.type === 'screen'
                        ? '房主正在共享屏幕'
                        : '等待房主开始共享'
                      : currentRoom.currentState
                      ? '房主正在播放'
                      : '等待房主开始播放'}
                  </h3>
                  <p className='text-sm text-white/80'>
                    房间: {currentRoom.name} | 房主: {currentRoom.ownerName}
                  </p>
                  {currentRoom.currentState && (
                    <p className='text-xs text-white/90 mt-1'>
                      {describeRoomState(currentRoom.currentState)}
                    </p>
                  )}
                  {!currentRoom.currentState && (
                    <p className='text-xs text-white/70 mt-1'>
                      {currentRoom.roomType === 'screen'
                        ? '当房主开始共享时，您将自动进入共享页'
                        : '当房主开始播放时，您将自动跟随'}
                    </p>
                  )}
                  {/* 猫影适配：说明播放控制权归属 */}
                  <p className='text-xs text-white/70 mt-1'>
                    仅房主（或被授权的成员）可以控制播放
                  </p>
                </div>
              </div>
              {currentRoom.currentState &&
                (currentRoom.currentState.type === 'play' ||
                currentRoom.currentState.type === 'screen' ? (
                  <button
                    onClick={handleJoinNow}
                    className='px-6 py-2 bg-white text-blue-600 font-medium rounded-lg hover:bg-white/90 transition-colors whitespace-nowrap'
                  >
                    立即加入
                  </button>
                ) : (
                  // 猫影适配：直播 / 一起听不在本次迁移范围内，不再跳转
                  // /live、/web-live、/music，这里只给出提示
                  <span className='px-4 py-2 bg-white/20 text-white text-sm font-medium rounded-lg whitespace-nowrap'>
                    直播 / 一起听暂不支持
                  </span>
                ))}
            </div>
          </div>
        )}

        {/* 页面标题 */}
        <div className='py-1'>
          <h1 className='text-2xl font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2'>
            <Users className='w-6 h-6 text-blue-500' />
            观影室
            {currentRoom && (
              <span className='text-sm font-normal text-gray-500 dark:text-gray-400'>
                ({isOwner ? '房主' : '房员'})
              </span>
            )}
          </h1>
          <p className='text-sm text-gray-600 dark:text-gray-400 mt-1'>
            与好友一起看视频，支持进度同步或屏幕共享
          </p>
        </div>

        {/* 选项卡 */}
        <div className='flex border-b border-gray-200 dark:border-gray-700'>
          {tabs
            .filter((tab) => tab.id !== 'create' || canCreateRoom)
            .map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap px-2 py-3 text-xs font-medium transition-colors sm:flex-none sm:gap-2 sm:px-6 sm:text-sm
                  ${
                    activeTab === tab.id
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                  }
                `}
                >
                  <Icon className='h-4 w-4 shrink-0' />
                  {tab.label}
                  {activeTab === tab.id && (
                    <div className='absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400' />
                  )}
                </button>
              );
            })}
        </div>

        {/* 选项卡内容 */}
        <div className='flex-1'>
          {/* 创建房间 */}
          {activeTab === 'create' && canCreateRoom && (
            <div className='max-w-2xl mx-auto py-8'>
              <div className='bg-white dark:bg-gray-800 rounded-xl p-6 shadow-lg border border-gray-200 dark:border-gray-700'>
                <h2 className='text-xl font-bold text-gray-900 dark:text-gray-100 mb-6'>
                  创建新房间
                </h2>

                {/* 如果已在房间内，显示当前房间信息 */}
                {currentRoom ? (
                  <div className='space-y-4'>
                    {/* 房间信息卡片 */}
                    <div className='bg-gradient-to-r from-blue-500 to-purple-600 rounded-xl p-6 text-white'>
                      <div className='flex items-start justify-between mb-4'>
                        <div>
                          <h3 className='text-2xl font-bold mb-1'>
                            {currentRoom.name}
                          </h3>
                          <p className='text-blue-100 text-sm'>
                            {currentRoom.description || '暂无描述'}
                          </p>
                        </div>
                        {isOwner && (
                          <span className='bg-yellow-400 text-yellow-900 px-3 py-1 rounded-full text-xs font-bold'>
                            房主
                          </span>
                        )}
                      </div>

                      <div className='grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4'>
                        <div className='bg-white/10 backdrop-blur rounded-lg p-3'>
                          <p className='text-blue-100 text-xs mb-1'>房间号</p>
                          <p className='text-xl font-mono font-bold'>
                            {currentRoom.id}
                          </p>
                        </div>
                        <div className='bg-white/10 backdrop-blur rounded-lg p-3'>
                          <p className='text-blue-100 text-xs mb-1'>成员数</p>
                          <p className='text-xl font-bold'>
                            {members.length} 人
                          </p>
                        </div>
                        <div className='bg-white/10 backdrop-blur rounded-lg p-3'>
                          <p className='text-blue-100 text-xs mb-1'>房间类型</p>
                          <p className='text-base font-bold'>
                            {formatRoomType(currentRoom.roomType)}
                          </p>
                        </div>
                      </div>

                      {/* 猫影适配：有成员被授予播放控制权时展示人数 */}
                      {inRoomControllerCount > 0 && (
                        <p className='mt-3 text-xs text-blue-100'>
                          {inRoomControllerCount} 人可控制播放
                        </p>
                      )}
                    </div>

                    {/* 成员列表 */}
                    <div className='bg-gray-50 dark:bg-gray-900/50 rounded-lg p-4'>
                      <h4 className='font-semibold text-gray-900 dark:text-gray-100 mb-3'>
                        房间成员
                      </h4>
                      <div className='space-y-2'>
                        {members.map((member) => (
                          <div
                            key={member.id}
                            className='flex items-center justify-between bg-white dark:bg-gray-800 rounded-lg p-3'
                          >
                            <div className='flex items-center gap-3'>
                              <div className='w-10 h-10 rounded-full bg-blue-500 flex items-center justify-center text-white font-bold'>
                                {getAvatarText(member.name)}
                              </div>
                              <span className='font-medium text-gray-900 dark:text-gray-100'>
                                {member.name}
                              </span>
                            </div>
                            {member.isOwner && (
                              <span className='text-xs bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 px-2 py-1 rounded'>
                                房主
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 提示信息 */}
                    <div className='bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 border border-blue-200 dark:border-blue-800'>
                      <p className='text-sm text-blue-800 dark:text-blue-200'>
                        {currentRoom.roomType === 'screen'
                          ? '💡 这是屏幕共享房间，创建后将进入共享页，由房主发起屏幕共享'
                          : '💡 前往播放页面开始观影，房间成员将自动同步您的操作'}
                      </p>
                    </div>
                    {/* 猫影适配：已移除「一起听」房间的「进入音乐页面」按钮 */}
                  </div>
                ) : (
                  /* 猫影适配：autoComplete='off' 阻止浏览器把房间名/房间号
                     当成账号去做自动填充 */
                  <form
                    onSubmit={handleCreateRoom}
                    autoComplete='off'
                    className='space-y-4'
                  >
                    {/* 显示当前用户 */}
                    <div className='bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 border border-blue-200 dark:border-blue-800'>
                      <p className='text-sm text-blue-800 dark:text-blue-200'>
                        <strong>当前用户：</strong>
                        {currentUsername}
                      </p>
                    </div>

                    <div>
                      <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                        房间名称 <span className='text-red-500'>*</span>
                      </label>
                      <input
                        type='text'
                        name='room-name'
                        autoComplete='off'
                        value={createForm.roomName}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            roomName: e.target.value,
                          })
                        }
                        placeholder='请输入房间名称'
                        className='w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500'
                        maxLength={50}
                        required
                      />
                    </div>

                    <div>
                      <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                        房间描述
                      </label>
                      <textarea
                        value={createForm.description}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            description: e.target.value,
                          })
                        }
                        placeholder='请输入房间描述（可选）'
                        className='w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none'
                        rows={3}
                        maxLength={200}
                      />
                    </div>

                    <div>
                      <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                        房间密码
                      </label>
                      {/* 猫影适配：房间密码不是登录凭据，用 new-password 明确告诉
                          浏览器不要套用「保存的账号密码」，否则会被自动填成账号密码 */}
                      <input
                        type='password'
                        name='room-passcode'
                        autoComplete='new-password'
                        value={createForm.password}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            password: e.target.value,
                          })
                        }
                        placeholder='留空表示无需密码'
                        className='w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500'
                        maxLength={20}
                      />
                    </div>

                    <div className='flex items-center gap-3'>
                      <input
                        type='checkbox'
                        id='isPublic'
                        checked={createForm.isPublic}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            isPublic: e.target.checked,
                          })
                        }
                        className='w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500'
                      />
                      <label
                        htmlFor='isPublic'
                        className='text-sm text-gray-700 dark:text-gray-300'
                      >
                        在房间列表中公开显示
                      </label>
                    </div>

                    <div>
                      <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                        房间类型
                      </label>
                      {/* 猫影适配：只提供「进度同步」与「屏幕共享」，
                          已移除「一起听」（music）选项及其 MUSIC_ENABLED 判断 */}
                      <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                        <button
                          type='button'
                          onClick={() =>
                            setCreateForm({ ...createForm, roomType: 'sync' })
                          }
                          className={`rounded-lg border p-4 text-left transition-colors ${
                            createForm.roomType === 'sync'
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                              : 'border-gray-300 dark:border-gray-600'
                          }`}
                        >
                          <div className='font-medium text-gray-900 dark:text-gray-100'>
                            进度同步
                          </div>
                          <div className='mt-1 text-sm text-gray-600 dark:text-gray-400'>
                            统一播放进度（适合双方网络稳定的情况）
                          </div>
                        </button>
                        <button
                          type='button'
                          onClick={() =>
                            setCreateForm({ ...createForm, roomType: 'screen' })
                          }
                          className={`rounded-lg border p-4 text-left transition-colors ${
                            createForm.roomType === 'screen'
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                              : 'border-gray-300 dark:border-gray-600'
                          }`}
                        >
                          <div className='font-medium text-gray-900 dark:text-gray-100'>
                            屏幕共享
                          </div>
                          <div className='mt-1 text-sm text-gray-600 dark:text-gray-400'>
                            房员直接观看房主共享的浏览器画面（适合完全实时同步的情况）
                          </div>
                        </button>
                      </div>
                    </div>

                    <button
                      type='submit'
                      disabled={createLoading || !createForm.roomName.trim()}
                      className='w-full bg-blue-500 hover:bg-blue-600 disabled:bg-gray-400 text-white font-medium py-3 rounded-lg transition-colors'
                    >
                      {createLoading ? '创建中...' : '创建房间'}
                    </button>
                  </form>
                )}
              </div>

              {/* 使用说明 - 仅在未在房间内时显示 */}
              {!currentRoom && (
                <div className='mt-6 bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 border border-blue-200 dark:border-blue-800'>
                  <p className='text-sm text-blue-800 dark:text-blue-200'>
                    <strong>提示：</strong>
                    创建房间后，您将成为房主。进度同步房会跟随播放状态，屏幕共享房会进入独立共享页。
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 加入房间 */}
          {activeTab === 'join' && (
            <div className='max-w-2xl mx-auto py-8'>
              <div className='bg-white dark:bg-gray-800 rounded-xl p-6 shadow-lg border border-gray-200 dark:border-gray-700'>
                <h2 className='text-xl font-bold text-gray-900 dark:text-gray-100 mb-6'>
                  加入房间
                </h2>

                {/* 如果已在房间内，显示当前房间信息 */}
                {currentRoom ? (
                  <div className='space-y-4'>
                    {/* 房间信息卡片 */}
                    <div className='bg-gradient-to-r from-green-500 to-teal-600 rounded-xl p-6 text-white'>
                      <div className='flex items-start justify-between mb-4'>
                        <div>
                          <h3 className='text-2xl font-bold mb-1'>
                            {currentRoom.name}
                          </h3>
                          <p className='text-green-100 text-sm'>
                            {currentRoom.description || '暂无描述'}
                          </p>
                        </div>
                        {isOwner && (
                          <span className='bg-yellow-400 text-yellow-900 px-3 py-1 rounded-full text-xs font-bold'>
                            房主
                          </span>
                        )}
                      </div>

                      <div className='grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4'>
                        <div className='bg-white/10 backdrop-blur rounded-lg p-3'>
                          <p className='text-green-100 text-xs mb-1'>房间号</p>
                          <p className='text-xl font-mono font-bold'>
                            {currentRoom.id}
                          </p>
                        </div>
                        <div className='bg-white/10 backdrop-blur rounded-lg p-3'>
                          <p className='text-green-100 text-xs mb-1'>成员数</p>
                          <p className='text-xl font-bold'>
                            {members.length} 人
                          </p>
                        </div>
                        <div className='bg-white/10 backdrop-blur rounded-lg p-3'>
                          <p className='text-green-100 text-xs mb-1'>
                            房间类型
                          </p>
                          <p className='text-base font-bold'>
                            {formatRoomType(currentRoom.roomType)}
                          </p>
                        </div>
                      </div>

                      {/* 猫影适配：有成员被授予播放控制权时展示人数 */}
                      {inRoomControllerCount > 0 && (
                        <p className='mt-3 text-xs text-green-100'>
                          {inRoomControllerCount} 人可控制播放
                        </p>
                      )}
                    </div>

                    {/* 成员列表 */}
                    <div className='bg-gray-50 dark:bg-gray-900/50 rounded-lg p-4'>
                      <h4 className='font-semibold text-gray-900 dark:text-gray-100 mb-3'>
                        房间成员
                      </h4>
                      <div className='space-y-2'>
                        {members.map((member) => (
                          <div
                            key={member.id}
                            className='flex items-center justify-between bg-white dark:bg-gray-800 rounded-lg p-3'
                          >
                            <div className='flex items-center gap-3'>
                              <div className='w-10 h-10 rounded-full bg-blue-500 flex items-center justify-center text-white font-bold'>
                                {getAvatarText(member.name)}
                              </div>
                              <span className='font-medium text-gray-900 dark:text-gray-100'>
                                {member.name}
                              </span>
                            </div>
                            {member.isOwner && (
                              <span className='text-xs bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 px-2 py-1 rounded'>
                                房主
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 提示信息 */}
                    <div className='bg-green-50 dark:bg-green-900/20 rounded-lg p-4 border border-green-200 dark:border-green-800'>
                      <p className='text-sm text-green-800 dark:text-green-200'>
                        {currentRoom.roomType === 'screen'
                          ? '💡 这是屏幕共享房间，进入后即可观看房主共享画面'
                          : isOwner
                          ? '💡 前往播放页面开始观影，房间成员将自动同步您的操作'
                          : '💡 等待房主开始播放，您的播放进度将自动跟随房主'}
                      </p>
                    </div>
                  </div>
                ) : (
                  /* 猫影适配：autoComplete='off' + 非凭据字段名，
                     阻止浏览器把房间号当账号、房间密码当登录密码自动填充 */
                  <form
                    onSubmit={handleJoinRoom}
                    autoComplete='off'
                    className='space-y-4'
                  >
                    {/* 显示当前用户 */}
                    <div className='bg-green-50 dark:bg-green-900/20 rounded-lg p-3 border border-green-200 dark:border-green-800'>
                      <p className='text-sm text-green-800 dark:text-green-200'>
                        <strong>当前用户：</strong>
                        {currentUsername}
                      </p>
                    </div>

                    <div>
                      <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                        房间号 <span className='text-red-500'>*</span>
                      </label>
                      <input
                        type='text'
                        name='room-code'
                        autoComplete='off'
                        inputMode='text'
                        value={joinForm.roomId}
                        onChange={(e) =>
                          setJoinForm({
                            ...joinForm,
                            roomId: e.target.value.toUpperCase(),
                          })
                        }
                        placeholder='请输入6位房间号'
                        className='w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-mono text-lg tracking-wider focus:outline-none focus:ring-2 focus:ring-green-500'
                        maxLength={6}
                        required
                      />
                    </div>

                    <div>
                      <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                        房间密码
                      </label>
                      {/* 猫影适配：同上，房间密码用 new-password 避免被当成登录密码自动填充 */}
                      <input
                        type='password'
                        name='room-passcode'
                        autoComplete='new-password'
                        value={joinForm.password}
                        onChange={(e) =>
                          setJoinForm({ ...joinForm, password: e.target.value })
                        }
                        placeholder='如果房间有密码，请输入'
                        className='w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-green-500'
                        maxLength={20}
                      />
                    </div>

                    <button
                      type='submit'
                      disabled={joinLoading || !joinForm.roomId.trim()}
                      className='w-full bg-green-500 hover:bg-green-600 disabled:bg-gray-400 text-white font-medium py-3 rounded-lg transition-colors'
                    >
                      {joinLoading ? '加入中...' : '加入房间'}
                    </button>
                  </form>
                )}
              </div>

              {/* 使用说明 - 仅在未在房间内时显示 */}
              {!currentRoom && (
                <div className='mt-6 bg-green-50 dark:bg-green-900/20 rounded-lg p-4 border border-green-200 dark:border-green-800'>
                  <p className='text-sm text-green-800 dark:text-green-200'>
                    <strong>提示：</strong>
                    加入进度同步房后将跟随播放，加入屏幕共享房后会进入共享页面。
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 房间列表 */}
          {activeTab === 'list' && (
            <div className='py-4'>
              {/* 顶部操作栏 */}
              <div className='flex items-center justify-between mb-6'>
                <p className='text-sm text-gray-600 dark:text-gray-400'>
                  找到{' '}
                  <span className='font-medium text-gray-900 dark:text-gray-100'>
                    {rooms.length}
                  </span>{' '}
                  个公开房间
                </p>
                <button
                  onClick={() => loadRooms(true)}
                  disabled={loading}
                  className='flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg text-gray-700 dark:text-gray-300 transition-colors disabled:opacity-50'
                >
                  <RefreshCw
                    className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
                  />
                  刷新
                </button>
              </div>

              {/* 加载中 */}
              {loading && rooms.length === 0 && (
                <div className='flex items-center justify-center py-20'>
                  <div className='text-center'>
                    <RefreshCw className='mx-auto mb-4 h-12 w-12 animate-spin text-gray-400' />
                    <p className='text-gray-500 dark:text-gray-400'>
                      加载中...
                    </p>
                  </div>
                </div>
              )}

              {/* 空状态 */}
              {!loading && rooms.length === 0 && (
                <div className='flex items-center justify-center py-20'>
                  <div className='text-center'>
                    <Users className='mx-auto mb-4 h-16 w-16 text-gray-400' />
                    <p className='mb-2 text-xl text-gray-600 dark:text-gray-400'>
                      暂无公开房间
                    </p>
                    <p className='text-sm text-gray-500 dark:text-gray-500'>
                      创建一个新房间或通过房间号加入私密房间
                    </p>
                  </div>
                </div>
              )}

              {/* 房间卡片列表 */}
              {rooms.length > 0 && (
                <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'>
                  {rooms.map((room) => (
                    <div
                      key={room.id}
                      className='bg-white dark:bg-gray-800 rounded-xl p-5 border border-gray-200 dark:border-gray-700 hover:shadow-lg transition-shadow'
                    >
                      <div className='flex items-start justify-between mb-3'>
                        <div className='flex-1 min-w-0'>
                          <h3 className='text-lg font-bold text-gray-900 dark:text-gray-100 truncate'>
                            {room.name}
                          </h3>
                          {room.description && (
                            <p className='text-sm text-gray-600 dark:text-gray-400 line-clamp-2 mt-1'>
                              {room.description}
                            </p>
                          )}
                        </div>
                        {room.password && (
                          <Lock className='w-5 h-5 text-yellow-500 flex-shrink-0 ml-2' />
                        )}
                      </div>

                      <div className='space-y-2 text-sm mb-4'>
                        <div className='flex items-center justify-between'>
                          <span className='text-gray-500 dark:text-gray-400'>
                            房间号
                          </span>
                          <span className='font-mono text-lg font-bold text-gray-900 dark:text-gray-100'>
                            {room.id}
                          </span>
                        </div>
                        <div className='flex items-center gap-2 text-gray-600 dark:text-gray-400'>
                          <Users className='w-4 h-4' />
                          <span>{room.memberCount} 人在线</span>
                        </div>
                        <div className='flex items-center justify-between text-gray-600 dark:text-gray-400'>
                          <span>房主</span>
                          <span className='font-medium'>{room.ownerName}</span>
                        </div>
                        <div className='flex items-center justify-between text-gray-600 dark:text-gray-400'>
                          <span>类型</span>
                          <span>{formatRoomType(room.roomType)}</span>
                        </div>
                        {/* 猫影适配：有成员被授予播放控制权时展示人数 */}
                        {!!room.controllers?.length && (
                          <div className='flex items-center justify-between text-gray-600 dark:text-gray-400'>
                            <span>播放控制</span>
                            <span>{room.controllers.length} 人可控制播放</span>
                          </div>
                        )}
                        <div className='flex items-center justify-between text-gray-600 dark:text-gray-400'>
                          <span>创建时间</span>
                          <span>{formatTime(room.createdAt)}</span>
                        </div>
                        {room.currentState && (
                          <div className='mt-2 rounded-lg bg-blue-50 dark:bg-blue-900/30 px-3 py-2 border border-blue-200 dark:border-blue-800'>
                            <p className='text-xs text-blue-700 dark:text-blue-300 truncate'>
                              {summarizeRoomState(room.currentState)}
                            </p>
                          </div>
                        )}
                      </div>

                      <button
                        onClick={() => handleJoinFromList(room)}
                        className='w-full bg-purple-500 hover:bg-purple-600 text-white font-medium py-2.5 rounded-lg transition-colors'
                      >
                        加入房间
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {notice && <InlineNotice notice={notice} onDismiss={dismissNotice} />}
    </PageLayout>
  );
}
