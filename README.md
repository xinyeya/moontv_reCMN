# MoonTV 部署文档

本文档用于记录当前 MoonTV 项目的部署方式、目录结构、Docker 配置、豆瓣封面代理修改以及后续迁移服务器的方法。

---

## 1. 当前部署方案

项目采用：

- Docker
- Docker Compose
- Next.js
- localStorage 存储模式
- 外部访问端口：`3200`
- 容器内部端口：`3000`

当前暂未绑定域名，可直接通过：

```text
http://服务器公网IP:3200
```

访问。

后续绑定域名后，建议改为仅监听：

```text
127.0.0.1:3200
```

再通过 Nginx 反向代理访问。

---

## 2. 推荐服务器目录

建议统一放在：

```text
/www/docker/moontv/
```

目录结构：

```text
/www/docker/moontv/
├── .env
├── docker-compose.yml
└── source/
    ├── Dockerfile
    ├── package.json
    ├── pnpm-lock.yaml
    ├── next.config.js
    ├── public/
    ├── src/
    └── ...
```

其中 `source/` 就是项目源码。

不需要再额外在 `/www/wwwroot/` 存放一份源码。

---

## 3. 安装 Docker

服务器需要提前安装：

- Docker
- Docker Compose

检查：

```bash
docker --version
docker compose version
```

能够正常显示版本即可。

---

## 4. 上传源码

将项目源码上传到：

```text
/www/docker/moontv/source/
```

确保能够直接看到：

```text
/www/docker/moontv/source/Dockerfile
/www/docker/moontv/source/package.json
```

不要出现多套一层目录，例如：

```text
/www/docker/moontv/source/moontv-main/Dockerfile
```

如果有，应将里面的源码移动到 `source` 根目录。

---

## 5. 创建 .env

进入：

```text
/www/docker/moontv/
```

创建：

```text
.env
```

内容：

```env
MOONTV_PASSWORD=修改成自己的登录密码
SITE_NAME=MoonTV
```

例如：

```env
MOONTV_PASSWORD=moon123456
SITE_NAME=MoonTV
```

注意：

`.env` 包含密码，不建议提交到 Git 仓库。

建议在 `.gitignore` 中加入：

```gitignore
.env
```

---

## 6. Docker Compose 配置

创建：

```text
/www/docker/moontv/docker-compose.yml
```

当前没有域名、需要通过公网 IP 测试时：

```yaml
services:
  moontv:
    build:
      context: ./source

    container_name: moontv

    restart: unless-stopped

    ports:
      - "3200:3000"

    environment:
      PASSWORD: ${MOONTV_PASSWORD}
      SITE_NAME: ${SITE_NAME}
      NEXT_PUBLIC_STORAGE_TYPE: localstorage
```

注意：

不要再添加：

```yaml
NEXT_PUBLIC_IMAGE_PROXY: "https://i0.wp.com"
```

该配置与当前源码的图片代理逻辑不兼容，会生成错误地址，例如：

```text
https://i0.wp.comhttps%3A%2F%2Fimg9.doubanio.com...
```

---

## 7. 第一次构建

进入项目目录：

```bash
cd /www/docker/moontv
```

执行：

```bash
docker compose up -d --build
```

第一次构建时间可能比较长，因为需要：

```text
安装依赖
↓
Next.js 编译
↓
PWA 编译
↓
生成 production 镜像
↓
启动容器
```

构建结束后查看：

```bash
docker compose ps
```

正常情况下能够看到：

```text
moontv
3200 -> 3000
```

---

## 8. 检查服务

服务器内部测试：

```bash
curl http://127.0.0.1:3200
```

如果返回：

```text
/login?redirect=%2F
```

说明 MoonTV 已经成功启动。

这是正常现象，代表首页自动跳转到了登录页面。

---

## 9. 开放 3200 端口

如果暂时没有域名，并且需要从自己的电脑访问：

需要在：

- 阿里云安全组
- 宝塔防火墙

放行：

```text
TCP 3200
```

然后浏览器访问：

```text
http://服务器公网IP:3200
```

登录密码就是 `.env` 中设置的：

```env
MOONTV_PASSWORD
```

---

## 10. 豆瓣封面代理修改

原版 MoonTV 首页、电影、电视剧、综艺等推荐页会读取豆瓣封面。

豆瓣图片存在防盗链，因此浏览器直接请求：

```text
https://img*.doubanio.com/...
```

可能无法正常显示。

当前项目已经增加自己的豆瓣图片代理。

### 10.1 豆瓣图片代理接口

文件：

```text
src/app/api/douban-image/route.ts
```

作用：

```text
浏览器
↓
MoonTV /api/douban-image
↓
MoonTV 服务器请求豆瓣
↓
携带 Referer: https://movie.douban.com/
↓
豆瓣返回图片
↓
MoonTV 返回给浏览器
```

该接口仅允许代理：

```text
doubanio.com
*.doubanio.com
```

防止接口成为任意网址代理。

注意文件扩展名必须是：

```text
route.ts
```

不能错误创建成：

```text
route.js
```

因为代码中使用了 TypeScript 类型。

### 10.2 图片 URL 处理

文件：

```text
src/lib/utils.ts
```

其中：

```text
processImageUrl()
```

已修改为：

```text
如果是 doubanio.com 图片
↓
自动转换为 /api/douban-image

如果不是豆瓣图片
↓
继续按照原来的图片逻辑处理
```

因此搜索结果、资源站封面等原本正常的图片不会受到影响。

---

## 11. next.config.js 注意事项

不需要额外添加：

