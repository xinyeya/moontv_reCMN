#!/usr/bin/env node

// 猫影适配：本地开发用的自定义服务器。
// Next.js 的 `next dev` 不暴露底层 http.Server，无法挂载观影室的 Socket.IO，
// 因此开发环境也需要通过这个入口启动，才能在本地测试观影室。
// 用法：pnpm dev（见 package.json 的 dev 脚本）。
/* eslint-disable no-console,@typescript-eslint/no-var-requires */
const { attachShutdown, createWatchServer } = require('./watch-server.cjs');

// 必须在加载 next.config.js 之前固定为 development，
// 否则 next-pwa 的 disable 判断会失效（它按 NODE_ENV 决定是否注册 Service Worker）。
process.env.NODE_ENV = 'development';

const hostname = process.env.HOSTNAME || '0.0.0.0';
const port = parseInt(process.env.PORT || '3000', 10);

createWatchServer({ dev: true, hostname, port })
  .then(({ server, io, watchRoomServer }) => {
    server
      .once('error', (error) => {
        console.error(error);
        process.exit(1);
      })
      .listen(port, hostname, () => {
        console.log(`> 猫影开发服务器已就绪：http://${hostname}:${port}`);
        if (io) {
          console.log(
            `> 观影室 Socket.IO 已就绪：ws://${hostname}:${port}/socket.io`
          );
        }
      });

    attachShutdown(server, io, watchRoomServer);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
