// 观影室相关类型定义

export interface Room {
  id: string;
  name: string;
  description: string;
  password?: string;
  isPublic: boolean;
  roomType: RoomType;
  ownerId: string;
  ownerName: string;
  // 猫影适配：房主凭证只在房主自己的响应里返回，
  // 房间列表与普通房员的响应中不会带上它（服务端已做字段裁剪）。
  ownerToken?: string;
  // 猫影适配：服务端只回传「是否有密码」，不回传密码本身。
  hasPassword?: boolean;
  memberCount: number;
  currentState: PlayState | LiveState | ScreenState | MusicSyncState | null;
  createdAt: number;
  lastOwnerHeartbeat: number;
  // 猫影适配：被房主授予播放控制权的成员账号（房主本人始终可控，不在这个列表里）。
  controllers?: string[];
}

export type RoomType = 'sync' | 'screen' | 'music';

export interface Member {
  id: string;
  name: string;
  isOwner: boolean;
  lastHeartbeat: number;
  // 猫影适配：登录账号。用于同账号重复入房去重，以及判断播放控制权限。
  account?: string;
  // 猫影适配：该成员当前是否拥有播放控制权（房主永远为 true）。
  canControl?: boolean;
}

export interface PlayState {
  type: 'play';
  url: string;
  currentTime: number;
  isPlaying: boolean;
  playbackRate?: number; // 播放倍速，观影室同步类型下由房主同步
  videoId: string;
  videoName: string;
  videoYear?: string;
  searchTitle?: string;
  episode?: number;
  source: string;
  // 猫影适配：猫影有普通版 /play 与增强版 /enhanced/play 两个播放页，
  // 房员需要被送到与房主相同的页面，因此在同步状态里带上页面标识。
  page?: '/play' | '/enhanced/play';
  // 猫影适配：服务端写入这条状态的时间戳（客户端传来的值会被忽略）。
  // 晚进入 / 刷新 / 重连的房员据此外推房主此刻的播放位置。
  syncedAt?: number;
}

export interface LiveState {
  type: 'live';
  channelId: string;
  channelName: string;
  channelUrl: string;
}

export interface ScreenState {
  type: 'screen';
  status: 'idle' | 'sharing';
  ownerName: string;
  hasAudio?: boolean;
  startedAt?: number;
}

export interface MusicQueueItem {
  id: string;
  name: string;
  artist: string;
  album?: string;
  pic?: string;
  platform: string;
  songmid?: string;
  duration?: number;
  durationText?: string;
}

export interface MusicSyncState {
  type: 'music';
  song: MusicQueueItem;
  nextSong: MusicQueueItem | null;
  currentTime: number;
  isPlaying: boolean;
  quality: string;
  playMode: 'loop' | 'single' | 'random';
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  content: string;
  type: 'text' | 'emoji';
  timestamp: number;
}

export interface RoomMemberInfo {
  roomId: string;
  userId: string;
  userName: string;
  isOwner: boolean;
}

// Socket.IO 事件类型
export interface ServerToClientEvents {
  'room:created': (room: Room) => void;
  'room:joined': (data: { room: Room; members: Member[] }) => void;
  'room:left': () => void;
  'room:list': (rooms: Room[]) => void;
  'room:member-joined': (member: Member) => void;
  'room:member-left': (userId: string) => void;
  'room:deleted': () => void;
  // 猫影适配：同一账号在另一个页签重新入房，本连接已被服务端接管并即将断开。
  'room:session-replaced': () => void;
  // 猫影适配：播放控制权变更后的完整快照（controllers 为账号列表）。
  'room:control-changed': (data: {
    controllers: string[];
    members: Member[];
  }) => void;
  'play:update': (state: PlayState) => void;
  'play:seek': (currentTime: number) => void;
  'play:play': () => void;
  'play:pause': () => void;
  'play:change': (state: PlayState) => void;
  'play:owner-left': () => void;
  'live:change': (state: LiveState) => void;
  'screen:start': (state: ScreenState) => void;
  'screen:stop': () => void;
  'screen:viewer-ready': (data: { userId: string }) => void;
  'screen:offer': (data: { userId: string; offer: RTCSessionDescriptionInit }) => void;
  'screen:answer': (data: { userId: string; answer: RTCSessionDescriptionInit }) => void;
  'screen:ice': (data: { userId: string; candidate: RTCIceCandidateInit }) => void;
  'music:change': (state: MusicSyncState) => void;
  'music:update': (state: MusicSyncState) => void;
  'music:play': (state: MusicSyncState) => void;
  'music:pause': (state: MusicSyncState) => void;
  'music:seek': (state: MusicSyncState) => void;
  'music:queue': (state: MusicSyncState) => void;
  'chat:message': (message: ChatMessage) => void;
  'voice:offer': (data: { userId: string; offer: RTCSessionDescriptionInit }) => void;
  'voice:answer': (data: { userId: string; answer: RTCSessionDescriptionInit }) => void;
  'voice:ice': (data: { userId: string; candidate: RTCIceCandidateInit }) => void;
  'voice:mic-enabled': (data: { userId: string }) => void;
  'voice:audio-chunk': (data: { userId: string; audioData: number[] | Uint8Array | ArrayBuffer; sampleRate?: number }) => void;
  'voice:relay-unavailable': () => void;
  'state:cleared': () => void;
  'heartbeat:pong': (data: { timestamp: number }) => void;
  'error': (message: string) => void;
}

