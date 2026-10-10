# awesome-zhuiju-free 源提取报告（面向 MoonTV）

> 本报告是网络受阻时的早期结果。2026-10-09 已完成在线配置提取与接口检查，找到百度、火狐两个新增候选。请以 [最新检测报告](docs/zhuiju-audit-20261009/README.md) 和 [候选导入配置](docs/zhuiju-audit-20261009/moontv-candidates.json) 为准；下文保留早期调查记录。

- 数据来源：`D:\xinye\AI\awesome-zhuiju-free-main`（GitHub 仓库 laoma528/awesome-zhuiju-free 的 main 分支下载包）
- 提取对象：`resources/resources.json`（117 条资源）、`README.md`（精选表格）、`blog/articles/*.md`
- 结论时间：本机读取当时

## 一、核心结论

**这份仓库里没有一条 MoonTV 能直接使用的源。**

用 `provide/vod`、`api.php`、`采集接口`、`CMS` 等关键词全仓检索，**零命中**。原因是这个仓库的定位是「资源导航」：它收录的是**网站首页**和**影视仓配置地址**，不收录后端采集接口。

MoonTV 的工作原理决定它只能吃一种东西——苹果 CMS V10 JSON 采集接口：

```
https://某站/api.php/provide/vod?ac=videolist&wd=关键词
```

所以：

| 仓库栏目 | 条目数 | 对 MoonTV 的价值 |
| --- | --- | --- |
| 在线影视（网站） | 45 | ❌ 是网页，不是接口（但部分站点本身是苹果 CMS，理论上能反推接口，见第三节） |
| TVBox/影视仓空壳（软件） | 7 | ❌ 是播放器 App |
| TVBox/影视仓配置地址 | 15 | ⚠️ 唯一有价值的线索：采集接口藏在这些配置文件里 |
| 影视 APP | 4 | ❌ 是 App |
| 网盘搜索 / 磁力 BT / 字幕 | 23 | ❌ MoonTV 没有对应能力 |
| 直播源 | 1 | ❌ MoonTV 只做点播 |
| 会员拼团 | 0 | ❌ |
| 开源项目 | 15 | ℹ️ 参考价值（含 MoonTVPlus、SeleneTV 等 MoonTV 生态项目） |

## 二、提取到的 15 个影视仓配置地址

原始清单在 `blog/articles/2026-07-12-yingshicang-config-addresses.md` 与 `README.md`；可访问状态来自 `reports/availability.json`（2026-10-09 由 GitHub Actions 检测）。

| 名称 | 配置地址 | 状态 | 备注 |
| --- | --- | --- | --- |
| 饭太硬 | `http://www.饭太硬.net/tv` | 🟢 | 中文域名 |
| 摸鱼儿 | `http://摸鱼儿.cc` | 🔴 | |
| 王二小 | `http://new.王二小放牛娃.top` | 🟢 | 中文域名 |
| 肥猫 | `http://肥猫.net/` | 🟢 | 中文域名 |
| 小盒子4K | `http://xhztv.top/4k.json` | 🟢 | |
| 老刘备 | `https://raw.liucn.cc/box/m.json` | 🟢 | |
| 小马 | `https://szyyds.cn/tv/x.json` | 🟢 | |
| 小盒子单仓 | `http://xhztv.top/xhz` | 🟢 | 单仓 |
| VOX | `http://rihou.cc:88/demo.php` | 🔴 | |
| 嗷呜 | `http://itv666.cc/aowu/config.webp` | 🟢 | 伪装成图片 |
| 无名 | `https://6800.kstore.vip/fish.json` | 🟡 | |
| 小盒子多仓 | `http://xhztv.top/dc` | 🟢 | 多仓 |
| 拾光多仓 | `http://xmbjm.fh4u.org/dc.txt` | 🟢 | 多仓，伪装成 txt |
| 挺好分享多仓 | `http://ztha.top/TVBox/GYCK.json` | 🟢 | 多仓 |
| 小盒子 | `https://www.xhztv.pro/` | 🟢 | 收集页，不是配置 |

这些地址本身**不能填进 MoonTV**；要先把它们的 JSON 拿下来，从 `sites[].api` 里筛出 `api.php/provide/vod` 形态的条目。

另外仓库里还有一批「空壳软件」：影视仓、FongMi 蜂蜜、OK影视、WebHomeTV、羊壳 PeekPro、Kodi、FongMi 影视——都是播放器，与 MoonTV 无关；不过反过来可以用 MoonTV 自带的 `/api/enhanced/tvbox/config` 把 MoonTV 的源导出成影视仓配置。

## 三、为什么本机没做完最后一步

本机出网被拦在 DNS 层：`github.com`、`fdzys.com`、`ztha.top`、`xhztv.top` 等**所有**域名都被解析到非公网地址，HTTP 请求在 SSRF 校验阶段即被拒绝；`pwsh` 也无法启动（`0xC0000142`），所以既不能 `git clone` 也不能 `curl`。因此上游影视仓配置的内容拿不到，无法从中抽出采集接口。

## 四、接下来怎么拿到能用的源（两条路）

### 路线 A：转换现成的影视仓配置（推荐，最接近你原本的诉求）

1. 用你自己的浏览器打开上表里状态为 🟢 的地址（浏览器有网），把返回内容**另存为 `.json` / `.txt`**；
   - 多仓地址（小盒子多仓、拾光多仓、挺好分享多仓）打开后得到的是**子配置地址列表**，需要再逐个打开并保存，转换脚本会在报告里列出这些子地址提醒你；
2. 把文件放到 `source/.cache/tvbox/`（自建目录即可）；
3. 在服务器上执行：

```bash
cd /www/docker/moontv/source
pnpm convert:tvbox:dry ./.cache/tvbox/GYCK.json     # 先看报告，不写文件
pnpm convert:tvbox ./.cache/tvbox/*.json            # 探测 + 合并 + 重生成 runtime.ts
docker compose up -d --build
```

脚本会自动：只保留 `api.php/provide/vod` 形态的接口 → 与 `config.json` 已有 26 个源去重 → 逐条探测（搜「庆余年」，非 JSON 或空结果剔除）→ 写回 `config.json` 并重生成 `src/lib/runtime.ts` → 产出 `scripts/tvbox-to-moontv-report.md` 与可直接当订阅用的 `scripts/tvbox-to-moontv-sources.json`。

### 路线 B：直接从在线影视站反推接口

仓库里那 45 个在线影视站中，凡是苹果 CMS 搭建的，接口通常就是站点主域 + `/api.php/provide/vod`。例如：

```
https://fdzys.com/api.php/provide/vod?ac=videolist&wd=庆余年
https://jianyunys.com/api.php/provide/vod?ac=videolist&wd=庆余年
```

在服务器上逐条试，命中的直接写进 `config.json`。注意这类站多为采集站前端，能否长期稳定是运气问题，建议一次多备几条。

### 路线 C：直接换更对味的源清单

如果要的是「给 MoonTV 用」的源，而不是影视仓配置，这两个仓库更直接：

- [hafrey1/LunaTV-config](https://github.com/hafrey1/LunaTV-config) — MoonTV/LunaTV 源配置，每日自动检测 API 状态
- [Lightconer/tvbox-ysc-config](https://github.com/Lightconer/tvbox-ysc-config) — 影视仓/TVBox 配置聚合，每日更新

## 五、本次没有改动的东西

`source/config.json` 与 `source/src/lib/runtime.ts` **保持原样**（仍是原来的 26 个源）。原因是这份仓库里确实没有可加入的采集接口，不做无效写入。等你按路线 A 或 B 拿到配置/接口后，用上面的脚本合并即可。
