// Adapted from MoonTVPlus. See licenses/MoonTVPlus-LICENSE.txt and THIRD_PARTY_NOTICES.md.
const { randomBytes, timingSafeEqual } = require('crypto');

// 猫影适配：单个房间的在线人数上限，沿用迁移前「一起看」的 8 人上限。
const MAX_ROOM_MEMBERS = 8;
// 猫影适配：全进程房间数上限。目标服务器只有 1.8G 内存，
// 没有这个上限时反复建房可以无限占用内存（空房虽有 30 秒兜底回收，
// 但持续心跳的房间不会过期）。另有全进程 32 条连接上限。
const MAX_ROOMS = 16;
// 猫影适配：文本字段长度上限，避免超大 payload 进入内存或被广播给整个房间。
const MAX_ROOM_NAME = 50;
const MAX_ROOM_DESCRIPTION = 200;
const MAX_ROOM_PASSWORD = 50;
const MAX_USER_NAME = 30;
const MAX_CHAT_LENGTH = 300;
const MAX_PLAY_SECONDS = 604800;

class WatchRoomServer {
  constructor(io, { authorizeCreate } = {}) {
    this.io = io;
    this.authorizeCreate = authorizeCreate;
    this.rooms = new Map();
    this.members = new Map();
    this.socketToRoom = new Map();
    this.screenHelpers = new Map();
    this.helperToRoom = new Map();
    this.roomDeletionTimers = new Map(); // 房间延迟删除定时器
    this.cleanupInterval = null;
    this.incomingBudget = { messages: 256, bytes: 262144, at: Date.now() };
    this.relaySpeakers = new Map();
    this.setupEventHandlers();
    this.startCleanupTimer();
  }

  /**
   * 猫影适配：房间对象里含 password 与 ownerToken（房主凭证）。
   * 原实现把它们一并回传给所有客户端，等于把房间控制权公开发放。
   * 这里显式裁剪字段，ownerToken 只在房主自己的响应里返回。
   */
  sanitizeRoom(room, includeOwnerToken = false) {
    const safe = {
      id: room.id,
      name: room.name,
      description: room.description,
      isPublic: room.isPublic,
      roomType: room.roomType,
      ownerId: room.ownerId,
      ownerName: room.ownerName,
      memberCount: room.memberCount,
      currentState: room.currentState,
      createdAt: room.createdAt,
      lastOwnerHeartbeat: room.lastOwnerHeartbeat,
      hasPassword: Boolean(room.password),
      // 猫影适配：被授予播放控制权的账号列表（房主始终可控，不在这里）。
      controllers: Array.from(room.controllers || []),
    };
    if (includeOwnerToken) safe.ownerToken = room.ownerToken;
    return safe;
  }

  /**
   * 猫影适配：播放控制权判定。
   * 默认只有房主能控制播放；房主可以通过 room:grant-control 授权给指定成员，
   * 避免人多时任何人暂停/快进都把整个房间带偏。
   */
  canControl(roomInfo, room) {
    // 房间已被回收时一律视为无权限：socketToRoom 里可能还留着过期映射。
    if (!roomInfo || !room) return false;
    if (roomInfo.isOwner) return true;
    const account = roomInfo.account;
    if (!account) return false;
    return Boolean(room.controllers && room.controllers.has(account));
  }

  /** 猫影适配：把内部 member 记录整理成发给客户端的形状。 */
  publicMember(member, room) {
    return {
      id: member.id,
      name: member.name,
      isOwner: member.isOwner,
      lastHeartbeat: member.lastHeartbeat,
      account: member.account,
      canControl: Boolean(
        member.isOwner || (room && room.controllers && room.controllers.has(member.account))
      ),
    };
  }

  /** 猫影适配：把房间成员表整理成数组。 */
  publicMembers(roomId, room) {
    const roomMembers = this.members.get(roomId);
    if (!roomMembers) return [];
    return Array.from(roomMembers.values()).map((m) => this.publicMember(m, room));
  }

  /**
   * 猫影适配：同一个账号重复入房时，先摘掉旧的那条记录并接管它的连接。
   * 否则同一个人换个页签打开邀请链接就会凭空多出一个人，人数也不对。
   */
  evictSameAccount(roomId, room, account, keepUserId) {
    const roomMembers = this.members.get(roomId);
    if (!roomMembers || !account) return;
    for (const [memberId, member] of Array.from(roomMembers.entries())) {
      if (memberId === keepUserId) continue;
      if (member.account !== account) continue;
      roomMembers.delete(memberId);
      const stale = this.io.sockets.sockets.get(memberId);
      if (stale) {
        console.log(
          `[WatchRoom] Account ${account} re-joined room ${roomId}; taking over socket ${memberId}`
        );
        stale.emit('room:session-replaced');
        this.socketToRoom.delete(memberId);
        stale.leave(roomId);
        stale.disconnect(true);
      }
    }
    room.memberCount = roomMembers.size;
    this.rooms.set(roomId, room);
  }

  /** 文本字段清洗：必须是字符串，去空格后长度落在 [min, max]。 */
  cleanText(value, max, min = 0) {
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (text.length < min || text.length > max) return null;
    return text;
  }

