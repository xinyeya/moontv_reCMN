// 猫影适配：把 Next 与观影室 Socket.IO 放在同一个 HTTP 服务器、同一个端口上。
// 生产环境由 start.js 调用（dev=false）；本地开发由 dev-server.cjs 调用（dev=true）。
//
// 之所以需要自定义服务器：Next.js 的 `next start` 不会暴露底层 http.Server，
// 无法在其上挂载 Socket.IO；而观影室依赖 WebSocket 长连接。
// 参考 MoonTVPlus 的实现，见 licenses/MoonTVPlus-LICENSE.txt 与 THIRD_PARTY_NOTICES.md。
/* eslint-disable no-console,@typescript-eslint/no-var-requires */
const { createHmac, timingSafeEqual } = require('crypto');
const http = require('http');
const path = require('path');

/** 观影室默认开启；显式设置 WATCH_ROOM_ENABLED=false，或改用外部服务器时关闭。 */
function isWatchRoomEnabled() {
  const serverType = process.env.WATCH_ROOM_SERVER_TYPE || 'internal';
  return process.env.WATCH_ROOM_ENABLED !== 'false' && serverType === 'internal';
}

/**
 * 校验 /api/watch-room-auth 用登录态换取的握手票据。
 * 票据形如 `<base64url(JSON({name, allowed, exp}))>.<HMAC-SHA256 hex>`，
 * 与 src/app/api/watch-room-auth/route.ts 的签发逻辑严格配对。
 */
function verifyTicket(token) {
  const secret = process.env.PASSWORD;
  if (!secret) return null;
  const [payload, signature] = String(token || '').split('.');
  if (!payload || !/^[a-f0-9]{64}$/.test(signature || '')) return null;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const supplied = Buffer.from(signature, 'hex');
  if (expected.length !== supplied.length) return null;
  if (!timingSafeEqual(expected, supplied)) return null;
  let auth;
  try {
    auth = JSON.parse(Buffer.from(payload, 'base64url').toString());
  } catch {
    return null;
  }
  if (!auth || typeof auth.name !== 'string') return null;
  if (
    typeof auth.exp !== 'number' ||
    auth.exp < Date.now() ||
    auth.exp > Date.now() + 360000
  ) {
    return null;
  }
  return auth;
}

/**
 * standalone 构建不会把 next.config.js 复制进镜像，构建期解析好的配置留在
 * <distDir>/required-server-files.json 里，生产环境需要显式交给 Next。
 */
function readStandaloneConfig(distDir) {
  const file = path.join(__dirname, distDir, 'required-server-files.json');
  try {
    const parsed = require(file);
    return parsed && parsed.config ? parsed.config : undefined;
  } catch {
    console.warn(
      `[start] 未找到 ${distDir}/required-server-files.json，将使用 Next 默认配置`
    );
    return undefined;
  }
}

/**
 * 创建并准备（但不监听）HTTP 服务器。
 * @returns {Promise<{ server: import('http').Server, io: any, watchRoomServer: any }>}
 */
async function createWatchServer({ dev, hostname, port }) {
  const distDir = process.env.NEXT_BUILD_DIR || '.next';
  const nextConfig = dev ? undefined : readStandaloneConfig(distDir);
  if (nextConfig) {
    process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(nextConfig);
  }

  const next = require('next');
  const app = next({
    dev,
    dir: __dirname,
    hostname,
    port,
    ...(nextConfig ? { conf: nextConfig } : {}),
  });
  await app.prepare();

  const server = http.createServer(app.getRequestHandler());
  const keepAliveTimeout = parseInt(process.env.KEEP_ALIVE_TIMEOUT, 10);
  if (Number.isFinite(keepAliveTimeout) && keepAliveTimeout >= 0) {
    server.keepAliveTimeout = keepAliveTimeout;
  }

  let io = null;
  let watchRoomServer = null;

  if (isWatchRoomEnabled()) {
    const { Server } = require('socket.io');
    const { WatchRoomServer } = require('./scripts/watch-room-server.cjs');

    io = new Server(server, {
      path: '/socket.io',
      maxHttpBufferSize: 24576,
      perMessageDeflate: false,
      connectTimeout: 10000,
      // 只接受与本服务同源的握手请求。
      allowRequest: (request, callback) => {
        const origin = request.headers.origin;
        try {
          callback(
            null,
            io.engine.clientsCount < 32 && (!origin || new URL(origin).host === request.headers.host)
          );
        } catch {
          callback(null, false);
        }
      },
    });

    // 猫影适配：MoonTVPlus 的内置服务器没有握手鉴权，任何匿名客户端都能
    // 建房、进房、拉取房间列表。这里要求携带登录票据，未登录在握手阶段即被拒绝。
    io.use((socket, done) => {
      if (io.sockets.sockets.size >= 32) { done(new Error('观影室连接已满，请稍后重试')); return; }
      const auth = verifyTicket(
        (socket.handshake.auth && socket.handshake.auth.token) || ''
      );
      if (!auth) {
        done(new Error('登录已失效，请重新登录猫影'));
        return;
      }
      socket.data.account = auth.name;
      socket.data.enhanced = auth.allowed === true;
      console.log(`[WatchRoom] Socket authenticated: ${auth.name}`);
      done();
    });

    watchRoomServer = new WatchRoomServer(io, {
      authorizeCreate: async socket => {
        const url = new URL(`/api/server-config?username=${encodeURIComponent(socket.data.account)}`, `http://127.0.0.1:${port}`);
        const response = await fetch(url, { headers: { 'x-maoying-internal-token': process.env.PASSWORD }, signal: AbortSignal.timeout(5000) });
        if (!response.ok) return false;
        const policy = await response.json();
        return policy.UserActive === true && policy.WatchRoomCreateAllowed === true;
      },
    });
    console.log('[WatchRoom] Socket.IO server initialized');
  } else {
    console.log(
      '[WatchRoom] disabled (WATCH_ROOM_ENABLED=false or WATCH_ROOM_SERVER_TYPE=external)'
    );
  }

  return { server, io, watchRoomServer };
}

/** 注册优雅关闭：先停观影室，再关 HTTP 服务器，最后兜底强制退出。 */
function attachShutdown(server, io, watchRoomServer) {
  const shutdown = (signal) => {
    console.log(`[Server] Received ${signal}, shutting down...`);
    try {
      if (watchRoomServer) watchRoomServer.destroy();
    } catch (error) {
      console.error('[WatchRoom] destroy failed:', error);
    }
    try {
      if (io) io.close();
    } catch (error) {
      console.error('[WatchRoom] io.close failed:', error);
    }
    server.close(() => process.exit(0));
    // 兜底：连接迟迟不释放时强制退出，避免容器停不下来。
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = { attachShutdown, createWatchServer, isWatchRoomEnabled, verifyTicket };