```js
Referrer-Policy: no-referrer
```

类似：

```js
async headers() {
  return [
    {
      source: '/:path*',
      headers: [
        {
          key: 'Referrer-Policy',
          value: 'no-referrer',
        },
      ],
    },
  ];
},
```

这段应保持删除状态。

豆瓣图片现在已经由服务器代理处理，不再依赖浏览器 Referer。

---

## 12. 什么情况下需要重新 build

不是每次修改都需要：

```bash
docker compose up -d --build
```

### 修改源码时需要 build

包括：

- `src/`
- `next.config.js`
- `Dockerfile`
- `package.json`
- 页面代码
- CSS
- JS / TS
- API Route

执行：

```bash
docker compose up -d --build
```

### 只修改 Docker Compose 时

比如：

- 端口
- 环境变量
- restart 配置

通常执行：

```bash
docker compose up -d
```

即可。

### 只是重启 MoonTV

执行：

```bash
docker compose restart
```

即可。

不需要重新打包。

---

## 13. 常用命令

进入目录：

```bash
cd /www/docker/moontv
```

### 查看状态

```bash
docker compose ps
```

### 查看日志

```bash
docker compose logs --tail=100
```

实时日志：

```bash
docker compose logs -f
```

退出实时日志：

```text
Ctrl + C
```

不会关闭容器。

### 重启

```bash
docker compose restart
```

### 停止

```bash
docker compose stop
```

### 启动

```bash
docker compose start
```

### 停止并删除容器

```bash
docker compose down
```

不会删除源码。

### 修改源码后重新构建

```bash
docker compose up -d --build
```

---

## 14. 后续绑定域名

以后有域名以后，建议修改：

```yaml
ports:
  - "3200:3000"
```

为：

```yaml
ports:
  - "127.0.0.1:3200:3000"
```

然后：

```bash
docker compose up -d
```

此时 `3200` 将不再直接暴露到公网。

---

## 15. 宝塔 Nginx 反向代理

假设域名：

```text
movie.example.com
```

宝塔创建网站后，添加反向代理：

```text
http://127.0.0.1:3200
```

Nginx 配置大致如下：

```nginx
location / {
    proxy_pass http://127.0.0.1:3200;

    proxy_http_version 1.1;

    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

然后通过宝塔申请 Let's Encrypt 免费 SSL。

最终访问：

```text
https://movie.example.com
```

---

## 16. localStorage 模式说明

当前使用：

```env
NEXT_PUBLIC_STORAGE_TYPE=localstorage
```

因此：

- 收藏
- 播放记录
- 部分用户设置

主要保存在浏览器本地。

优点：

- 部署简单
- 不需要 Redis
- 不需要 MySQL
- 不需要 MongoDB
- 服务器迁移方便

缺点：

- 不同浏览器数据不同
- 电脑和手机不会自动同步
- 清除浏览器数据可能丢失记录

如果以后需要电脑、手机、iPad同步收藏和播放记录，再考虑切换 Redis 模式。

---

## 17. 服务器迁移

当前架构迁移比较简单。

需要保留：

```text
/www/docker/moontv/
```

整个目录。

主要包含：

```text
docker-compose.yml
.env
source/
```

### 新服务器操作

安装：

- Docker
- Docker Compose

然后将整个目录恢复到：

```text
/www/docker/moontv/
```

进入：

```bash
cd /www/docker/moontv
```

重新构建：

```bash
docker compose up -d --build
```

即可。

---

## 18. Git 仓库建议

建议私人 Git 仓库保存：

```text
source/
docker-compose.yml
DEPLOY.md
```

不要提交：

```text
.env
```

建议 `.gitignore`：

```gitignore
.env
node_modules/
.next/
out/
dist/
*.log
.DS_Store
```

如果希望仓库结构更简洁，也可以直接把 `source` 里的内容作为仓库根目录：

```text
MoonTV/
├── src/
├── public/
├── Dockerfile
├── package.json
├── docker-compose.yml
├── DEPLOY.md
└── .gitignore
```

这种方式更推荐。

此时 `docker-compose.yml` 中：

```yaml
build:
  context: ./source
```

需要修改成：

```yaml
build:
  context: .
```

---

## 19. 推荐最终 Git 结构

推荐私人仓库最终整理成：

```text
MoonTV/
├── src/
│   └── app/
│       └── api/
│           └── douban-image/
│               └── route.ts
│
├── public/
├── Dockerfile
├── next.config.js
├── package.json
├── pnpm-lock.yaml
├── docker-compose.yml
├── DEPLOY.md
├── .gitignore
└── .env.example
```

`.env.example` 可以写：

```env
MOONTV_PASSWORD=请修改
SITE_NAME=MoonTV
```

真正服务器上的：

```text
.env
```

不要提交。

---

## 20. 最简重新部署流程

以后新服务器只需要：

```bash
git clone 你的私人仓库地址 moontv
cd moontv
```

复制环境变量：

```bash
cp .env.example .env
```

修改：

```text
.env
```

然后：

```bash
docker compose up -d --build
```

部署完成。

如果使用仓库根目录作为 Docker build context，`docker-compose.yml` 应为：

```yaml
services:
  moontv:
    build:
      context: .

    container_name: moontv

    restart: unless-stopped

    ports:
      - "3200:3000"

    environment:
      PASSWORD: ${MOONTV_PASSWORD}
      SITE_NAME: ${SITE_NAME}
      NEXT_PUBLIC_STORAGE_TYPE: localstorage
```

这样整个项目就是一个完整、可直接迁移和重新部署的私人 MoonTV 仓库。
