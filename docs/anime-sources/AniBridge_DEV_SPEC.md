# AniBridge 开发任务说明

> 项目名称：AniBridge  
> 定位：为 MoonTV 提供统一动漫搜索、详情、剧集和播放地址的独立聚合 API。  
> 开发范围：先完成第一阶段 Bilibili 单源闭环，再按开发顺序扩展。

## 项目目标

为现有 MoonTV 项目开发一个独立的“动漫聚合 API 服务”。

这个服务的作用不是单纯提供动漫封面、简介等元数据，而是：

**搜索动漫 → 获取作品信息 → 获取剧集列表 → 获取可播放的视频地址 → 提供给 MoonTV 播放。**

希望整体思路类似：

- Miru Source
- TVBox
- drpy
- 各类 Source Adapter / Provider

也就是通过多个独立“源适配器”，将不同来源统一转换为一套标准 API，MoonTV 本身不关心具体来源。

整体结构：

```text
MoonTV
   ↓
AniBridge 动漫聚合 API
   ↓
Source Adapter
   ├─ Bilibili
   ├─ 其他国内可访问来源
   ├─ 用户自定义来源
   └─ 后续扩展更多 Adapter
```

---

## 一、核心要求

技术栈尽量简单：

```text
Node.js
Express 或 Fastify
原生 JS 或 TypeScript 均可
Docker 部署
```

不要使用 Vue。

这个项目主要运行在一台：

```text
2 核
2GB 内存
4GB Swap
阿里云中国大陆服务器
```

因此重点：

- 轻量
- 内存占用低
- 不引入 Redis 等非必要组件
- 不需要数据库也能运行
- 能用 JSON / 内存缓存的就不要上 MongoDB
- Docker 部署简单
- 配置尽量放 `.env`

---

## 二、Source Adapter 架构

不要把所有来源的代码写死在一起。

设计独立 Adapter，例如：

```text
src/
  adapters/
    bilibili.js
    example.js
```

每个 Adapter 统一实现类似：

```js
{
  name,
  id,

  search(keyword),

  getAnime(id),

  getEpisodes(id),

  getPlayUrl(episodeId)
}
```

例如：

```js
class AnimeSource {
  async search(keyword) {}

  async getAnime(id) {}

  async getEpisodes(id) {}

  async getPlayUrl(episodeId) {}
}
```

以后增加新源时，只需要：

```text
复制一个 adapter
实现四个方法
注册
```

不修改核心 API。

---

## 三、统一 API

### 1. 搜索

```http
GET /api/search?keyword=葬送的芙莉莲
```

可选：

```http
GET /api/search?keyword=葬送的芙莉莲&source=bilibili
```

如果没有指定 source：

```text
并行查询所有启用源
↓
合并结果
↓
返回
```

返回示例：

```json
{
  "success": true,
  "data": [
    {
      "source": "bilibili",
      "id": "12345",
      "title": "葬送的芙莉莲",
      "originalTitle": "葬送のフリーレン",
      "cover": "https://...",
      "year": 2023,
      "type": "TV",
      "episodes": 28
    }
  ]
}
```

---

## 四、动漫详情

```http
GET /api/anime/:source/:id
```

例如：

```text
/api/anime/bilibili/12345
```

返回：

```json
{
  "success": true,
  "data": {
    "source": "bilibili",
    "id": "12345",
    "title": "葬送的芙莉莲",
    "originalTitle": "葬送のフリーレン",
    "cover": "https://...",
    "description": "...",
    "year": 2023,
    "status": "completed",
    "episodeCount": 28
  }
}
```

---

## 五、剧集接口

```http
GET /api/anime/:source/:id/episodes
```

返回：

```json
{
  "success": true,
  "data": [
    {
      "id": "ep123",
      "episode": 1,
      "title": "第1话",
      "source": "bilibili"
    },
    {
      "id": "ep124",
      "episode": 2,
      "title": "第2话",
      "source": "bilibili"
    }
  ]
}
```

---

## 六、播放地址接口

这是最重要的接口。

```http
GET /api/play/:source/:episodeId
```

例如：

```text
/api/play/bilibili/ep123
```

统一返回：

```json
{
  "success": true,
  "data": {
    "url": "https://xxxx/master.m3u8",
    "type": "hls",
    "headers": {
      "Referer": "https://example.com/",
      "User-Agent": "..."
    }
  }
}
```

同时兼容：

```text
m3u8
mp4
DASH
```

