# ---- 第 1 阶段：安装依赖 ----
FROM node:20-alpine AS deps

# 启用 corepack 并激活 pnpm（Node20 默认提供 corepack）
RUN corepack enable && corepack prepare pnpm@10.14.0 --activate

WORKDIR /app

# 仅复制依赖清单，提高构建缓存利用率
COPY package.json pnpm-lock.yaml ./

# 安装所有依赖（含 devDependencies，后续会裁剪）
RUN NODE_OPTIONS=--max-old-space-size=384 pnpm install --frozen-lockfile --ignore-scripts --network-concurrency=8 --child-concurrency=1

# ---- 第 2 阶段：构建项目 ----
FROM node:20-alpine AS builder
RUN corepack enable && corepack prepare pnpm@10.14.0 --activate
WORKDIR /app

# 复制依赖
COPY --from=deps /app/node_modules ./node_modules
# 复制全部源代码
COPY . .

# 使用源代码中的路由运行环境，并在容器中读取动态配置。
ENV DOCKER_ENV=true
ENV NODE_OPTIONS=--max-old-space-size=512
ARG NEXT_PUBLIC_STORAGE_TYPE=redis
ARG NEXT_PUBLIC_ENABLE_REGISTER=true
ARG NEXT_PUBLIC_REQUIRE_LOGIN=true
ENV NEXT_PUBLIC_STORAGE_TYPE=${NEXT_PUBLIC_STORAGE_TYPE}
ENV NEXT_PUBLIC_ENABLE_REGISTER=${NEXT_PUBLIC_ENABLE_REGISTER}
ENV NEXT_PUBLIC_REQUIRE_LOGIN=${NEXT_PUBLIC_REQUIRE_LOGIN}
ENV REDIS_URL=redis://127.0.0.1:6379

# 生成生产构建
RUN pnpm run build

# ---- 第 3 阶段：观影室 Socket.IO 运行时依赖 ----
# Next.js 的 output: 'standalone' 只追踪 Next 应用自身的 import 依赖图，
# 而 socket.io 服务端只被自定义入口 watch-server.cjs 引用，不在追踪范围内，
# 因此 .next/standalone/node_modules 里没有 socket.io。
# 这里单独装一份扁平的（非 pnpm 软链接）node_modules，稍后合并进运行时镜像。
FROM node:20-alpine AS socketio

WORKDIR /ws
# 写一个最小 package.json，避免 npm 在空目录里安装时的歧义行为；
# 这里的 package.json 与 lock 都不会进运行时镜像，只有 node_modules 会被合并。
RUN echo '{"name":"watch-room-deps","private":true}' > package.json \
  && npm install socket.io@4.8.1

# ---- 第 4 阶段：生成运行时镜像 ----
FROM node:20-alpine AS runner

# 创建非 root 用户
RUN addgroup -g 1001 -S nodejs && adduser -u 1001 -S nextjs -G nodejs

WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV DOCKER_ENV=true
# 限制 Node 堆上限：目标服务器只有 1.8G 内存，还要同时跑 Redis、Docker 与 nginx。
# 不设上限时 Node 可能一路把系统可用内存吃光，连带把 Redis 一起拖死；
# 设了上限，最坏情况只影响这个容器，宿主机上其它服务还能活着。
ENV NODE_OPTIONS=--max-old-space-size=384

# 从构建器中复制 standalone 输出
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
# 从构建器中复制 scripts 目录
COPY --from=builder --chown=nextjs:nodejs /app/scripts ./scripts
# 从构建器中复制 start.js
COPY --from=builder --chown=nextjs:nodejs /app/start.js ./start.js
# 从构建器中复制自定义服务器（Next + 观影室 Socket.IO 共用同一端口）
COPY --from=builder --chown=nextjs:nodejs /app/watch-server.cjs ./watch-server.cjs
# 合并观影室的 Socket.IO 运行时依赖。COPY 目录是「合并」语义，
# 只会新增 socket.io 及其依赖，不会覆盖 standalone 已有的 Next 依赖。
COPY --from=socketio --chown=nextjs:nodejs /ws/node_modules ./node_modules
# 从构建器中复制 public 和 .next/static 目录
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/config.json ./config.json
COPY --from=builder --chown=nextjs:nodejs /app/config/danmaku-auth.json ./config/danmaku-auth.json
# 观影室迁移自 MoonTVPlus（CC BY-NC-SA 4.0），署名与许可证随镜像一起分发
COPY --from=builder --chown=nextjs:nodejs /app/THIRD_PARTY_NOTICES.md ./THIRD_PARTY_NOTICES.md
COPY --from=builder --chown=nextjs:nodejs /app/licenses ./licenses

# 切换到非特权用户
USER nextjs

EXPOSE 3000

# 使用自定义启动脚本，先预加载配置再启动服务器
CMD ["node", "start.js"] 
