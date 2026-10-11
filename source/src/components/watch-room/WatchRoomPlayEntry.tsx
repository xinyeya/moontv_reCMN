// 播放页内嵌的观影室入口（创建房间 / 房间信息与邀请链接）
'use client';

import { Check, Copy, Users } from 'lucide-react';
import { type RefObject, useLayoutEffect, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { lockWatchRoomPlayer } from '@/lib/watch-room-player-controls';

import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

interface WatchRoomPlayEntryProps {
  artRef: RefObject<HTMLDivElement | null>;
}

/**
 * 位于播放器上方的观影室入口，紧凑展示房间状态。
 * 同时维护 artRef.current.dataset.watchGuest 房员标记，供播放页守卫读取。
 * 猫影适配：标记改为按 canControl 判定 —— 房主与被授权成员都不打标记。
 */
export default function WatchRoomPlayEntry({
  artRef,
}: WatchRoomPlayEntryProps) {
  const watchRoom = useWatchRoomContextSafe();
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState('');
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteUrl, setInviteUrl] = useState('');

  const currentRoom = watchRoom?.currentRoom ?? null;
  const isInRoom = !!currentRoom;
  const isOwner = !!watchRoom?.isOwner;
  // 猫影适配：房主或被授予播放控制权的成员都能控制播放，
  // 因此「跟随者」标记改为由 canControl 判断，而不是 isOwner。
  const canControl = !!watchRoom?.canControl;
  const isEnabled = !!watchRoom?.isEnabled;
  const memberCount =
    watchRoom?.members?.length || currentRoom?.memberCount || 1;
  const userName = getAuthInfoFromBrowserCookie()?.username || '观众';

  // 同步房员标记：两个播放页的守卫会读取 artRef.current.dataset.watchGuest，
  // 据此禁用自动跳过片头片尾与自动连播。
  // 猫影适配：被授予控制权的成员也能控制播放，所以标记改由 canControl 驱动，
  // 只有「在房间里且无法控制播放」的跟随者才打上标记。
  // 播放器容器可能在加载态结束后才挂载，因此轮询同步，避免漏设标记。
  useLayoutEffect(() => {
    let attached: HTMLDivElement | null = null;
    let unlock: (() => void) | undefined;
    const syncGuestMarker = () => {
      const container = artRef.current;
      if (container === attached) return;
      unlock?.();
      unlock = undefined;
      attached = container;
      if (!container) return;
      if (isInRoom && !canControl) {
        unlock = lockWatchRoomPlayer(container);
      }
    };

    syncGuestMarker();
    const markerTimer = window.setInterval(syncGuestMarker, 400);

    return () => {
      window.clearInterval(markerTimer);
      unlock?.();
    };
  }, [artRef, isInRoom, canControl]);

  // 创建观影室，房间名默认取当前网页标题（最多 50 字）
  const handleCreateRoom = async () => {
    if (!watchRoom) return;

    setCreating(true);
    setStatus('');
    try {
      await watchRoom.ensureConnected();
      const roomName = (document.title.trim() || '一起看').slice(0, 50);
      const room = await watchRoom.createRoom({
        name: roomName,
        description: '',
        isPublic: false,
        roomType: 'sync',
        userName,
      });
      setStatus(room?.id ? `房间号：${room.id}` : '已创建观影室');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '创建观影室失败');
    } finally {
      setCreating(false);
    }
  };

  // 复制邀请链接：指向观影室大厅，大厅会按 room 参数自动加入房间，
  // 再通过 buildPlayerUrl 把成员送到房主所在的播放页与集数
  const handleCopyInvite = async () => {
    if (!currentRoom) return;

    const url = `${window.location.origin}/enhanced/watch-room?room=${encodeURIComponent(
      currentRoom.id
    )}`;
    try {
      await navigator.clipboard.writeText(url);
      setInviteUrl('');
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      // 剪贴板不可用时把链接显示出来，方便手动复制
      setInviteUrl(url);
    }
  };

  // 不在 Provider 内、观影室未启用或连接已断开时不显示
  if (!watchRoom || !isEnabled) return null;

  if (!isInRoom) {
    if (!watchRoom.config?.canCreateRoom) return <a href='/enhanced/watch-room' className='mb-3 block text-sm text-green-600'>加入观影室</a>;
    return (
      <div className='mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-green-200 bg-green-50/70 px-3 py-2 text-xs dark:border-green-900 dark:bg-green-950/30'>
        <Users className='h-4 w-4 shrink-0 text-green-600 dark:text-green-400' />
        <span className='font-medium text-gray-700 dark:text-gray-200'>
          一起看
        </span>
        <button
          type='button'
          onClick={handleCreateRoom}
          disabled={creating}
          className='rounded-md bg-green-600 px-3 py-1 font-medium text-white transition-colors hover:bg-green-700 disabled:opacity-60'
        >
          {creating ? '创建中...' : '创建观影室'}
        </button>
        {status && (
          <span role='status' className='text-green-700 dark:text-green-400'>
            {status}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className='mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-emerald-950/30'>
      <Users className='h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400' />
      <span className='font-medium text-gray-800 dark:text-gray-100'>
        {currentRoom.name}
      </span>
      <span className='rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'>
        {currentRoom.id}
      </span>
      {status && (
        <span role='status' className='text-emerald-600 dark:text-emerald-400'>
          {status}
        </span>
      )}
      {/* 猫影适配：明确当前用户的播放控制权限（房主 / 被授权成员 / 跟随者） */}
      <span
        className={`rounded px-2 py-0.5 font-medium ${
          canControl
            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
            : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
        }`}
      >
        {isOwner
          ? '你是房主 · 由你控制播放'
          : canControl
          ? '你已被授予控制权'
          : '跟随房主播放 · 仅房主可控制'}
      </span>
      <span className='text-gray-500 dark:text-gray-400'>
        在线 {memberCount} 人
      </span>
      <button
        type='button'
        onClick={handleCopyInvite}
        className='inline-flex items-center gap-1 rounded-md border border-emerald-500 px-2.5 py-1 font-medium text-emerald-700 transition-colors hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/40'
      >
        {inviteCopied ? (
          <Check className='h-3.5 w-3.5' />
        ) : (
          <Copy className='h-3.5 w-3.5' />
        )}
        复制邀请链接
      </button>
      {inviteCopied && (
        <span role='status' className='text-emerald-600 dark:text-emerald-400'>
          已复制
        </span>
      )}
      <button
        type='button'
        onClick={() => {
          setStatus('');
          watchRoom.leaveRoom();
        }}
        className='ml-auto rounded-md border border-red-300 px-2.5 py-1 font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/40'
      >
        {isOwner ? '结束房间' : '退出房间'}
      </button>
      {inviteUrl && (
        <span className='w-full break-all font-mono text-[11px] text-gray-500 select-all dark:text-gray-400'>
          {inviteUrl}
        </span>
      )}
    </div>
  );
}
