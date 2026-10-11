// 猫影适配：观影室同步状态 ↔ 播放页地址的互转。
// 猫影的播放页通过 query 参数读取片源与集数（见 src/app/play/page.tsx 的 searchParams 读取），
// 因此成员跟随房主时，需要把 PlayState 还原成普通版/增强版播放页的地址。
import type { PlayState } from '@/types/watch-room';

export const WATCH_ROOM_PLAY_PAGES = ['/play', '/enhanced/play'] as const;

export type WatchRoomPlayPage = (typeof WATCH_ROOM_PLAY_PAGES)[number];

function isPlayPage(value: unknown): value is WatchRoomPlayPage {
  return (
    typeof value === 'string' &&
    (WATCH_ROOM_PLAY_PAGES as readonly string[]).includes(value)
  );
}

/** 播放页地址使用的参数名（与 src/app/play/page.tsx 的 searchParams.get 一一对应）。 */
export interface PlayerQuery {
  id: string;
  source: string;
  ep?: number;
  title?: string;
  year?: string;
  stitle?: string;
  page: WatchRoomPlayPage;
}

/** 把 PlayState 还原成播放页参数。 */
export function playerQueryFromState(state: PlayState): PlayerQuery {
  return {
    id: state.videoId,
    source: state.source,
    ep: state.episode,
    title: state.videoName,
    year: state.videoYear,
    stitle: state.searchTitle,
    page: isPlayPage(state.page) ? state.page : '/play',
  };
}

/**
 * 生成成员跟随房主时跳转的播放页地址。
 * 只带上猫影播放页真正会读取的参数，避免把无关内容写进地址栏。
 */
export function buildPlayerUrl(state: PlayState, roomId?: string): string {
  const query = playerQueryFromState(state);
  const search = new URLSearchParams();
  if (roomId) search.set('room', roomId);
  if (query.id) search.set('id', query.id);
  if (query.source) search.set('source', query.source);
  if (typeof query.ep === 'number' && query.ep > 0)
    search.set('ep', String(query.ep));
  if (query.title) search.set('title', query.title);
  if (query.year) search.set('year', query.year);
  if (query.stitle) search.set('stitle', query.stitle);
  return `${query.page}?${search.toString()}`;
}

/**
 * 判断成员当前所处的播放页是否就是房主正在看的内容。
 * 用于避免重复跳转（相同内容时只做进度校正，不重新加载页面）。
 */
export function isSamePlayback(
  state: PlayState,
  current: {
    videoId: string;
    source: string;
    episode?: number;
    page?: string;
  }
): boolean {
  return (
    state.videoId === current.videoId &&
    state.source === current.source &&
    (state.episode ?? 1) === (current.episode ?? 1) &&
    (isPlayPage(state.page) ? state.page : '/play') ===
      (isPlayPage(current.page) ? current.page : '/play')
  );
}