建议字段：

```json
{
  "url": "",
  "type": "hls",
  "headers": {},
  "quality": "1080P",
  "source": "bilibili"
}
```

如果一个剧集有多个清晰度：

```json
{
  "streams": [
    {
      "quality": "1080P",
      "url": "...",
      "type": "hls"
    },
    {
      "quality": "720P",
      "url": "...",
      "type": "hls"
    }
  ]
}
```

---

## 七、请求头支持

部分视频地址播放时需要：

```text
Referer
User-Agent
Cookie
Origin
```

Adapter 必须能够返回对应请求头。

例如：

```json
{
  "url": "https://video.example.com/index.m3u8",
  "headers": {
    "Referer": "https://example.com/",
    "User-Agent": "Mozilla/5.0 ..."
  }
}
```

MoonTV 后续根据这里的 header 播放。

如果浏览器无法直接携带 Referer，则考虑提供代理接口。

---

## 八、HLS / m3u8 代理

预留：

```http
GET /api/proxy
```

例如：

```text
/api/proxy?url=ENCODED_URL
```

用于解决：

```text
Referer 限制
CORS
m3u8 跨域
ts 分片跨域
```

但是要注意：

不能做全开放代理。

必须限制：

- 只允许 Adapter 已返回的域名
- 或维护 allowlist
- 防止 SSRF
- 禁止访问：

```text
127.0.0.1
localhost
内网 IP
metadata 地址
```

例如：

```text
169.254.169.254
10.0.0.0/8
192.168.0.0/16
172.16.0.0/12
```

---

## 九、源健康检查

增加：

```http
GET /api/sources
```

返回：

```json
{
  "data": [
    {
      "id": "bilibili",
      "name": "Bilibili",
      "enabled": true,
      "status": "online"
    }
  ]
}
```

以及：

```http
GET /api/health
```

例如：

```json
{
  "status": "ok"
}
```

Adapter 可以实现：

```js
healthCheck()
```

---

## 十、多源回退

后续希望支持：

```text
源 A 播放失败
↓
自动尝试源 B
↓
源 C
```

第一版不用做得特别复杂，但架构需要预留。

例如：

```http
GET /api/play/auto/:animeId/:episode
```

以后可以根据：

```text
标题
季度
集数
别名
```

去多个源寻找对应视频。

---

## 十一、缓存

避免频繁访问上游。

建议简单内存缓存：

```text
搜索：5~10 分钟
动漫详情：1~6 小时
剧集：1~6 小时
播放地址：根据来源设置较短时间
```

可以自己写 Map TTL。

暂时不要为了缓存安装 Redis。

---

## 十二、Bilibili Adapter

第一版至少实现 Bilibili。

需要支持：

```text
番剧搜索
番剧详情
剧集列表
播放地址
```

主要围绕：

```text
api.bilibili.com
```

PGC 番剧接口。

播放权限必须遵守账号本身正常拥有的访问权限。

不能实现：

- 绕过大会员
- 绕过付费
- 绕过地区限制
- 绕过 DRM
- 破解鉴权

如果需要 Cookie：

放：

```env
BILIBILI_COOKIE=
```

不要写死在代码里。

---

## 十三、其他 Source

后续希望参考：

```text
Miru
TVBox
drpy
```

这种 Source / Provider 模式。

重点学习它们：

```text
搜索规则
详情规则
剧集解析
播放链接解析
Source Adapter 组织方式
```

如果某些公开站点能够合法直接访问，可以开发对应 Adapter。

但不要：

```text
破解会员
绕过登录
破解 DRM
绕过付费墙
绕过版权限制
```

第三方 Adapter 尽量独立，不影响主程序。

---

## 十四、配置

`.env` 示例：

```env
PORT=4190

ENABLE_BILIBILI=true

BILIBILI_COOKIE=

REQUEST_TIMEOUT=10000

CACHE_SEARCH_TTL=600
CACHE_DETAIL_TTL=3600

USER_AGENT=Mozilla/5.0
```

以后：

```env
ENABLE_SOURCE_A=true
ENABLE_SOURCE_B=false
```

---

## 十五、日志

日志简单即可：

```text
[search] bilibili keyword=孤独摇滚
[play] bilibili ep=123456
[error] source xxx timeout
```

不要安装特别重的日志系统。

---

## 十六、错误格式统一

例如：

```json
{
  "success": false,
  "error": {
    "code": "SOURCE_TIMEOUT",
    "message": "上游源请求超时"
  }
}
```

