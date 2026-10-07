# MoonTV 内置动漫接口

修改已迁入原目录 D:\xinye\AI\moontv，保留原页面，原每日放送的 api.bgm.tv 请求改为 MoonTV 服务端樱花周表接口。封面、简介来自樱花，抓取播放源接入原搜索、选集和换源流程。没有 AniBridge 页面，不需要启动 AniBridge 服务。

## Docker 启动

```powershell
cd D:\xinye\AI\moontv
docker compose up -d --build
```

访问 http://localhost:3200/enhanced，沿用原来的 Docker 配置、账号和 Redis 数据。

本次仅迁入文件，没有运行测试、构建、启动、提交或合并 Git 分支。原文件副本保存在 D:\xinye\AI\Docker\AniBridge\.inspection\moontv-before-native-api，可通过 SourceTree 查看未提交差异。

## 部署操作

本机打包、服务器更新、启动和停止、弹幕配置统一见 [部署与更新](../部署与更新.md)。镜像名为 `maoying:latest`，上传文件为 `maoying.tar`。
