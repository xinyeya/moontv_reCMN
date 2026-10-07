# MoonTV

当前部署使用 Docker Compose、Redis 和 `maoying:latest` 镜像。本地代码目录为 `D:\xinye\AI\moontv`，服务器目录为 `/www/docker/moontv`。

## 启动已经打包好的项目

```powershell
cd D:\xinye\AI\moontv
docker compose up -d --no-build
```

打开 [本地 MoonTV](http://localhost:3200/enhanced)。

## 打包更新服务器

```powershell
cd D:\xinye\AI\moontv
.\build-docker.ps1
```

将生成的 `maoying.tar` 上传到服务器 `/www/docker/moontv/`，服务器执行：

```bash
cd /www/docker/moontv
docker load -i maoying.tar
docker compose up -d --no-build --force-recreate --no-deps moontv
```

## 文档

- [部署与更新：启动、打包、服务器更新、弹幕配置、报错和回滚](docs/部署与更新.md)
- [内置动漫来源说明](docs/anime-sources/README.md)
- [AniBridge 开发规格](docs/anime-sources/AniBridge_DEV_SPEC.md)
- [历史部署说明（仅供参考）](docs/历史部署说明.md)

构建依赖未提交的 `source/config/danmaku-auth.json`。新电脑或新克隆目录需先恢复这份配置。配置和镜像中的 TOKEN 不应公开。
