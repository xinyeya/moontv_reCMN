# TV 版下载页部署

页面地址：`http://tv.xinyehome.top/tv`。页面和 TV 安装包允许游客访问，账号登录在安装后的客户端进行。原手机 App 下载入口与 `/app/maoying.apk` 不变，导航增加独立的「TV版」入口。

本次同时统一了网站默认名称、邀请分享所用站点名称、浏览器分享信息和 PWA 名称为「猫影」。开源说明与链接保留。无需修改服务器原有 `SITE_NAME=maoying` 或旧的 `MoonTV` 默认值，代码会归一化；其他自定义名称继续保留。

## 本次文件

- 下载页：`source/src/app/tv/`。
- 公共文件：`source/public/app/tv/`，包括正式 APK、无后缀副本、二维码和版本/校验值。
- 同步脚本：`scripts/update-tv-download.ps1`。
- 下载入口：`source/src/components/AppDownloadButton.tsx`，原版和增强版、电脑和手机头部均使用它。
- middleware 只给 `/tv` 增加游客访问例外；APK 延用既有 `/app` 公共文件规则。下载安装不需要账号，不改变影视和管理接口的认证要求。

## 本机打包

TV 新版本先在 `D:\xinye\AI\Docker\MaoyingTV` 运行 `build-release.bat`，然后在 PowerShell 执行：

```powershell
cd D:\xinye\AI\moontv
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\update-tv-download.ps1
.\build-docker.ps1
```

同步脚本只复制正式 APK，不会复制签名文件和密码。下载页读取 `release.json` 显示版本、大小和 SHA256。页面二维码指向固定的 `http://tv.xinyehome.top/tv`，若以后换域名或路径，应同步重新生成 `download-qr.svg`。

## 服务器更新

保持既有镜像更新方式，将本机新生成的 `maoying.tar` 上传到 `/www/docker/moontv/maoying.tar`，然后执行：

```bash
cd /www/docker/moontv
docker load -i maoying.tar
docker compose up -d --no-build --force-recreate --no-deps moontv
docker compose logs --tail=50 moontv
```

这会短暂重启网站；不覆盖服务器 `.env`，不重建 Redis，不清理账号数据。

## 上线检查

在未登录的浏览器访问 `/tv`，应显示下载页而不是跳转到登录。手机和电脑都应看到新导航入口。扫描二维码应打开同一下载页。

```bash
curl -I http://tv.xinyehome.top/tv
curl -I http://tv.xinyehome.top/app/tv/maoying-tv.apk
curl -I http://tv.xinyehome.top/app/tv/download-qr.svg
```

下载按钮应返回 APK，而不是登录页或 404。对下载的 APK 计算 SHA256，与页面及 `/app/tv/SHA256.txt` 一致。首次由测试签名切换到正式版需先卸载测试版。

安装说明参考 [当贝推送教程](https://club.dangbei.com/2596.html) 和 [海信文件投屏教程](https://www.dangbei.com/haixin.html)，入口和权限仍以朋友家的电视实际显示为准。
