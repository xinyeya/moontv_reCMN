// React Hook for Play Page Synchronization
'use client';

// 猫影适配：Artplayer 实例没有类型声明，播放器相关变量保留 any
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

import { buildPlayerUrl, isSamePlayback } from '@/lib/watch-room-navigation';
import { watchRoomSocketManager } from '@/lib/watch-room-socket';

import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import type { PlayState } from '@/types/watch-room';

// 模块级缓存：房员最近收到的房主倍速，用于换集/重进播放页后恢复
let lastRemotePlaybackRate: number | null = null;
// 标记正在应用观影室同步的倍速，播放页据此跳过个人偏好倍速的记忆
let remoteRateApplyUntil = 0;
// 当前是否在观影室内（离开房间后不再使用缓存的房主倍速）
let isInRoomNow = false;

// 播放页调用：判断当前倍速变化是否来自观影室同步
export function isRemoteRoomRateActive() {
  return isInRoomNow && Date.now() < remoteRateApplyUntil;
}

// 播放页调用：获取房主当前倍速（不在房间内或未收到过同步时为 null）
export function getRoomRemotePlaybackRate() {
  return isInRoomNow ? lastRemotePlaybackRate : null;
}

// 应用房主同步的倍速（仅在差异超过阈值时设置，避免触发多余的 ratechange）
function applyRemotePlaybackRate(player: any, rate?: number | null) {
  if (!rate || !Number.isFinite(rate) || rate <= 0) return;

  lastRemotePlaybackRate = rate;

  const currentRate = player.playbackRate || 1;
  if (Math.abs(currentRate - rate) > 0.01) {
    remoteRateApplyUntil = Date.now() + 1000;
    player.playbackRate = rate;
    try {
      player.notice.show = `倍速：${rate}x`;
    } catch {
      // notice 不可用时忽略
    }
  }
}

// 猫影适配：由房间状态外推「此刻」的房间播放位置，供晚进入 / 刷新 /
// 断线重连的成员一次性追齐。
// syncedAt 是服务端写入状态时盖的时间戳，客户端伪造的未来时间戳会被夹回当前时间；
// 缺失时退化为当前时间（即不做外推，只对齐状态里的进度）。
function estimateRoomPosition(state: PlayState, player?: any): number {
  const now = watchRoomSocketManager.serverNow();
  const syncedAt = Math.min(state.syncedAt ?? now, now);
  const estimated =
    (state.currentTime || 0) +
    (state.isPlaying
      ? ((now - syncedAt) / 1000) * (state.playbackRate ?? 1)
      : 0);

  // 进度不能为负；已知片长时也不能超过片长，避免把播放器顶到片尾
  let position = Math.max(0, estimated);
  const duration = player?.duration;
  if (
    typeof duration === 'number' &&
    Number.isFinite(duration) &&
    duration > 0
  ) {
    position = Math.min(position, duration);
  }
  return position;
}

interface UsePlaySyncOptions {
  artPlayerRef: { current: any };
  videoId: string;
  videoName: string;
  videoYear?: string;
  searchTitle?: string;
  currentEpisode?: number;
  currentSource: string;
  videoUrl: string;
  // 猫影适配：猫影有普通版 /play 与增强版 /enhanced/play 两个播放页，
  // 广播同步状态时带上本页地址，房员才能落到与房主相同的播放页。
  page: '/play' | '/enhanced/play';
}