export interface ClientToServerEvents {
  'room:create': (data: {
    name: string;
    description: string;
    password?: string;
    isPublic: boolean;
    roomType: RoomType;
    userName: string;
  }, callback: (response: { success: boolean; room?: Room; error?: string }) => void) => void;

  'room:join': (data: {
    roomId: string;
    password?: string;
    userName: string;
    ownerToken?: string; // 房主令牌，用于重连时恢复房主身份
  }, callback: (response: { success: boolean; room?: Room; members?: Member[]; error?: string }) => void) => void;

  'room:leave': () => void;

  'room:list': (callback: (rooms: Room[]) => void) => void;

  // 猫影适配：房主给成员授予 / 收回播放控制权（仅房主可调用）。
  'room:grant-control': (
    data: { targetUserId: string },
    callback?: (response: { success: boolean; error?: string }) => void
  ) => void;
  'room:revoke-control': (
    data: { targetUserId: string },
    callback?: (response: { success: boolean; error?: string }) => void
  ) => void;

  'play:update': (state: PlayState) => void;
  'play:seek': (currentTime: number) => void;
  'play:play': () => void;
  'play:pause': () => void;
  'play:change': (state: PlayState) => void;
  'play:owner-leave': () => void;

  'live:change': (state: LiveState) => void;
  'screen:helper-register': (data: {
    roomId: string;
    ownerToken: string;
  }, callback: (response: { success: boolean; error?: string }) => void) => void;
  'screen:start': (state: ScreenState) => void;
  'screen:stop': () => void;
  'screen:viewer-ready': () => void;
  'screen:offer': (data: { targetUserId: string; offer: RTCSessionDescriptionInit }) => void;
  'screen:answer': (data: { targetUserId: string; answer: RTCSessionDescriptionInit }) => void;
  'screen:ice': (data: { targetUserId: string; candidate: RTCIceCandidateInit }) => void;
  'music:change': (state: MusicSyncState) => void;
  'music:update': (state: MusicSyncState) => void;
  'music:play': (state: MusicSyncState) => void;
  'music:pause': (state: MusicSyncState) => void;
  'music:seek': (state: MusicSyncState) => void;
  'music:queue': (state: MusicSyncState) => void;

  'chat:message': (data: { content: string; type: 'text' | 'emoji' }) => void;

  'voice:offer': (data: { targetUserId: string; offer: RTCSessionDescriptionInit }) => void;
  'voice:answer': (data: { targetUserId: string; answer: RTCSessionDescriptionInit }) => void;
  'voice:ice': (data: { targetUserId: string; candidate: RTCIceCandidateInit }) => void;
  'voice:audio-chunk': (data: { roomId: string; audioData: number[] | Uint8Array; sampleRate?: number }) => void;

  'state:clear': (callback?: (response: { success: boolean; error?: string }) => void) => void;

  'heartbeat': () => void;
}

// 配置类型
export interface WatchRoomConfig {
  enabled: boolean;
  canCreateRoom?: boolean;
  serverType: 'internal' | 'external';
  externalServerUrl?: string;
  externalServerAuth?: string; // 通过 /api/watch-room-auth 接口获取（需要登录）
  externalAppId?: string; // 外部服务器多应用隔离 ID，通过 /api/watch-room-auth 接口获取（需要登录）
}

// LocalStorage 存储的房间信息
export interface StoredRoomInfo {
  roomId: string;
  roomName: string;
  isOwner: boolean;
  userName: string;
  password?: string;
  ownerToken?: string; // 房主令牌
  timestamp: number;
  // 猫影适配：保存时的登录账号。换账号后这条凭据作废，
  // 避免同一浏览器里新账号继承上一个账号的房主身份。
  account?: string;
}
