'use client';

import {
  CheckCircle,
  Info,
  Monitor,
  MonitorPlay,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  type ScreenShareQualityPreset,
  screenShareQualityOptions,
  useScreenShare,
} from '@/hooks/useScreenShare';

import { useWatchRoomContext } from '@/components/WatchRoomProvider';

const NEW_TAB_KEY_PREFIX = 'watch_room_screen_home_opened_';
const WATCH_ROOM_NO_CONNECT_KEY = 'watch_room_no_connect';
const WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY = 'watch_room_no_connect_timestamp';
const SCREEN_SHARE_QUALITY_KEY = 'watch_room_screen_quality';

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

export default function WatchRoomScreenPage() {
  const router = useRouter();
  const watchRoom = useWatchRoomContext();
  const { currentRoom, members, leaveRoom } = watchRoom;
  // 猫影适配：用页内提示条替代不存在 @/components/Toast
  const { notice, showNotice, dismissNotice } = useInlineNotice();
  const [qualityPreset, setQualityPreset] =
    useState<ScreenShareQualityPreset>('smooth');
  const {
    currentRoom: screenRoom,
    isOwner,
    isSharing,
    isStarting,
    error,
    captureSettings,
    localVideoRef,
    remoteVideoRef,
    startSharing,
    stopSharing,
  } = useScreenShare(qualityPreset);

  const openDetachedPage = useCallback(() => {
    window.open('/enhanced', '_blank', 'noopener,noreferrer');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const saved = window.localStorage.getItem(SCREEN_SHARE_QUALITY_KEY);
    if (saved === 'smooth' || saved === 'hd' || saved === 'ultra') {
      setQualityPreset(saved);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SCREEN_SHARE_QUALITY_KEY, qualityPreset);
  }, [qualityPreset]);

  useEffect(() => {
    if (!currentRoom) {
      router.replace('/enhanced/watch-room');
      return;
    }

    if (currentRoom.roomType !== 'screen') {
      router.replace('/enhanced/watch-room');
    }
  }, [currentRoom, router]);

  useEffect(() => {
    if (!screenRoom?.id || screenRoom?.roomType !== 'screen') return;

    const supportError = isOwner
      ? getScreenShareHostSupportError()
      : getScreenShareViewerSupportError();
    if (supportError) {
      showNotice(`当前设备无法使用屏幕共享房间：${supportError}`, 'error');
      leaveRoom();
      router.replace('/enhanced/watch-room');
    }
  }, [
    isOwner,
    leaveRoom,
    router,
    screenRoom?.id,
    screenRoom?.roomType,
    showNotice,
  ]);

  useEffect(() => {
    if (!screenRoom?.id || !isOwner) return;

    localStorage.setItem(WATCH_ROOM_NO_CONNECT_KEY, '1');
    localStorage.setItem(
      WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY,
      String(Date.now())
    );
    const heartbeat = window.setInterval(() => {
      localStorage.setItem(
        WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY,
        String(Date.now())
      );
    }, 30_000);
    const key = `${NEW_TAB_KEY_PREFIX}${screenRoom.id}`;
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      openDetachedPage();
    }

    return () => {
      localStorage.removeItem(WATCH_ROOM_NO_CONNECT_KEY);
      localStorage.removeItem(WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY);
      window.clearInterval(heartbeat);
    };
  }, [isOwner, openDetachedPage, screenRoom?.id]);

  if (!screenRoom || screenRoom.roomType !== 'screen') {
    return null;
  }

  const handleLeave = () => {
    if (isOwner && isSharing) {
      stopSharing(true);
    }
    leaveRoom();
    router.push('/enhanced/watch-room');
  };

  const captureSettingsText = captureSettings
    ? [
        captureSettings.width && captureSettings.height
          ? `${captureSettings.width}x${captureSettings.height}`
          : '分辨率未知',
        captureSettings.frameRate
          ? `${Math.round(captureSettings.frameRate)} fps`
          : '帧率未知',
      ].join(' / ')
    : '未开始';

  return (
    <div className='min-h-screen bg-white text-gray-900 dark:bg-black dark:text-gray-200'>
      <div className='mx-auto flex min-h-screen max-w-7xl flex-col gap-4 px-4 py-4 lg:px-8'>
        <div className='flex items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white/90 px-5 py-4 shadow-sm dark:border-gray-800 dark:bg-gray-900/80'>
          <div>
            <h1 className='flex items-center gap-2 text-2xl font-semibold'>
              <Monitor className='h-6 w-6 text-blue-500' />
              屏幕共享观影室
            </h1>
            <p className='mt-1 text-sm text-gray-600 dark:text-gray-400'>
              房间：{screenRoom.name} · 房主：{screenRoom.ownerName}
            </p>
          </div>
          <div className='flex items-center gap-2'>
            {isOwner && (
              <Link
                href='/enhanced'
                target='_blank'
                rel='noreferrer'
                onClick={(event) => {
                  event.preventDefault();
                  openDetachedPage();
                }}
                className='rounded-lg bg-blue-500 px-4 py-2 text-white'
              >
                新开主页
              </Link>
            )}
            <button
              onClick={handleLeave}
              className='rounded-lg bg-gray-200 px-4 py-2 text-gray-900 dark:bg-gray-700 dark:text-gray-100'
            >
              离开房间
            </button>
          </div>
        </div>

        <div className='grid flex-1 grid-cols-1 gap-4 xl:grid-cols-[1fr_320px]'>
          <div className='relative flex min-h-[420px] items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-black dark:border-gray-800'>
            {isOwner ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className='h-full w-full bg-black object-contain'
              />
            ) : (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                controls
                className='h-full w-full bg-black object-contain'
              />
            )}

            {!isSharing && (
              <div className='absolute px-6 text-center text-white'>
                <MonitorPlay className='mx-auto mb-3 h-12 w-12 text-white/70' />
                <p className='text-lg font-medium'>
                  {isOwner
                    ? '点击开始共享，向房员推送浏览器画面'
                    : '等待房主开始共享屏幕'}
                </p>
                {isOwner && (
                  <p className='mt-2 text-sm text-white/70'>
                    本页不要关闭；已尝试为你新开一个主页标签页方便继续浏览。
                  </p>
                )}
              </div>
            )}
          </div>

          <div className='space-y-4'>
            <div className='rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900'>
              <h2 className='mb-3 font-semibold'>共享状态</h2>
              <div className='space-y-2 text-sm text-gray-600 dark:text-gray-400'>
                <p>类型：屏幕共享</p>
                <p>状态：{isSharing ? '共享中' : '未开始'}</p>
                <p>成员：{members.length} 人</p>
              </div>

              {isOwner && (
                <div className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
                  实际采集：{captureSettingsText}
                </div>
              )}

              {error && (
                <div className='mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300'>
                  {error}
                </div>
              )}

              {isOwner && (
                <div className='mt-4'>
                  <label className='mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300'>
                    共享画质
                  </label>
                  <select
                    value={qualityPreset}
                    onChange={(event) =>
                      setQualityPreset(
                        event.target.value as ScreenShareQualityPreset
                      )
                    }
                    disabled={isStarting || isSharing}
                    className='w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 disabled:cursor-not-allowed disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:disabled:bg-gray-900'
                  >
                    {screenShareQualityOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <p className='mt-2 text-xs text-gray-500 dark:text-gray-400'>
                    画质越高越清晰，但更依赖网络和设备性能。共享开始后不可切换。
                  </p>
                </div>
              )}

              <div className='mt-4 flex gap-3'>
                {isOwner ? (
                  <>
                    <button
                      onClick={() => startSharing()}
                      disabled={isStarting || isSharing}
                      className='flex-1 rounded-lg bg-blue-500 px-4 py-2 text-white disabled:bg-gray-400'
                    >
                      {isStarting
                        ? '启动中...'
                        : isSharing
                        ? '共享中'
                        : '开始共享'}
                    </button>
                    <button
                      onClick={() => stopSharing(true)}
                      disabled={!isSharing}
                      className='rounded-lg bg-red-500 px-4 py-2 text-white disabled:bg-gray-400'
                    >
                      停止
                    </button>
                  </>
                ) : (
                  <div className='rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-700 dark:bg-blue-900/20 dark:text-blue-300'>
                    房员无需操作，房主开始共享后会自动显示画面。
                  </div>
                )}
              </div>
            </div>

            <div className='rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900'>
              <h2 className='mb-3 flex items-center gap-2 font-semibold'>
                <Users className='h-4 w-4' />
                房间成员
              </h2>
              <div className='space-y-2'>
                {members.map((member) => (
                  <div
                    key={member.id}
                    className='flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-800/70'
                  >
                    <span className='text-sm'>{member.name}</span>
                    {member.isOwner && (
                      <span className='rounded bg-yellow-100 px-2 py-1 text-xs text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300'>
                        房主
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className='rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200'>
              建议使用桌面版 Chrome / Edge，并优先共享标签页。
            </div>
          </div>
        </div>
      </div>
      {notice && <InlineNotice notice={notice} onDismiss={dismissNotice} />}
    </div>
  );
}
