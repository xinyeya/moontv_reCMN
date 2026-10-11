# MoonTVPlus 观影室

## 外挂字幕依赖

增强版本地字幕采用 JASSUB 1.8.8（https://github.com/ThaUnknown/jassub）与
libbitsub 1.12.1（https://github.com/altqx/libbitsub）。渲染器静态文件由
`scripts/prepare-subtitle-assets.cjs` 从固定版本的 npm 包复制；随包的版权和
许可证文件一同复制到 `public/assets/subtitles`，并随 Docker 镜像分发。
Noto Sans CJK 字体来自本地 MoonTVPlus 的未修改字体资源，按 SIL OFL 1.1 分发，
许可证位于 `public/assets/subtitles/jassub/Noto-LICENSE.txt`，上游为
https://github.com/notofonts/noto-cjk 。本次字幕控制与设置代码为猫影新增实现。

## 观影室来源

本项目「观影室」迁移自用户提供的 `MoonTVPlus-main` 源码：服务端房间事件与生命周期、
类型定义、Socket.IO 客户端连接管理、语音 Hook、屏幕共享 Hook，以及房间大厅、屏幕共享页
和全局聊天悬浮窗。原项目贡献者保留其版权；其许可证为 CC BY-NC-SA 4.0，
完整文本见 `licenses/MoonTVPlus-LICENSE.txt`。

迁移范围：**同步观影、文字聊天、语音通话、屏幕共享**。
**未迁移音乐「一起听」与直播同步**——服务端仍保留对应事件处理（无害，未被前端调用），
但界面不提供入口。

## 猫影适配改动

- **鉴权**：原项目内置服务器没有握手鉴权，任何匿名客户端都能建房、进房、拉取房间列表。
  现在 Socket.IO 握手必须携带 `/api/watch-room-auth` 用登录 Cookie 换取的 HMAC 票据，
  未登录在握手阶段即被拒绝；握手同时校验请求同源。
- **凭证隐藏**：原项目把 `password` 与 `ownerToken`（房主凭证）回传给所有客户端，
  等同于公开发放房间控制权。现在服务端统一裁剪字段，只有房主自己的响应里才有 `ownerToken`。
- **随机令牌**：房主凭证改用 `crypto.randomBytes(24)`，不再复用 6 位房间号。
- **输入校验**：房间名、描述、密码、用户名、聊天内容均有类型与长度校验；
  播放状态走白名单清洗；新增 8 人房员上限。
- **播放状态清理**：补上客户端 `state:clear` 的服务端处理（原实现缺失，该功能是空操作）。
- **双播放页兼容**：猫影有普通版 `/play` 与增强版 `/enhanced/play`，
  同步状态额外携带 `page` 字段，房员会被送到与房主相同的播放页。
- **构建与容器启动**：Next.js 的 `next start` 不暴露 `http.Server`，无法挂载 Socket.IO，
  因此改为自定义服务器（`watch-server.cjs`，由 `start.js` 生产启动、`dev-server.cjs` 开发启动），
  在同一端口同时提供页面与 WebSocket；运行镜像额外安装 `socket.io`。

这些改编文件沿用原许可证，保留此署名及许可说明。其余项目文件依各自原有许可。

## Anime4K 视频超分

`src/lib/anime4k.ts` 的 WebGPU 渲染器迁移并改编自用户提供的 MoonTVPlus 源码，沿用上述 CC BY-NC-SA 4.0 许可。新增共享播放器插件负责用户设置、资源清理和错误时恢复原画。

计算管线使用 `anime4k-webgpu` 1.0.0（Anime4KWebBoost/Anime4K-WebGPU），其 MIT 许可文本见 `licenses/Anime4K-WebGPU-LICENSE.txt`。GPU 超分完全在浏览器端执行，不包含服务端转码或视频代理兜底。