错误类型至少包括：

```text
SOURCE_OFFLINE
SOURCE_TIMEOUT
NOT_FOUND
PLAY_URL_NOT_FOUND
AUTH_REQUIRED
RATE_LIMIT
UNKNOWN_ERROR
```

---

## 十七、Docker

提供：

```text
Dockerfile
docker-compose.yml
.env.example
README.md
```

部署目标：

```bash
docker compose up -d --build
```

即可运行。

不要创建过于复杂的 Docker 架构。

容器端口例如：

```text
4190
```

---

## 十八、目录建议

```text
AniBridge/
├─ src/
│  ├─ adapters/
│  │  ├─ base.js
│  │  └─ bilibili.js
│  │
│  ├─ routes/
│  │  ├─ search.js
│  │  ├─ anime.js
│  │  ├─ play.js
│  │  └─ sources.js
│  │
│  ├─ services/
│  │  ├─ sourceManager.js
│  │  └─ cache.js
│  │
│  ├─ utils/
│  │  ├─ request.js
│  │  └─ proxy.js
│  │
│  └─ app.js
│
├─ .env.example
├─ Dockerfile
├─ docker-compose.yml
├─ package.json
└─ README.md
```

不用严格按照这个目录，但总体保持简单清晰。

---

## 十九、当前背景

目前 MoonTV 已经有自己的：

```text
影视搜索
播放功能
弹幕功能
```

最近还部署了独立的弹幕 API。

原本研究：

```text
https://api.bgm.tv/
```

但是发现国内阿里云访问存在问题，需要国外代理。

随后测试：

```text
https://api.dandanplay.net
```

国内阿里云可以正常连接：

```text
TCP 正常
TLS 正常
HTTPS 正常
```

但是接口返回：

```text
403 Forbidden
X-Error-Message: Missing Authentication Headers
```

说明弹弹play API 需要认证。

不过弹弹play主要也是：

```text
动漫匹配
弹幕
动漫数据
```

它并不是这个项目真正需要解决的问题。

本项目真正需要的是：

```text
可以播放的视频源
```

因此后续方向改成：

```text
Miru / TVBox / drpy 类 Source Adapter
```

---

## 二十、开发顺序

请不要一次把项目搞得特别复杂。

第一阶段先实现：

```text
项目骨架
↓
Adapter 抽象
↓
Bilibili Adapter
↓
搜索
↓
详情
↓
剧集
↓
播放地址
↓
Docker
```

确认可运行以后，再做：

```text
第二个 Source
多源搜索
播放源切换
自动回退
HLS Proxy
缓存优化
```

第一版最重要的是：

**能够实际跑通一个源，并让 MoonTV 可以搜索、选择剧集和播放。**

不要为了设计完美架构而写大量暂时用不到的代码。

---

## 二十一、README

README 需要包含：

1. 项目介绍
2. Docker 部署
3. `.env` 配置
4. API 列表
5. 返回示例
6. 如何增加新的 Adapter
7. Bilibili Cookie 配置方式
8. MoonTV 接入方法
9. 常见错误排查

目标是之后即使隔几个月再看，也能快速知道项目怎么部署和扩展。

---

最终目标：

```text
MoonTV
   ↓
AniBridge API
   ↓
统一 Adapter 层
   ↓
多个动漫播放来源
```

让 MoonTV 不需要针对每个动漫网站单独写逻辑，以后增加或失效一个源，只修改对应 Adapter。

## 执行与验收说明

- 第一阶段交付项目骨架、统一 Adapter、Bilibili 四个核心方法、API、基础内存缓存、统一错误处理、Docker 和 README。
- 使用有正常播放权限的作品，验证搜索 → 详情 → 剧集 → 播放地址的完整流程，并在 MoonTV 中验证实际播放；仅返回 URL 不代表播放验收完成。
- 上游接口、网络可达性及 MoonTV 当前接入方式，须在开发时核实；本文背景记录来自此前对话，不代表当前部署验证结果。
- 示例中的作品 ID、剧集 ID、视频 URL 和返回内容仅用于说明 API 格式。
- HLS Proxy、第二个源及自动回退属于后续阶段；第一阶段仅预留必要扩展位置。
- Cookie 等凭证仅保存在服务端环境变量中，不写入代码、日志或公开响应。浏览器无法附带的请求头及 DASH 音视频分离，需要在接入时说明实际支持情况，不伪装成可直接播放的 HLS。