export function usePlaySync({
  artPlayerRef,
  videoId,
  videoName,
  videoYear,
  searchTitle,
  currentEpisode,
  currentSource,
  videoUrl,
  page,
}: UsePlaySyncOptions) {
  const router = useRouter();
  const watchRoom = useWatchRoomContextSafe();
  const lastSyncTimeRef = useRef(0); // 上次同步时间
  const isHandlingRemoteCommandRef = useRef(false); // 标记是否正在处理远程命令
  const isOwnerRef = useRef(false); // 卸载时读取的房主身份（避免闭包过期）
  const ownerPlaySyncActiveRef = useRef(false); // 房主的播放同步是否已激活（卸载时据此通知房员）

  // 检查是否在房间内
  const isInRoom = page === '/enhanced/play' && !!(watchRoom && watchRoom.currentRoom);
  const isOwner = watchRoom?.isOwner || false;
  // 猫影适配：播放控制权 —— 房主本人，或被房主授予控制权的成员。
  // Provider 还没提供该字段时（旧版本）退回房主判断，保证旧 Provider 仍可用。
  const canControl = watchRoom?.canControl ?? isOwner;
  const currentRoom = watchRoom?.currentRoom;
  const socket = watchRoom?.socket;
  // 猫影适配：只依赖 Provider 里 useCallback 稳定下来的操作函数，
  // 避免 Provider 因聊天等状态重渲染时反复重建播放器监听与 5 秒广播定时器
  const updatePlayState = watchRoom?.updatePlayState;
  const changeVideo = watchRoom?.changeVideo;
  const play = watchRoom?.play;
  const pause = watchRoom?.pause;
  const seekPlayback = watchRoom?.seekPlayback;

  // 猫影适配：applyRoomStateToPlayer 要读取最新的房间 / 播放信息，但函数本身
  // 必须在 effect 依赖里保持稳定引用 —— 否则每次 play:update 更新 currentRoom
  // 都会重挂播放器监听、重建 400ms 轮询与 5s 广播定时器。因此把入参放进 ref，
  // 函数只读 ref 内容。
  const roomSnapshotRef = useRef({
    isInRoom,
    isOwner,
    currentRoom,
    videoId,
    currentSource,
    currentEpisode,
    page,
  });

  useEffect(() => {
    roomSnapshotRef.current = {
      isInRoom,
      isOwner,
      currentRoom,
      videoId,
      currentSource,
      currentEpisode,
      page,
    };
  }, [
    isInRoom,
    isOwner,
    currentRoom,
    videoId,
    currentSource,
    currentEpisode,
    page,
  ]);

  // 猫影适配：房间进度追赶窗口的截止时间。刚创建 / 刚换源的播放器可能丢弃
  // 过早的 seek，因此在窗口内由 400ms 轮询重复对齐（applyRoomStateToPlayer
  // 幂等，只有差值超过 1.5 秒才跳转）；一旦对齐（或超过窗口上限）就关闭窗口，
  // 之后的持续校正交给既有的 play:update / play:seek，不做长期覆盖。
  const roomApplyUntilRef = useRef(0);
  // 猫影适配：最近一次已对齐过的播放器实例，用于区分「真正重建了实例」与
  // 「同一实例因 play:update 更新 currentRoom 而重挂监听」
  const lastApplyPlayerRef = useRef<any>(null);

  // 猫影适配：把房间当前状态一次性应用到播放器（晚进入 / 刷新 / 断线重连 /
  // 换集换源后重新加载）。只处理成员（房主自己就是房间进度的来源，无需回灌）。
  const applyRoomStateToPlayer = useCallback(() => {
    const {
      isInRoom: inRoom,
      isOwner: owner,
      currentRoom: room,
      videoId: currentVideoId,
      currentSource: currentSourceName,
      currentEpisode: currentEp,
      page: currentPage,
    } = roomSnapshotRef.current;

    if (!inRoom || owner) return;

    const player = artPlayerRef.current;
    if (!player) return;

    const state = room?.currentState;
    if (!state || state.type !== 'play') return;

    // 猫影适配：内容不一致时不在这里校正，交给既有的跟随跳转逻辑
    // （play:change / 进入房间时的 router.push）处理
    if (
      !isSamePlayback(state, {
        videoId: currentVideoId,
        source: currentSourceName,
        episode: currentEp,
        page: currentPage,
      })
    ) {
      return;
    }

    const estimated = estimateRoomPosition(state, player);
    const needsSeek = Math.abs((player.currentTime || 0) - estimated) > 1.5;
    const needsPause = !state.isPlaying && player.playing;
    const needsPlay = !!state.isPlaying && !player.playing;
    const rate = state.playbackRate;
    const needsRate =
      !!rate &&
      Number.isFinite(rate) &&
      rate > 0 &&
      Math.abs((player.playbackRate || 1) - rate) > 0.01;

    if (!needsSeek && !needsPause && !needsPlay && !needsRate) {
      // 猫影适配：已经对齐（seek 生效 / 本身就是同步的）时关闭追赶窗口。
      // 这样窗口只覆盖「还没追上」的这段时间，之后的成员本地操作不会被
      // 房间进度反复覆盖，持续校正交给既有的 play:update。
      roomApplyUntilRef.current = 0;
      return;
    }

    // 猫影适配：复用「正在处理远程命令」标记，seek / pause / play 触发的
    // seeked / play / pause 事件会被 handleSeeked 等提前 return，
    // 不会当成成员本地操作再广播回房间（避免回环）。
    isHandlingRemoteCommandRef.current = true;

    if (needsSeek) {
      player.currentTime = estimated;
    }
    if (needsRate) {
      applyRemotePlaybackRate(player, rate);
    }
    if (needsPause) {
      player.pause();
    } else if (needsPlay) {
      player.play()?.catch(() => {
        // 浏览器自动播放策略拦截时忽略，等待用户交互
      });
    }

    // 延迟重置标记，确保 seeked / play / pause 事件已处理完毕
    setTimeout(() => {
      isHandlingRemoteCommandRef.current = false;
    }, 500);
  }, [artPlayerRef]);

  // 猫影适配：开启一次追赶窗口并立即对齐（幂等，可重复调用）
  const requestRoomStateApply = useCallback(() => {
    roomApplyUntilRef.current = Date.now() + 3000;
    applyRoomStateToPlayer();
  }, [applyRoomStateToPlayer]);

  // 同步模块级的房间状态标记（供播放页的导出函数判断）
  useEffect(() => {
    isInRoomNow = isInRoom;
    isOwnerRef.current = isOwner;
    if (!isInRoom) {
      lastRemotePlaybackRate = null;
    }
  }, [isInRoom, isOwner]);

  // 房主离开播放页（SPA 导航，连接仍保持）：通知房员暂停并提示；
  // 房主回到播放页后周期广播会自动恢复同步
  useEffect(() => {
    return () => {
      // 未成为房主或同步未激活过时不通知（覆盖开发环境 StrictMode 挂载期间的假卸载）
      if (!isOwnerRef.current || !ownerPlaySyncActiveRef.current) return;
      const sock = watchRoomSocketManager.getSocket();
      if (!sock || !watchRoomSocketManager.isConnected()) return;
      sock.emit('play:owner-leave');
    };
  }, []);

  // 广播播放状态给房间内所有人（任何成员都可以触发同步）
  const broadcastPlayState = useCallback(() => {
    if (!socket || !updatePlayState || !isInRoom) return;

    const player = artPlayerRef.current;
    if (!player) return;

    const state: PlayState = {
      type: 'play',
      url: videoUrl,
      currentTime: player.currentTime || 0,
      isPlaying: player.playing || false,
      playbackRate: player.playbackRate || 1,
      videoId,
      videoName,
      videoYear,
      searchTitle,
      episode: currentEpisode,
      source: currentSource,
      page,
    };

    // 使用防抖，避免频繁发送
    const now = Date.now();
    if (now - lastSyncTimeRef.current < 1000) return;
    lastSyncTimeRef.current = now;

    updatePlayState(state);
  }, [
    socket,
    updatePlayState,
    videoUrl,
    videoId,
    videoName,
    videoYear,
    searchTitle,
    currentEpisode,
    currentSource,
    page,
    artPlayerRef,
    isInRoom,
  ]);

  // 接收并同步其他成员的播放状态
  useEffect(() => {
    if (!socket || !currentRoom || !isInRoom) {
      return;
    }

    const handlePlayUpdate = (state: PlayState) => {
      const player = artPlayerRef.current;

      if (!player) {
        return;
      }

      // 标记正在处理远程命令
      isHandlingRemoteCommandRef.current = true;

      // 同步房主的播放倍速
      applyRemotePlaybackRate(player, state.playbackRate);

      // 同步播放/暂停状态（房主暂停时，房员也会被暂停；标记位会阻止回环广播）
      if (state.isPlaying && !player.playing) {
        player.play()?.catch(() => {
          // 浏览器自动播放策略拦截时忽略，等待用户交互
        });
      } else if (!state.isPlaying && player.playing) {
        player.pause();
      }

      // 同步播放进度
      const timeDiff = Math.abs(player.currentTime - state.currentTime);
      if (timeDiff > 2) {
        player.currentTime = state.currentTime;
        // 延迟重置标记，确保 seeked 事件已处理完毕
        setTimeout(() => {
          isHandlingRemoteCommandRef.current = false;
        }, 500);
      } else {
        // 没有操作，立即重置标记
        isHandlingRemoteCommandRef.current = false;
      }
    };

    const handlePlayCommand = () => {
      const player = artPlayerRef.current;

      if (!player) {
        return;
      }

      // 标记正在处理远程命令
      isHandlingRemoteCommandRef.current = true;

      // 只有在暂停状态时才执行播放
      if (!player.playing) {
        player
          .play()
          .then(() => {
            // 等待播放器事件触发后再重置标记
            setTimeout(() => {
              isHandlingRemoteCommandRef.current = false;
            }, 500);
          })
          .catch(() => {
            isHandlingRemoteCommandRef.current = false;
          });
      } else {
        isHandlingRemoteCommandRef.current = false;
      }
    };

    const handlePauseCommand = () => {
      const player = artPlayerRef.current;

      if (!player) {
        return;
      }

      // 标记正在处理远程命令
      isHandlingRemoteCommandRef.current = true;

      // 只有在播放状态时才执行暂停
      if (player.playing) {
        player.pause();
        // pause 是同步的，但还是延迟重置以确保事件处理完毕
        setTimeout(() => {
          isHandlingRemoteCommandRef.current = false;
        }, 500);
      } else {
        isHandlingRemoteCommandRef.current = false;
      }
    };

    const handleSeekCommand = (currentTime: number) => {
      const player = artPlayerRef.current;

      if (!player) {
        return;
      }

      // 标记正在处理远程命令
      isHandlingRemoteCommandRef.current = true;

      player.currentTime = currentTime;

      // 延迟重置标记，确保 seeked 事件已处理完毕
      setTimeout(() => {
        isHandlingRemoteCommandRef.current = false;
      }, 500);
    };

    const handleChangeCommand = (state: PlayState) => {
      // 服务端不回发给发起者；房主也必须跟随获授权成员的换集命令。

      // 记住房主当前倍速，重进播放页后恢复
      if (
        state.playbackRate &&
        Number.isFinite(state.playbackRate) &&
        state.playbackRate > 0
      ) {
        lastRemotePlaybackRate = state.playbackRate;
      }

      // 猫影适配：已在同一内容同一页面时不再跳转。
      // 获授权成员自己换集时内容已经一致，因此这里会直接跳过，不会被回拉；
      // 未获授权成员照旧被带到房主的内容。
      if (
        isSamePlayback(state, {
          videoId,
          source: currentSource,
          episode: currentEpisode,
          page,
        })
      ) {
        return;
      }

      // 猫影适配：使用播放页地址构建工具跟随房主（含页面标识）
      window.location.replace(buildPlayerUrl(state, currentRoom.id));
    };

    // 房主离开播放页面：房员暂停并提示，等待房主回来后由周期广播自动恢复同步
    const handleOwnerLeft = () => {
      if (isOwner) return;

      const player = artPlayerRef.current;
      if (!player) {
        return;
      }

      // 标记正在处理远程命令，避免暂停被当成房员操作回环广播
      isHandlingRemoteCommandRef.current = true;
      if (player.playing) {
        player.pause();
      }
      try {
        player.notice.show = '房主已离开播放页面，暂停同步';
      } catch {
        // notice 不可用时忽略
      }
      setTimeout(() => {
        isHandlingRemoteCommandRef.current = false;
      }, 500);
    };

    // 房主心跳超时（如直接关闭页面）：房员暂停，等待房主重连
    const handleStateCleared = () => {
      if (isOwner) return;

      const player = artPlayerRef.current;
      if (!player || !player.playing) return;

      isHandlingRemoteCommandRef.current = true;
      player.pause();
      setTimeout(() => {
        isHandlingRemoteCommandRef.current = false;
      }, 500);
    };

    socket.on('play:update', handlePlayUpdate);
    socket.on('play:play', handlePlayCommand);
    socket.on('play:pause', handlePauseCommand);
    socket.on('play:seek', handleSeekCommand);
    socket.on('play:change', handleChangeCommand);
    socket.on('play:owner-left', handleOwnerLeft);
    socket.on('state:cleared', handleStateCleared);

    return () => {
      socket.off('play:update', handlePlayUpdate);
      socket.off('play:play', handlePlayCommand);
      socket.off('play:pause', handlePauseCommand);
      socket.off('play:seek', handleSeekCommand);
      socket.off('play:change', handleChangeCommand);
      socket.off('play:owner-left', handleOwnerLeft);
      socket.off('state:cleared', handleStateCleared);
    };
  }, [
    socket,
    currentRoom,
    isInRoom,
    isOwner,
    canControl,
    router,
    videoId,
    currentSource,
    currentEpisode,
    page,
  ]);

  // 房员重进播放页（或经观影室入口跳转）时，若与房主当前观看的视频/源/集数不一致，
  // 自动跳回房主的内容恢复同步（URL 构建与 play:change 跟随一致）
  useEffect(() => {
    // 猫影适配：只有「无播放控制权」的成员才被强制跟随房间内容；
    // 房主与获授权成员自己就是内容发起者，不能被回拉到旧内容。
    if (!isInRoom || canControl) return;
    const state = currentRoom?.currentState;
    if (!state || state.type !== 'play') return;
    // 本页视频信息未就绪时等待
    if (!videoId || !currentSource) return;

    // 与房主一致时无需跳转（跳转后状态会收敛到这里，不会循环）
    if (
      isSamePlayback(state, {
        videoId,
        source: currentSource,
        episode: currentEpisode,
        page,
      })
    ) {
      return;
    }

    // 猫影适配：跟随房主，构建普通版/增强版播放页地址
    window.location.replace(buildPlayerUrl(state, currentRoom.id));
  }, [
    isInRoom,
    canControl,
    currentRoom,
    videoId,
    currentSource,
    currentEpisode,
    page,
    router,
  ]);

  // 猫影适配：进入房间（currentRoom.id 由空变为某个房间）时立即对齐一次房间进度，
  // 覆盖「打开邀请链接后先进播放页、还没收到 play:update」的场景。
  const lastApplyRoomIdRef = useRef<string | null>(null);

  useEffect(() => {
    const roomId = currentRoom?.id ?? null;
    const justJoined = !!roomId && roomId !== lastApplyRoomIdRef.current;
    lastApplyRoomIdRef.current = roomId;
    if (!justJoined || !isInRoom) return;
    requestRoomStateApply();
  }, [currentRoom, isInRoom, requestRoomStateApply]);

  // 猫影适配：Socket 断线重连后立即对齐一次房间进度。
  // 重连后若只等下一次 5 秒 play:update，位置会一直滞后（且重连瞬间房间状态
  // 可能还没随重新入房刷新，3 秒追赶窗口会在状态刷新后继续生效）。
  useEffect(() => {
    if (!socket || !isInRoom) return;

    const handleSocketReconnect = () => {
      requestRoomStateApply();
    };

    socket.on('connect', handleSocketReconnect);

    return () => {
      socket.off('connect', handleSocketReconnect);
    };
  }, [socket, isInRoom, requestRoomStateApply]);

  // 猫影适配：成员跟随房主换集 / 换源后，猫影播放页在非 WebKit 浏览器上会复用
  // 同一个 Artplayer 实例（只替换视频地址），不会触发「挂载即对齐」；
  // 因此内容变化时也开一次追赶窗口。若实例确实被重建，上面的挂载逻辑同样会补一次。
  const lastApplyContentRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isInRoom || isOwner) return;

    const contentKey = `${videoId}|${currentSource}|${
      currentEpisode ?? 1
    }|${page}`;
    if (lastApplyContentRef.current === contentKey) return;
    lastApplyContentRef.current = contentKey;

    requestRoomStateApply();
  }, [
    isInRoom,
    isOwner,
    videoId,
    currentSource,
    currentEpisode,
    page,
    requestRoomStateApply,
  ]);

  // 监听播放器事件并广播（所有成员都可以触发同步）
  useEffect(() => {
    if (
      !socket ||
      !currentRoom ||
      !isInRoom ||
      !play ||
      !pause ||
      !seekPlayback
    ) {
      return;
    }

    // 猫影适配：播放页没有 playerReady 状态，改为轮询 artPlayerRef.current，
    // 首次检测到实例时挂载监听（同一实例只挂载一次）；
    // 实例被销毁重建（换源/切集）后轮询会重新检测并重新挂载。
    let attachedPlayer: any = null;
    let syncInterval: ReturnType<typeof setInterval> | null = null;

    const handlePlay = () => {
      // 如果正在处理远程命令，不要广播（避免循环）
      if (isHandlingRemoteCommandRef.current) {
        return;
      }

      const player = artPlayerRef.current;
      if (!player) return;

      // 猫影适配：没有播放控制权的人按下播放只是他自己的本地操作，
      // 既不广播（不打扰别人），也立刻拉回房间当前状态，让按钮看起来像"没权限"。
      if (!canControl) {
        requestRoomStateApply();
        return;
      }

      // 确认播放器确实在播放状态才广播
      if (player.playing) {
        // 只发送 play 命令，不发送完整状态（避免重复）
        play();
      }
    };

    const handlePause = () => {
      // 如果正在处理远程命令，不要广播（避免循环）
      if (isHandlingRemoteCommandRef.current) {
        return;
      }

      const player = artPlayerRef.current;
      if (!player) return;

      // 猫影适配：同上，无控制权者暂停自己后立即弹回房主的播放状态
      if (!canControl) {
        requestRoomStateApply();
        return;
      }

      // 确认播放器确实在暂停状态才广播
      if (!player.playing) {
        // 只发送 pause 命令，不发送完整状态（避免重复）
        pause();
      }
    };

    const handleSeeked = () => {
      // 如果正在处理远程命令，不要广播（避免循环）
      if (isHandlingRemoteCommandRef.current) {
        return;
      }

      const player = artPlayerRef.current;
      if (!player) return;

      // 猫影适配：无控制权者拖动进度后立即对齐回房主的位置
      if (!canControl) {
        requestRoomStateApply();
        return;
      }

      seekPlayback(player.currentTime);
    };

    const handleRateChange = () => {
      // 如果正在处理远程命令，不要广播（避免循环）
      if (isHandlingRemoteCommandRef.current) return;

      // 猫影适配：房主或被授权成员倍速变化立即广播，暂停状态下也能同步
      if (canControl) {
        broadcastPlayState();
      }
    };

    // 卸载当前实例的监听与周期同步
    const detachPlayer = () => {
      if (!attachedPlayer) return;
      attachedPlayer.off('play', handlePlay);
      attachedPlayer.off('pause', handlePause);
      attachedPlayer.off('seeked', handleSeeked);
      attachedPlayer.off('video:ratechange', handleRateChange);
      if (syncInterval) {
        clearInterval(syncInterval);
        syncInterval = null;
      }
      attachedPlayer = null;
    };

    const attachPlayer = (player: any) => {
      attachedPlayer = player;

      player.on('play', handlePlay);
      player.on('pause', handlePause);
      player.on('seeked', handleSeeked);
      player.on('video:ratechange', handleRateChange);

      // 房主：标记播放同步已激活（卸载播放页时据此通知房员）
      if (isOwner) {
        ownerPlaySyncActiveRef.current = true;
      }

      // 房员：播放器就绪后恢复房主当前倍速（换集/进房后）
      if (!isOwner && lastRemotePlaybackRate) {
        applyRemotePlaybackRate(player, lastRemotePlaybackRate);
      }

      // 猫影适配：播放器就绪（首次进入 / 刷新 / 实例重建）后立即对齐房间进度。
      // 只在真正换了播放器实例时对齐一次：本 effect 会因 play:update 更新
      // currentRoom 而重挂监听，同一实例不重复开启追赶窗口。
      if (lastApplyPlayerRef.current !== player) {
        lastApplyPlayerRef.current = player;
        requestRoomStateApply();
      }

      // 定期同步播放进度（每5秒，暂停时也同步，
      // 让中途加入的房员能收到房主当前的暂停状态和进度）
      syncInterval = setInterval(() => {
        // 定期上报只由房主负责，获授权成员通过主动操作更新状态。
        if (!isOwner) return;

        broadcastPlayState();
      }, 5000);
    };

    // 轮询检测：仅当实例变化时才重新挂载监听，实例未变化时不做任何事
    const detectPlayer = () => {
      const player = artPlayerRef.current;
      if (player === attachedPlayer) {
        // 猫影适配：追赶窗口内重复对齐 —— 播放器刚创建 / 刚换源时，
        // 媒体还没加载完，过早的 seek 会被浏览器丢弃。
        if (player && Date.now() < roomApplyUntilRef.current) {
          applyRoomStateToPlayer();
        }
        return;
      }
      detachPlayer();
      if (player) {
        attachPlayer(player);
      }
    };

    detectPlayer();
    const detectTimer = setInterval(detectPlayer, 400);

    return () => {
      clearInterval(detectTimer);
      detachPlayer();
    };
  }, [
    socket,
    currentRoom,
    artPlayerRef,
    play,
    pause,
    seekPlayback,
    broadcastPlayState,
    isInRoom,
    isOwner,
    canControl,
    applyRoomStateToPlayer,
    requestRoomStateApply,
  ]);

  // 使用ref跟踪上一次的值，用于检测真正的变化
  const lastBroadcastRef = useRef<{
    videoId: string;
    source: string;
    episode: number;
  } | null>(null);

  // 猫影适配：监听视频/集数/源变化并广播（房主或被授予控制权的成员）
  useEffect(() => {
    if (!canControl || !socket || !currentRoom || !isInRoom || !changeVideo) {
      // 如果没有播放控制权或不在房间，重置跟踪
      lastBroadcastRef.current = null;
      return;
    }
    if (!videoId || !videoUrl) return;

    const currentState = {
      videoId,
      source: currentSource,
      episode: currentEpisode || 1,
    };

    // 检查是否需要广播
    const shouldBroadcast =
      !lastBroadcastRef.current ||
      lastBroadcastRef.current.videoId !== currentState.videoId ||
      lastBroadcastRef.current.source !== currentState.source ||
      lastBroadcastRef.current.episode !== currentState.episode;

    if (!shouldBroadcast) {
      return;
    }

    // 延迟广播，确保页面已经稳定
    const timer = setTimeout(() => {
      const state: PlayState = {
        type: 'play',
        url: videoUrl,
        currentTime: artPlayerRef.current?.currentTime || 0,
        isPlaying: artPlayerRef.current?.playing || false,
        playbackRate: artPlayerRef.current?.playbackRate || 1,
        videoId,
        videoName,
        videoYear,
        searchTitle,
        episode: currentEpisode,
        source: currentSource,
        page,
      };

      changeVideo(state);

      // 更新跟踪值
      lastBroadcastRef.current = currentState;
    }, 500); // 减少延迟到500ms

    return () => clearTimeout(timer);
  }, [
    canControl,
    socket,
    currentRoom,
    isInRoom,
    changeVideo,
    videoId,
    currentEpisode,
    currentSource,
    videoUrl,
    videoName,
    videoYear,
    searchTitle,
    page,
    artPlayerRef,
  ]);

  // 房主：加入房间时立即广播当前播放状态（被授权成员加入时不广播，
  // 避免用自己本地尚未对齐的进度覆盖房间进度）
  const lastRoomStateRef = useRef<{ isOwner: boolean; roomId: string | null }>({
    isOwner: false,
    roomId: null,
  });

  useEffect(() => {
    const currentRoomId = currentRoom?.id || null;
    const prevRoomState = lastRoomStateRef.current;

    // 检测是否刚成为房主或刚加入房间
    const justBecameOwner = !prevRoomState.isOwner && isOwner;
    const justJoinedRoom = !prevRoomState.roomId && currentRoomId;

    // 更新ref
    lastRoomStateRef.current = { isOwner, roomId: currentRoomId };

    if (!isOwner || !socket || !currentRoom || !isInRoom || !changeVideo) {
      return;
    }
    if (!videoId || !videoUrl) return;
    if (!justBecameOwner && !justJoinedRoom) return;

    // 立即广播当前状态
    const state: PlayState = {
      type: 'play',
      url: videoUrl,
      currentTime: artPlayerRef.current?.currentTime || 0,
      isPlaying: artPlayerRef.current?.playing || false,
      playbackRate: artPlayerRef.current?.playbackRate || 1,
      videoId,
      videoName,
      videoYear,
      searchTitle,
      episode: currentEpisode,
      source: currentSource,
      page,
    };

    // 短暂延迟确保房间连接已稳定
    const timer = setTimeout(() => {
      changeVideo(state);

      // 同时更新跟踪值，避免立即重复广播
      lastBroadcastRef.current = {
        videoId,
        source: currentSource,
        episode: currentEpisode || 1,
      };
    }, 300);

    return () => clearTimeout(timer);
  }, [
    isOwner,
    currentRoom,
    socket,
    isInRoom,
    changeVideo,
    videoId,
    videoUrl,
    videoName,
    videoYear,
    searchTitle,
    currentEpisode,
    currentSource,
    page,
    artPlayerRef,
  ]);

  return {
    isInRoom,
    isOwner,
    // 猫影适配：未获播放控制权的成员只读（房主与被授权成员仍可操作）
    shouldDisableControls: isInRoom && !canControl,
    broadcastPlayState, // 导出供手动调用
  };
}