  /** 定长比较，避免用 === 直接比较凭证。 */
  safeEqual(left, right) {
    if (typeof left !== 'string' || typeof right !== 'string') return false;
    const a = Buffer.from(left);
    const b = Buffer.from(right);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  /**
   * 猫影适配：播放状态来自客户端，只放行播放器真正会用到的字段，
   * 并把数值裁剪到合理范围，避免把任意结构存进内存再广播。
   */
  cleanPlayState(state) {
    if (!state || typeof state !== 'object' || state.type !== 'play') return null;
    const time = Number(state.currentTime);
    if (!Number.isFinite(time) || time < 0 || time > MAX_PLAY_SECONDS) return null;
    const rate = Number(state.playbackRate === undefined ? 1 : state.playbackRate);
    if (!Number.isFinite(rate) || rate < 0.25 || rate > 4) return null;
    const text = (value, max) =>
      typeof value === 'string' ? value.slice(0, max) : '';
    return {
      type: 'play',
      url: text(state.url, 2000),
      currentTime: time,
      isPlaying: state.isPlaying === true,
      playbackRate: rate,
      videoId: text(state.videoId, 200),
      videoName: text(state.videoName, 200),
      videoYear: typeof state.videoYear === 'string' ? state.videoYear.slice(0, 20) : undefined,
      searchTitle:
        typeof state.searchTitle === 'string' ? state.searchTitle.slice(0, 200) : undefined,
      episode: Number.isInteger(state.episode) ? state.episode : undefined,
      source: text(state.source, 150),
      // 猫影有两个播放页，房员需要被送到与房主相同的一个。
      page: state.page === '/enhanced/play' ? '/enhanced/play' : '/play',
      // 猫影适配：服务端盖章的时间戳（忽略客户端传来的值）。
      // 晚进入 / 刷新 / 断线重连的房员用 CurrentTime + (now - syncedAt) * rate
      // 就能算出房主此刻应该播到哪儿，不必等下一次 5 秒广播。
      syncedAt: Date.now(),
    };
  }

  updatePlayback(room, patch) {
    if (room.currentState?.type !== 'play') return;
    const now = Date.now();
    const state = room.currentState;
    const time = state.currentTime + (state.isPlaying ? Math.max(0, now - state.syncedAt) / 1000 * state.playbackRate : 0);
    room.currentState = { ...state, currentTime: Math.min(MAX_PLAY_SECONDS, time), ...patch, syncedAt: now };
  }

  relaySignal(socket, event, data, field, screen = false) {
    if (!data || typeof data !== 'object' || typeof data.targetUserId !== 'string') return;
    const sourceRoom = this.socketToRoom.get(socket.id)?.roomId || (screen && this.helperToRoom.get(socket.id));
    const targetRoom = this.socketToRoom.get(data.targetUserId)?.roomId || (screen && this.helperToRoom.get(data.targetUserId));
    if (!sourceRoom || sourceRoom !== targetRoom || !this.rooms.has(sourceRoom)) return;
    const value = data[field];
    if (!value || typeof value !== 'object') return;
    if (field === 'candidate') {
      if (typeof value.candidate !== 'string' || value.candidate.length > 2048) return;
    } else if (typeof value.sdp !== 'string' || value.sdp.length > 14000 || !['offer', 'answer'].includes(value.type)) return;
    this.io.to(data.targetUserId).emit(event, { userId: socket.id, [field]: value });
  }

  setupEventHandlers() {
    this.io.on('connection', (socket) => {
      console.log(`[WatchRoom] Client connected: ${socket.id}`);
      // Bound CPU and broadcast amplification even for authenticated clients.
      // Allow the initial SDP/ICE burst of an 8-member P2P room.
      let budget = 80;
      let bytes = 131072;
      let renewed = Date.now();
      let lastCreate = 0;
      let audioBudget = 20;
      let audioBytes = 40960;
      let lastRelayNotice = 0;
      const eventTimes = new Map();
      const originalOn = socket.on.bind(socket);
      socket.on = (event, handler) => originalOn(event, (...args) => {
        try { handler(...args); } catch {
          const ack = args[args.length - 1];
          if (typeof ack === 'function') ack({ success: false, error: '请求参数无效' });
        }
      });
      socket.use(([event, ...args], next) => {
        const now = Date.now();
        if (event !== 'heartbeat') socket.data.lastRoomActivity = now;
        const elapsed = Math.max(0, now - renewed) / 1000;
        renewed = now;
        budget = Math.min(80, budget + elapsed * 10);
        bytes = Math.min(131072, bytes + elapsed * 16384);
        const audio = event === 'voice:audio-chunk';
        if (audio && process.env.WATCH_ROOM_VOICE_RELAY === 'false') return;
        if (audio) {
          if (!this.socketToRoom.has(socket.id)) return;
          for (const [id, at] of this.relaySpeakers) {
            if (now - at > 1000 || !this.socketToRoom.has(id)) this.relaySpeakers.delete(id);
          }
          if (!this.relaySpeakers.has(socket.id) && this.relaySpeakers.size >= 2) {
            if (now - lastRelayNotice > 5000) {
              socket.emit('voice:relay-unavailable');
              lastRelayNotice = now;
            }
            return;
          }
          this.relaySpeakers.set(socket.id, now);
          audioBudget = Math.min(20, audioBudget + elapsed * 20);
          audioBytes = Math.min(40960, audioBytes + elapsed * 40960);
        }
        const size = audio && Buffer.isBuffer(args[0]?.audioData)
          ? args[0].audioData.length + 128
          : Buffer.byteLength(JSON.stringify(args.filter(a => typeof a !== 'function')));
        const global = this.incomingBudget;
        const delta = Math.max(0, now - global.at) / 1000;
        global.at = now;
        global.messages = Math.min(256, global.messages + delta * 100);
        global.bytes = Math.min(262144, global.bytes + delta * 131072);
        if ((audio ? audioBudget < 1 || audioBytes < size : budget < 1 || bytes < size)) { socket.disconnect(true); return; }
        const rejectRequest = () => {
          const ack = args[args.length - 1];
          if (typeof ack === 'function') ack(event === 'room:list' ? [] : { success: false, error: '请求过于频繁，请稍后重试' });
        };
        if (audio) { audioBudget--; audioBytes -= size; }
        else { budget--; bytes -= size; }
        if (global.messages < 1 || global.bytes < size) { rejectRequest(); return; }
        global.messages--; global.bytes -= size;
        const gap = event === 'room:list' ? 2000 : event === 'chat:message' ? 500 : 0;
        if (gap && now - (eventTimes.get(event) || 0) < gap) { rejectRequest(); return; }
        if (gap) eventTimes.set(event, now);
        if (event === 'room:create') {
          if (now - lastCreate < 5000) {
            const ack = args[args.length - 1];
            if (typeof ack === 'function') ack({ success: false, error: '请勿频繁创建房间' });
            return;
          }
          lastCreate = now;
        }
        next();
      });

      // 创建房间
      const createRoom = (data, callback) => {
        if (typeof callback !== 'function') return;
        try {
          if (!data || typeof data !== 'object') {
            return callback({ success: false, error: '请求无效' });
          }
          // 猫影适配：入参全部来自客户端，先校验再落内存。
          const name = this.cleanText(data.name, MAX_ROOM_NAME, 1);
          const userName = this.cleanText(socket.data.account, MAX_USER_NAME, 1);
          const description =
            data.description === undefined || data.description === ''
              ? ''
              : this.cleanText(data.description, MAX_ROOM_DESCRIPTION);
          const password =
            data.password === undefined || data.password === ''
              ? undefined
              : this.cleanText(data.password, MAX_ROOM_PASSWORD, 1);
          if (
            !name ||
            !userName ||
            description === null ||
            password === null
          ) {
            return callback({ success: false, error: '创建房间的参数无效' });
          }

          // 猫影适配：限制房间总数，避免内存被无限占用（小内存服务器尤其重要）。
          if (this.rooms.size >= MAX_ROOMS) {
            return callback({
              success: false,
              error: '房间数已达上限，请稍后再试',
            });
          }

          const roomId = this.generateRoomId();
          this.handleLeaveRoom(socket, true);
          const userId = socket.id;
          // 猫影适配：房主凭证必须是不可猜测的随机值。
          // 原实现直接复用 6 位房间号，猜到房间号即可冒充房主。
          const ownerToken = this.generateSecret();

          const room = {
            id: roomId,
            name,
            description,
            password,
            // 默认不公开：只有显式勾选公开才会出现在房间列表里。
            isPublic: data.isPublic === true,
            roomType: data.roomType === 'screen' ? 'screen' : 'sync',
            ownerId: userId,
            ownerName: userName,
            ownerToken: ownerToken, // 保存房主令牌
            memberCount: 1,
            currentState: null,
            createdAt: Date.now(),
            lastOwnerHeartbeat: Date.now(),
            // 猫影适配：可选的播放控制者账号集合，默认只有房主能控制。
            controllers: new Set(),
          };

          const member = {
            id: userId,
            name: userName,
            isOwner: true,
            lastHeartbeat: Date.now(),
            // 握手阶段已验证过账号，用它做同账号去重与控制权限判定。
            account: socket.data.account,
          };

          this.rooms.set(roomId, room);
          this.members.set(roomId, new Map([[userId, member]]));
          this.socketToRoom.set(socket.id, {
            roomId,
            userId,
            userName,
            account: socket.data.account,
            isOwner: true,
          });

          socket.join(roomId);

          console.log(`[WatchRoom] Room created: ${roomId} by ${userName}`);
          // 房主刷新后要靠 ownerToken 恢复身份，因此只有这里返回凭证。
          callback({
            success: true,
            room: this.sanitizeRoom(room, true),
            members: this.publicMembers(roomId, room),
          });
        } catch (error) {
          console.error('[WatchRoom] Error creating room:', error);
          callback({ success: false, error: '创建房间失败' });
        }
      };
      let createPending = false;
      socket.on('room:create', (data, callback) => {
        if (typeof callback !== 'function') return;
        const denied = () => callback({ success: false, error: '只有站长和授权 VIP 可以创建观影室' });
        if (!this.authorizeCreate) {
          if (socket.data.enhanced !== true) return denied();
          return createRoom(data, callback);
        }
        if (createPending) return callback({ success: false, error: '正在检查创建权限，请稍后重试' });
        createPending = true;
        Promise.resolve().then(() => this.authorizeCreate(socket)).then(allowed => {
          if (!allowed || socket.disconnected) return denied();
          createRoom(data, callback);
        }).catch(() => callback({ success: false, error: '创建权限检查失败，请稍后重试' })).finally(() => { createPending = false; });
      });

      // 加入房间
      socket.on('room:join', (data, callback) => {
        if (typeof callback !== 'function') return;
        try {
          if (!data || typeof data !== 'object') {
            return callback({ success: false, error: '请求无效' });
          }
          const userName = this.cleanText(socket.data.account, MAX_USER_NAME, 1);
          if (typeof data.roomId !== 'string' || !userName) {
            return callback({ success: false, error: '加入房间的参数无效' });
          }

          const room = this.rooms.get(data.roomId);
          if (!room) {
            return callback({ success: false, error: '房间不存在' });
          }

          if (room.password && !this.safeEqual(room.password, data.password)) {
            return callback({ success: false, error: '密码错误' });
          }

          const userId = socket.id;
          const existing = this.socketToRoom.get(userId);
          if (existing?.roomId === data.roomId) {
            return callback({ success: true, room: this.sanitizeRoom(room, existing.isOwner), members: this.publicMembers(data.roomId, room) });
          }
          let isOwner = false;

          // 检查是否是房主重连（通过 ownerToken 验证）
          if (userName === room.ownerName && this.safeEqual(data.ownerToken, room.ownerToken)) {
            isOwner = true;
            // 更新房主的 socket.id
            room.ownerId = userId;
            room.lastOwnerHeartbeat = Date.now();
            this.rooms.set(data.roomId, room);
            console.log(`[WatchRoom] Owner ${userName} reconnected to room ${data.roomId}`);
          }

          // 房主本人（未携带房主令牌）：直接拒绝加入自己的房间，避免以房员身份加入
          if (!isOwner && userName === room.ownerName) {
            return callback({ success: false, error: '你是该房间房主，无法通过邀请链接加入' });
          }

          // 取消房间的删除定时器（如果有人重连）
          if (this.roomDeletionTimers.has(data.roomId)) {
            console.log(`[WatchRoom] Cancelling deletion timer for room ${data.roomId}`);
            clearTimeout(this.roomDeletionTimers.get(data.roomId));
            this.roomDeletionTimers.delete(data.roomId);
          }

          // 猫影适配：同一个账号（同一个人换个页签）重新入房时，
          // 先接管掉旧连接，避免凭空多出一个人、人数显示也不对。
          this.evictSameAccount(
            data.roomId,
            room,
            socket.data.account,
            userId
          );

          const member = {
            id: userId,
            name: userName,
            isOwner: isOwner,
            lastHeartbeat: Date.now(),
            account: socket.data.account,
          };

          const roomMembers = this.members.get(data.roomId);
          // 猫影适配：房员人数上限。房主重连不受限，其余新成员在满员时被拒绝。
          if (
            roomMembers &&
            !isOwner &&
            !roomMembers.has(userId) &&
            roomMembers.size >= MAX_ROOM_MEMBERS
          ) {
            return callback({
              success: false,
              error: `房间已满（最多 ${MAX_ROOM_MEMBERS} 人）`,
            });
          }
          if (roomMembers) {
            this.handleLeaveRoom(socket, true);
            if (isOwner) {
              Array.from(roomMembers.entries()).forEach(([memberId, existingMember]) => {
                if (existingMember.isOwner && memberId !== userId) {
                  roomMembers.delete(memberId);
                }
              });
            }

            roomMembers.set(userId, member);
            room.memberCount = roomMembers.size;
            this.rooms.set(data.roomId, room);
          }

          this.socketToRoom.set(socket.id, {
            roomId: data.roomId,
            userId,
            userName,
            account: socket.data.account,
            isOwner: isOwner,
          });

          socket.join(data.roomId);
          socket
            .to(data.roomId)
            .emit('room:member-joined', this.publicMember(member, room));

          console.log(`[WatchRoom] User ${userName} joined room ${data.roomId}${isOwner ? ' (as owner)' : ''}`);

          const members = this.publicMembers(data.roomId, room);
          // 猫影适配：普通房员不应拿到房主凭证，只有房主重连时才回传。
          callback({
            success: true,
            room: this.sanitizeRoom(room, isOwner),
            members,
          });
        } catch (error) {
          console.error('[WatchRoom] Error joining room:', error);
          callback({ success: false, error: '加入房间失败' });
        }
      });

      // 离开房间
      socket.on('room:leave', () => {
        this.handleLeaveRoom(socket, true);
      });

      // 获取房间列表
      socket.on('room:list', (callback) => {
        if (typeof callback !== 'function') return;
        // 猫影适配：只返回公开房间，并裁剪掉 password 与 ownerToken。
        const publicRooms = Array.from(this.rooms.values())
          .filter((room) => room.isPublic)
          .map((room) => this.sanitizeRoom(room));
        callback(publicRooms);
      });

      /**
       * 猫影适配：房主授予 / 收回播放控制权。
       * 目标是成员当前的 socket id（客户端 Member.id），内部记录的是账号，
       * 同账号连接接管时可保持授权；退出或断开连接时回收授权。
       */
      const changeControl = (grant) => (data, callback) => {
        const respond =
          typeof callback === 'function' ? callback : () => undefined;
        const roomInfo = this.socketToRoom.get(socket.id);
        const room = roomInfo && this.rooms.get(roomInfo.roomId);
        if (!roomInfo || !room || !roomInfo.isOwner) {
          respond({ success: false, error: '只有房主可以分配播放控制权' });
          return;
        }
        const targetId =
          data && typeof data.targetUserId === 'string' ? data.targetUserId : '';
        const roomMembers = this.members.get(roomInfo.roomId);
        const target = roomMembers && roomMembers.get(targetId);
        if (!target) {
          respond({ success: false, error: '成员已不在房间内' });
          return;
        }
        if (target.isOwner) {
          respond({ success: false, error: '房主始终拥有控制权' });
          return;
        }
        if (grant) room.controllers.add(target.account);
        else room.controllers.delete(target.account);
        this.rooms.set(roomInfo.roomId, room);
        console.log(
          `[WatchRoom] Room ${roomInfo.roomId} ${grant ? 'granted' : 'revoked'} control for ${target.name}`
        );
        this.io.to(roomInfo.roomId).emit('room:control-changed', {
          controllers: Array.from(room.controllers),
          members: this.publicMembers(roomInfo.roomId, room),
        });
        respond({ success: true });
      };

      socket.on('room:grant-control', changeControl(true));
      socket.on('room:revoke-control', changeControl(false));

      // 播放状态更新
      // 猫影适配：默认只有房主能控制播放；房主可通过 room:grant-control 把控制权
      // 授予指定成员。否则人多时任何一个人暂停/快进都会把整个房间带偏。
      socket.on('play:update', (state) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        const room = roomInfo && this.rooms.get(roomInfo.roomId);
        if (!roomInfo || !this.canControl(roomInfo, room)) return;

        // 猫影适配：播放状态先做白名单清洗再转发，
        // 同时不再逐条打印 state（房主每 5 秒上报一次，会把日志刷满）。
        const clean = this.cleanPlayState(state);
        if (!clean) return;
        // 房间可能已经被回收（最后一个成员离开后 30 秒删除），
        // 而 socketToRoom 里可能还留着映射，这里必须挡一下再写 currentState。
        if (!room) return;

        room.currentState = clean;
        this.rooms.set(roomInfo.roomId, room);
        socket.to(roomInfo.roomId).emit('play:update', clean);
      });

      // 播放进度跳转
      socket.on('play:seek', (currentTime) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        const room = roomInfo && this.rooms.get(roomInfo.roomId);
        if (!roomInfo || !this.canControl(roomInfo, room)) return;

        const time = Number(currentTime);
        if (!Number.isFinite(time) || time < 0 || time > MAX_PLAY_SECONDS) return;
        this.updatePlayback(room, { currentTime: time });
        socket.to(roomInfo.roomId).emit('play:seek', time);
        if (room.currentState?.type === 'play') this.io.to(roomInfo.roomId).emit('play:update', room.currentState);
      });

      // 播放
      socket.on('play:play', () => {
        const roomInfo = this.socketToRoom.get(socket.id);
        const room = roomInfo && this.rooms.get(roomInfo.roomId);
        if (!roomInfo || !this.canControl(roomInfo, room)) return;
        this.updatePlayback(room, { isPlaying: true });
        socket.to(roomInfo.roomId).emit('play:play');
        if (room.currentState?.type === 'play') this.io.to(roomInfo.roomId).emit('play:update', room.currentState);
      });

      // 暂停
      socket.on('play:pause', () => {
        const roomInfo = this.socketToRoom.get(socket.id);
        const room = roomInfo && this.rooms.get(roomInfo.roomId);
        if (!roomInfo || !this.canControl(roomInfo, room)) return;
        this.updatePlayback(room, { isPlaying: false });
        socket.to(roomInfo.roomId).emit('play:pause');
        if (room.currentState?.type === 'play') this.io.to(roomInfo.roomId).emit('play:update', room.currentState);
      });

      // 切换视频/集数
      socket.on('play:change', (state) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        const room = roomInfo && this.rooms.get(roomInfo.roomId);
        if (!roomInfo || !this.canControl(roomInfo, room)) return;

        const clean = this.cleanPlayState(state);
        if (!clean) return;
        if (!room) return;

        room.currentState = clean;
        this.rooms.set(roomInfo.roomId, room);
        socket.to(roomInfo.roomId).emit('play:change', clean);
      });

      // 房主离开播放页面（SPA 导航，连接仍保持）：通知房员暂停并提示，
      // 房主回到播放页后周期广播会自动恢复同步（不清除 currentState，房员重进播放页仍可跳转回房主视频）
      socket.on('play:owner-leave', () => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo || !roomInfo.isOwner) return;

        console.log(`[WatchRoom] Owner left play page, notifying room ${roomInfo.roomId}`);
        socket.to(roomInfo.roomId).emit('play:owner-left');
      });

      // 切换直播频道
      socket.on('live:change', (state) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo || !roomInfo.isOwner) return;

        const room = this.rooms.get(roomInfo.roomId);
        if (room) {
          room.currentState = state;
          this.rooms.set(roomInfo.roomId, room);
          socket.to(roomInfo.roomId).emit('live:change', state);
        }
      });

      socket.on('music:change', (state) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo || !roomInfo.isOwner) return;

        const room = this.rooms.get(roomInfo.roomId);
        if (room?.roomType === 'music') {
          room.currentState = state;
          this.rooms.set(roomInfo.roomId, room);
          socket.to(roomInfo.roomId).emit('music:change', state);
        }
      });

      socket.on('music:update', (state) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo || !roomInfo.isOwner) return;

        const room = this.rooms.get(roomInfo.roomId);
        if (room?.roomType === 'music') {
          room.currentState = state;
          this.rooms.set(roomInfo.roomId, room);
          socket.to(roomInfo.roomId).emit('music:update', state);
        }
      });

      socket.on('music:queue', (state) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo || !roomInfo.isOwner) return;

        const room = this.rooms.get(roomInfo.roomId);
        if (room?.roomType === 'music') {
          room.currentState = state;
          this.rooms.set(roomInfo.roomId, room);
          socket.to(roomInfo.roomId).emit('music:queue', state);
        }
      });

      socket.on('music:play', (state) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo || !roomInfo.isOwner) return;

        const room = this.rooms.get(roomInfo.roomId);
        if (room?.roomType === 'music') {
          room.currentState = { ...state, isPlaying: true };
          this.rooms.set(roomInfo.roomId, room);
          socket.to(roomInfo.roomId).emit('music:play', state);
        }
      });

      socket.on('music:pause', (state) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo || !roomInfo.isOwner) return;

        const room = this.rooms.get(roomInfo.roomId);
        if (room?.roomType === 'music') {
          room.currentState = { ...state, isPlaying: false };
          this.rooms.set(roomInfo.roomId, room);
          socket.to(roomInfo.roomId).emit('music:pause', state);
        }
      });

      socket.on('music:seek', (state) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo || !roomInfo.isOwner) return;

        const room = this.rooms.get(roomInfo.roomId);
        if (room?.roomType === 'music') {
          room.currentState = { ...state };
          this.rooms.set(roomInfo.roomId, room);
          socket.to(roomInfo.roomId).emit('music:seek', state);
        }
      });

      socket.on('screen:helper-register', (data, callback) => {
        if (!data || typeof data !== 'object' || typeof callback !== 'function') return;
        try {
          const room = this.rooms.get(data.roomId);
          if (!room) {
            callback({ success: false, error: '房间不存在' });
            return;
          }

          if (room.ownerToken !== data.ownerToken) {
            callback({ success: false, error: '房主身份验证失败' });
            return;
          }

          const oldHelperSocketId = this.screenHelpers.get(data.roomId);
          if (oldHelperSocketId && oldHelperSocketId !== socket.id) {
            this.helperToRoom.delete(oldHelperSocketId);
          }

          this.screenHelpers.set(data.roomId, socket.id);
          this.helperToRoom.set(socket.id, data.roomId);
          callback({ success: true });
        } catch (error) {
          console.error('[WatchRoom] Error registering screen helper:', error);
          callback({ success: false, error: '注册共享控制窗口失败' });
        }
      });

      // 开始屏幕共享
      socket.on('screen:start', (state) => {
        if (!state || state.type !== 'screen' || !['idle', 'sharing'].includes(state.status)) return;
        state = { type: 'screen', status: state.status, ownerName: socket.data.account, hasAudio: state.hasAudio === true, startedAt: Date.now() };
        const roomInfo = this.socketToRoom.get(socket.id);
        const helperRoomId = this.helperToRoom.get(socket.id);
        const roomId = roomInfo?.roomId || helperRoomId;
        if (!roomId) return;
        if (helperRoomId && this.screenHelpers.get(helperRoomId) !== socket.id) return;
        if (roomInfo && !roomInfo.isOwner) return;

        const room = this.rooms.get(roomId);
        if (room) {
          room.currentState = state;
          this.rooms.set(roomId, room);
          this.io.to(roomId).emit('screen:start', state);
        }
      });

      // 停止屏幕共享
      socket.on('screen:stop', () => {
        const roomInfo = this.socketToRoom.get(socket.id);
        const helperRoomId = this.helperToRoom.get(socket.id);
        const roomId = roomInfo?.roomId || helperRoomId;
        if (!roomId) return;
        if (helperRoomId && this.screenHelpers.get(helperRoomId) !== socket.id) return;
        if (roomInfo && !roomInfo.isOwner) return;

        const room = this.rooms.get(roomId);
        if (room) {
          room.currentState = null;
          this.rooms.set(roomId, room);
          this.io.to(roomId).emit('screen:stop');
        }
      });

      socket.on('screen:viewer-ready', () => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo) return;

        const room = this.rooms.get(roomInfo.roomId);
        if (!room || roomInfo.isOwner || room.currentState?.type !== 'screen') return;

        const targetSocketId = this.screenHelpers.get(roomInfo.roomId) || room.ownerId;
        this.io.to(targetSocketId).emit('screen:viewer-ready', {
          userId: socket.id,
        });
      });

      // 屏幕共享 WebRTC 信令
      socket.on('screen:offer', (data) => {
        this.relaySignal(socket, 'screen:offer', data, 'offer', true);
      });

      socket.on('screen:answer', (data) => {
        this.relaySignal(socket, 'screen:answer', data, 'answer', true);
      });

      socket.on('screen:ice', (data) => {
        this.relaySignal(socket, 'screen:ice', data, 'candidate', true);
      });

      // 聊天消息
      socket.on('chat:message', (data) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo || !data || typeof data !== 'object') return;

        // 猫影适配：长度与类型先校验，避免超大 payload 被广播给整个房间。
        const content = this.cleanText(data.content, MAX_CHAT_LENGTH, 1);
        if (!content) return;

        const message = {
          id: this.generateMessageId(),
          userId: roomInfo.userId,
          userName: roomInfo.userName,
          content,
          type: data.type === 'emoji' ? 'emoji' : 'text',
          timestamp: Date.now(),
        };

        this.io.to(roomInfo.roomId).emit('chat:message', message);
      });

      // WebRTC 信令
      socket.on('voice:offer', (data) => {
        this.relaySignal(socket, 'voice:offer', data, 'offer', false);
      });

      socket.on('voice:answer', (data) => {
        this.relaySignal(socket, 'voice:answer', data, 'answer', false);
      });

      socket.on('voice:ice', (data) => {
        this.relaySignal(socket, 'voice:ice', data, 'candidate', false);
      });

      // 语音聊天 - 服务器中转音频数据
      socket.on('voice:audio-chunk', (data) => {
        if (process.env.WATCH_ROOM_VOICE_RELAY === 'false' || !data) return;
        const audio = data.audioData;
        if (!(Buffer.isBuffer(audio) || Array.isArray(audio)) || audio.length < 2 || audio.length > 2048 || audio.length % 2 !== 0) return;
        if (Array.isArray(audio) && !audio.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) return;
        if (data.sampleRate !== 16000) return;
        const roomInfo = this.socketToRoom.get(socket.id);
        if (!roomInfo) return;

        // 将音频数据转发给房间内的其他成员
        // Audio has no value when late: do not queue frames behind a slow receiver.
        socket.to(roomInfo.roomId).volatile.emit('voice:audio-chunk', {
          userId: socket.id,
          audioData: Buffer.from(audio),
          sampleRate: 16000,
        });
      });

      // 猫影适配：原实现只有服务端的 state:cleared 广播，缺少客户端 state:clear 的处理，
      // 因此播放页的「清除房间播放状态」一直是个空操作。
      socket.on('state:clear', (callback) => {
        const roomInfo = this.socketToRoom.get(socket.id);
        const respond =
          typeof callback === 'function' ? callback : () => undefined;
        const room = roomInfo && this.rooms.get(roomInfo.roomId);
        // 猫影适配：清除播放状态也属于播放控制，因此房主与被授权的成员都可以做。
        if (!roomInfo || !this.canControl(roomInfo, room)) {
          respond({ success: false, error: '只有房主或已授权的成员可以清除播放状态' });
          return;
        }
        if (room) {
          room.currentState = null;
          this.rooms.set(roomInfo.roomId, room);
          this.io.to(roomInfo.roomId).emit('state:cleared');
        }
        respond({ success: true });
      });

      // 心跳
      socket.on('heartbeat', () => {
        const roomInfo = this.socketToRoom.get(socket.id);

        // 如果用户在房间中，更新心跳时间
        if (roomInfo) {
          const roomMembers = this.members.get(roomInfo.roomId);
          const member = roomMembers?.get(roomInfo.userId);
          if (member) {
            member.lastHeartbeat = Date.now();
            roomMembers?.set(roomInfo.userId, member);
          }

          if (roomInfo.isOwner) {
            const room = this.rooms.get(roomInfo.roomId);
            if (room) {
              room.lastOwnerHeartbeat = Date.now();
              this.rooms.set(roomInfo.roomId, room);
            }
          }
        }

        // 无论是否在房间中，都响应心跳包（pong）
        socket.emit('heartbeat:pong', { timestamp: Date.now() });
      });

      // 断开连接
      socket.on('disconnect', () => {
        console.log(`[WatchRoom] Client disconnected: ${socket.id}`);
        const helperRoomId = this.helperToRoom.get(socket.id);
        if (helperRoomId) {
          this.helperToRoom.delete(socket.id);
          if (this.screenHelpers.get(helperRoomId) === socket.id) {
            this.screenHelpers.delete(helperRoomId);
            const room = this.rooms.get(helperRoomId);
            if (room && room.currentState?.type === 'screen') {
              room.currentState = null;
              this.rooms.set(helperRoomId, room);
              this.io.to(helperRoomId).emit('screen:stop');
            }
          }
        }
        this.handleLeaveRoom(socket, false);
      });
    });
  }

  handleLeaveRoom(socket, isExplicitLeave = false) {
    this.relaySpeakers.delete(socket.id);
    const roomInfo = this.socketToRoom.get(socket.id);
    if (!roomInfo) return;

    const { roomId, userId, isOwner } = roomInfo;
    const room = this.rooms.get(roomId);
    const roomMembers = this.members.get(roomId);

    if (roomMembers) {
      roomMembers.delete(userId);

      if (room) {
        room.memberCount = roomMembers.size;
        this.rooms.set(roomId, room);
      }

      socket.to(roomId).emit('room:member-left', userId);

      // 猫影适配：成员离开后立刻回收他的播放控制权，
      // 否则账号会长期留在 controllers 里，下次进房自动可控。
      const leavingAccount = roomInfo.account;
      if (
        room &&
        leavingAccount &&
        room.controllers &&
        room.controllers.delete(leavingAccount)
      ) {
        this.rooms.set(roomId, room);
        this.io.to(roomId).emit('room:control-changed', {
          controllers: Array.from(room.controllers),
          members: this.publicMembers(roomId, room),
        });
      }

      // 房主主动离开（room:leave）：立即解散房间并踢出所有成员
      // 房主断线（disconnect/刷新/网络闪断）：保留房间等待重连，由清理定时器兜底删除
      if (isOwner && isExplicitLeave) {
        console.log(`[WatchRoom] Owner actively left room ${roomId}, disbanding room`);

        // 通知所有成员房间被解散
        socket.to(roomId).emit('room:deleted', { reason: 'owner_left' });

        // 统一清理映射和 Socket.IO 订阅；不要先删映射，否则无法找到房员的订阅。
        // 立即删除房间（跳过通知，因为上面已经发送了）
        this.deleteRoom(roomId, true);

        // 清除可能存在的删除定时器
        if (this.roomDeletionTimers.has(roomId)) {
          clearTimeout(this.roomDeletionTimers.get(roomId));
          this.roomDeletionTimers.delete(roomId);
        }
      } else {
        if (isOwner) {
          console.log(`[WatchRoom] Owner disconnected from room ${roomId}, waiting for reconnect`);
        }

        // 普通成员离开，或房主断线：房间为空时延迟删除
        if (roomMembers.size === 0) {
          console.log(`[WatchRoom] Room ${roomId} is now empty, will delete in 30 seconds if no one rejoins`);

          const deletionTimer = setTimeout(() => {
            // 再次检查房间是否仍然为空
            const currentRoomMembers = this.members.get(roomId);
            if (currentRoomMembers && currentRoomMembers.size === 0) {
              console.log(`[WatchRoom] Room ${roomId} deletion timer expired, deleting room`);
              this.deleteRoom(roomId);
              this.roomDeletionTimers.delete(roomId);
            }
          }, 30000); // 30秒后删除

          this.roomDeletionTimers.set(roomId, deletionTimer);
        }
      }
    }

    socket.leave(roomId);
    this.socketToRoom.delete(socket.id);
  }

  deleteRoom(roomId, skipNotify = false) {
    console.log(`[WatchRoom] Deleting room ${roomId}`);

    // 如果不跳过通知，则发送 room:deleted 事件
    if (!skipNotify) {
      this.io.to(roomId).emit('room:deleted');
    }

    this.rooms.delete(roomId);
    this.members.delete(roomId);
    for (const [id, info] of this.socketToRoom) if (info.roomId === roomId) {
      this.relaySpeakers.delete(id);
      this.socketToRoom.delete(id);
      this.io.sockets.sockets.get(id)?.leave(roomId);
    }
    if (this.roomDeletionTimers.has(roomId)) {
      clearTimeout(this.roomDeletionTimers.get(roomId));
      this.roomDeletionTimers.delete(roomId);
    }
    const helperSocketId = this.screenHelpers.get(roomId);
    if (helperSocketId) {
      this.helperToRoom.delete(helperSocketId);
      this.screenHelpers.delete(roomId);
    }
  }

  startCleanupTimer() {
    this.cleanupInterval = setInterval(() => {
      const now = Date.now();
      // Lobby-only and failed-join sockets should not live forever.
      for (const socket of this.io.sockets.sockets.values()) {
        if ((socket.conn?.writeBuffer?.length || 0) > 64) { socket.disconnect(true); continue; }
        if (!this.socketToRoom.has(socket.id) && !this.helperToRoom.has(socket.id) && now - (socket.data.lastRoomActivity || socket.handshake.issued) > 120000) socket.disconnect(true);
      }
      const deleteTimeout = 5 * 60 * 1000; // 5分钟 - 删除房间
      const clearStateTimeout = 60 * 1000; // 配合 15 秒心跳，留出四次容错窗口

      for (const [roomId, room] of this.rooms.entries()) {
        const timeSinceHeartbeat = now - room.lastOwnerHeartbeat;

        // 如果房主心跳超过60秒，清除播放状态
        if (timeSinceHeartbeat > clearStateTimeout && room.currentState !== null) {
          console.log(`[WatchRoom] Room ${roomId} owner inactive for 60s, clearing play state`);
          room.currentState = null;
          this.rooms.set(roomId, room);
          // 通知房间内所有成员状态已清除
          this.io.to(roomId).emit('state:cleared');
        }

        // 检查房主是否超时5分钟 - 删除房间
        if (timeSinceHeartbeat > deleteTimeout) {
          console.log(`[WatchRoom] Room ${roomId} owner timeout, deleting...`);
          this.deleteRoom(roomId);
        }
      }
    }, 10000); // 每10秒检查一次，确保更及时的清理
  }

  generateRoomId() {
    let id;
    do { id = randomBytes(5).toString('hex').toUpperCase(); } while (this.rooms.has(id));
    return id;
  }

  // 猫影适配：房主凭证使用密码学安全随机值，替代原先复用 6 位房间号的做法。
  generateSecret() {
    return randomBytes(24).toString('hex');
  }

  generateMessageId() {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }

  destroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    // 清理所有房间删除定时器
    for (const timer of this.roomDeletionTimers.values()) {
      clearTimeout(timer);
    }
    this.roomDeletionTimers.clear();
  }
}


module.exports = { WatchRoomServer };
