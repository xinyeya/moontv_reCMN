# awesome-zhuiju-free 源提取与 MoonTV 兼容性报告

检查日期：2026-10-09（本机网络）。来源：[laoma528/awesome-zhuiju-free](https://github.com/laoma528/awesome-zhuiju-free)，CC BY 4.0。

## 结论

找到 2 个现有配置中没有的独立候选：百度资源、火狐资源。搜索“庆余年”、按 ID 读取详情、抽取直连 m3u8 和读取 HLS 清单均通过。尚未在 MoonTV 浏览器中完整播放，也未证明所有剧集、视频分片或生产服务器可访问。导入前应做播放验证。

本次只提取和检查，未修改 source/config.json、runtime.ts 或部署。当前本地配置有 28 个源。此前根目录报告因网络问题未完成，本报告接续完成其配置提取步骤；旧报告“没有一条可用源”的结论不适用于本次提取结果。

## 提取范围与结果

- 最新资源主清单：117 条，其中 TVBox 配置栏目 15 条（包括收集网页）。
- 请求主地址及一层多仓子地址：57 个；成功解析 11 个 JSON 配置。每份多仓最多跟随 30 个子地址，未无限递归。
- 提取 919 条站点记录（包含重复），其中 type=3 共 877 条，需要 Spider/JAR/JS 等运行时。未执行任何插件。
- 规范化并去重得到 34 个 HTTP 采集候选；仅删除查询参数 ac，保留其他参数的地址不自动转换。
- 13 个接口通过搜索、详情和直连 m3u8 格式检查；其中 7 个样本 HLS 清单可访问。
- HTTP/HTTPS 别名、播放线路过滤路径和非凡备用域名不视为全新资源。

## 建议新增

| 名称 | 接口 | 结果 |
| --- | --- | --- |
| 百度资源 | https://api.apibdzy.com/api.php/provide/vod | 搜索 2 条，详情及 HLS 清单通过 |
| 火狐资源 | https://hhzyapi.com/api.php/provide/vod | 搜索 8 条，详情及 HLS 清单通过 |

可导入片段：[moontv-candidates.json](./moontv-candidates.json)。结构为 MoonTV 的 api_site，可合并到现有配置或在后台新增。尚未自动启用。

## 已有源与备用地址

量子、极速、暴风、电影天堂等已存在。HTTP 量子/新浪是已有 HTTPS 接口的协议别名；iKun 的 /from/ikm3u8 是已有源的线路过滤接口。非凡的 ffzy.tv、ffzy1.tv、cj.ffzyapi.com 搜索和详情可读，但样本 m3u8 返回非 HLS 内容，本次不放进推荐导入清单。

## 适配边界

当前 source/src/lib/config.ts 用 ?ac=videolist&wd= 和 ?ac=videolist&ids= 请求 JSON；downstream.ts 读取 list、vod_id、vod_name、vod_pic、vod_play_url，并提取播放地址。因此关键是接口返回协议和直连地址，并非必须有固定的 api.php 路径。TVBox type=0 的 XML 接口不能直接作为 JSON 源；type=3 的爬虫、JAR、JS 或网盘接口需要独立适配/运行时（可评估 AniBridge），不能把配置 URL 直接填进 MoonTV。网站首页、播放器 App、磁力/网盘搜索服务也不能直接作为当前点播采集源。

## 全部接口检测

| 名称 | 接口 | 已有完全相同地址 | 结果 | 样本清单 |
| --- | --- | --- | --- | --- |
| 影视  /  电影天堂 | http://caiji.dyttzyapi.com/api.php/provide/vod | 是 | 搜索/详情/m3u8 格式通过 | 非HLS清单 |
| 影视  /  天涯 | http://tyyszy.com/api.php/provide/vod | 否 | JSON5: invalid character '暂' at 1:1 |  |
| 影视  /  量子[直连] | https://cj.lziapi.com/api.php/provide/vod | 是 | 搜索/详情/m3u8 格式通过 | HLS清单可访问 |
| 影视  /  非凡[直连] | http://ffzy.tv/api.php/provide/vod | 否 | 搜索/详情/m3u8 格式通过 | 非HLS清单 |
| 影视  /  索尼[直连] | https://suoniapi.com/api.php/provide/vod/at/xml | 否 | JSON5: invalid character '暂' at 1:1 |  |
| 极速｜资源 | https://jszyapi.com/api.php/provide/vod | 是 | 搜索/详情/m3u8 格式通过 | HLS清单可访问 |
| 影视  /  建安 | http://154.219.117.232:9981/jacloudapi.php/provide/vod | 否 | 详情无直接 m3u8 |  |
| 索尼｜资源 | https://suoniapi.com/api.php/provide/vod | 否 | JSON5: invalid character '暂' at 1:1 |  |
| 百度 | https://api.apibdzy.com/api.php/provide/vod | 否 | 搜索/详情/m3u8 格式通过 | HLS清单可访问 |
| 暴风 | https://bfzyapi.com/api.php/provide/vod | 是 | 搜索/详情/m3u8 格式通过 | 非HLS清单 |
| ️天堂┃采集 | http://caiji.dyttzyapi.com/api.php/provide/vod/from/dyttm3u8/at/m3u8 | 否 | 搜索/详情/m3u8 格式通过 | 非HLS清单 |
| 量子资源(切) | http://cj.lziapi.com/api.php/provide/vod | 否 | 搜索/详情/m3u8 格式通过 | HLS清单可访问 |
| 红牛资源(切) | https://www.hongniuzy2.com/api.php/provide/vod | 否 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://www.hongniuzy2.com/api.php/provide/vod?ac=videolist&ids=90305 |  |
| 闪电资源(切) | http://sdzyapi.com/api.php/provide/vod | 否 | JSON5: invalid character '暂' at 1:1 |  |
| 光速资源(切) | https://api.guangsuapi.com/api.php/provide/vod | 是 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://api.guangsuapi.com/api.php/provide/vod?ac=videolist&ids=113846 |  |
| 新浪资源(切) | http://api.xinlangapi.com/xinlangapi.php/provide/vod | 否 | 搜索/详情/m3u8 格式通过 | HLS清单可访问 |
| 👒┃小胡┃资源┃ | http://c.xn--yetu07f.icu/api.php/provide/vod | 否 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 http://c.xn--yetu07f.icu/api.php/provide/vod?ac=videolist&wd=%E5%BA%86%E4%BD%99%E5%B9%B4 |  |
| 🕹️淘片┃采集 | https://taopianapi.com/cjapi/mc/vod/json.html | 否 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://taopianapi.com/cjapi/mc/vod/json.html?ac=videolist&wd=%E5%BA%86%E4%BD%99%E5%B9%B4 |  |
| 🥗┃非凡┃资源 | http://ffzy1.tv/api.php/provide/vod | 否 | 搜索/详情/m3u8 格式通过 | 非HLS清单 |
| 🥑┃量子┃资源 | https://lzizy1.com/api.php/provide/vod | 否 | JSON5: invalid character '<' at 1:1 |  |
| 🦁┃四九┃资源 | https://49zy1.com/api.php/provide/vod | 否 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://49zy1.com/api.php/provide/vod?ac=videolist&wd=%E5%BA%86%E4%BD%99%E5%B9%B4 |  |
| 🛰️飞速┃采集 | https://www.feisuzyapi.com/api.php/provide/vod | 否 | Unexpected token '<', "<!DOCTYPE "... is not valid JSON |  |
| 🐯┃奇虎┃采集 | https://caiji.qhzyapi.com/api.php/provide/vod | 否 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://caiji.qhzyapi.com/api.php/provide/vod?ac=videolist&wd=%E5%BA%86%E4%BD%99%E5%B9%B4 |  |
| ⛱┃可可┃采集 | https://kekezy1.com/api.php/provide/vod | 否 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://kekezy1.com/api.php/provide/vod?ac=videolist&wd=%E5%BA%86%E4%BD%99%E5%B9%B4 |  |
| 🐯虎牙采集 | https://www.huyaapi.com/api.php/provide/vod/from/hym3u8 | 否 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://www.huyaapi.com/api.php/provide/vod/from/hym3u8?ac=videolist&wd=%E5%BA%86%E4%BD%99%E5%B9%B4 |  |
| 🦊火狐采集 | https://hhzyapi.com/api.php/provide/vod | 否 | 搜索/详情/m3u8 格式通过 | HLS清单可访问 |
| 🌪️暴风影音 | https://app.bfzyapi.com/api.php/provide/vod | 否 | JSON5: invalid character '<' at 1:1 |  |
| 🎶明星┃MV | https://mv.wogg.link/mv/vod | 否 | JSON5: invalid character '<' at 1:1 |  |
| 49Z｜影视 | https://49zyw.com/api.php/provide/vod | 否 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://49zyw.com/api.php/provide/vod?ac=videolist&wd=%E5%BA%86%E4%BD%99%E5%B9%B4 |  |
| 光速｜资源 | http://api.guangsuapi.com/api.php/provide/vod | 否 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 http://api.guangsuapi.com/api.php/provide/vod?ac=videolist&ids=113846 |  |
| 快车｜资源 | https://caiji.kczyapi.com/api.php/provide/vod | 否 | JSON5: invalid character '<' at 1:1 |  |
| 非凡｜资源 | http://cj.ffzyapi.com/api.php/provide/vod | 否 | 搜索/详情/m3u8 格式通过 | 非HLS清单 |
| IK | https://ikunzyapi.com/api.php/provide/vod/from/ikm3u8 | 否 | 搜索/详情/m3u8 格式通过 | HLS清单可访问 |
| 海外看(墙外) | https://haiwaikan.com/api.php/provide/vod | 否 | JSON5: invalid character '<' at 1:1 |  |

失败表示本次网络下未验证通过，不能直接判断永久失效。curl 最长 12 秒，未绕过验证、未使用登录凭据。原始结果与来源链见 probe-results.json、sites.json、configs-status.json；config-*.json 为成功解析的配置快照。

## 配置抓取记录

| 名称 | 地址 | 结果 |
| --- | --- | --- |
| 饭太硬 | http://www.饭太硬.net/tv | 非 JSON 配置（网页、加密或其他格式） |
| 小马 | https://szyyds.cn/tv/x.json | JSON，可提取 62 条站点 |
| 摸鱼儿 | http://摸鱼儿.cc | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 http://摸鱼儿.cc |
| 小盒子4K | http://xhztv.top/4k.json | 非 JSON 配置（网页、加密或其他格式） |
| 肥猫 | http://肥猫.net/ | 非 JSON 配置（网页、加密或其他格式） |
| 老刘备 | https://raw.liucn.cc/box/m.json | JSON，可提取 234 条站点 |
| 小盒子单仓 | http://xhztv.top/xhz | JSON，可提取 54 条站点 |
| 无名 | https://6800.kstore.vip/fish.json | 非 JSON 配置（网页、加密或其他格式） |
| 王二小 | http://new.王二小放牛娃.top | 非 JSON 配置（网页、加密或其他格式） |
| 小盒子多仓 | http://xhztv.top/dc | JSON，可提取 0 条站点 |
| 🍯影视仓 | https://download.kstore.space/download/2883/nzk/nzk0722.json | 非 JSON 配置（网页、加密或其他格式） |
| 挺好分享多仓 | http://ztha.top/TVBox/GYCK.json | JSON，可提取 0 条站点 |
| 🦆俊于 | http://home.jundie.top:81/top98.json | JSON，可提取 24 条站点 |
| 📛挺好分享 | https://ztha.top/TVBox/thdjk.json | JSON，可提取 46 条站点 |
| 嗷呜 | http://itv666.cc/aowu/config.webp | 非 JSON 配置（网页、加密或其他格式） |
| 🐔肥猫 | http://我不是.肥猫.live/接口禁止贩卖 | 非 JSON 配置（网页、加密或其他格式） |
| 拾光多仓 | http://xmbjm.fh4u.org/dc.txt | 非 JSON 配置（网页、加密或其他格式） |
| 🍳挺好丨讴歌线路 | http://tv.nxog.top/m | 非 JSON 配置（网页、加密或其他格式） |
| 🚀剪影线路 | https://git.acwing.com/lkq0379/zjys/-/raw/main/zjys.json | 非 JSON 配置（网页、加密或其他格式） |
| 🚀刘伟线路 | https://git.acwing.com/lw0704/66/-/raw/master/jjzx.json | 非 JSON 配置（网页、加密或其他格式） |
| 🍯PG线路 | https://git.acwing.com/iduoduo/orange/-/raw/main/jsm.json | 非 JSON 配置（网页、加密或其他格式） |
| 🐟 摸 鱼 | http://我不是.摸鱼儿.top | 非 JSON 配置（网页、加密或其他格式） |
| 小盒子 | https://www.xhztv.pro/ | 非 JSON 配置（网页、加密或其他格式） |
| 🚀讴歌线路 | http://tv.nxog.top/m/111.php?ou=公众号欧歌 | 非 JSON 配置（网页、加密或其他格式） |
| 😹玄珠 | https://jihulab.com/xuanzhuapp/xzys/-/raw/main/xzvip.json | JSON，可提取 126 条站点 |
| 🐯小虎斑线路 | http://hb.小虎斑.site:25252/仅供测试 | 非 JSON 配置（网页、加密或其他格式） |
| 🚀喵影视 | http://meowtv.cn/tv | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 http://meowtv.cn/tv |
| 🍯毒盒 | https://毒盒.com/tv | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://毒盒.com/tv |
| 🚀潇洒专线 | https://9877.kstore.space/AnotherD/api.json | 非 JSON 配置（网页、加密或其他格式） |
| 😹影视资源 | http://bp.tvbox.cam | 非 JSON 配置（网页、加密或其他格式） |
| 🚀南风线路 | https://github.moeyy.xyz/https://raw.githubusercontent.com/yoursmile66/TVBox/main/XC.json | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://github.moeyy.xyz/https://raw.githubusercontent.com/yoursmile66/TVBox/main/XC.json |
| 🦆神仙线路 | http://dp.sxtv.top:88/img | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 http://dp.sxtv.top:88/img |
| 🚀环宇轩线 | https://6492.kstore.space/xnf/xnf.json | 非 JSON 配置（网页、加密或其他格式） |
| 😹动漫城 | https://www.yingm.cc/dm/dm.json | JSON，可提取 27 条站点 |
| 🐹dxawi | https://dxawi.github.io/0/0.json | JSON，可提取 48 条站点 |
| 🚀小虎斑线 | https://hb.xyyh.online/tvbox | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://hb.xyyh.online/tvbox |
| 🦉飘零 | https://100km.top/0 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://100km.top/0 |
| 🚀王二小线 | http://tvbox.王二小放牛娃.top | 非 JSON 配置（网页、加密或其他格式） |
| 🚀驸马线路 | http://fmys.top/fmys.json | 非 JSON 配置（网页、加密或其他格式） |
| 🚀拾光线路 | https://4708.kstore.space/svip/svip.json | 非 JSON 配置（网页、加密或其他格式） |
| 🚀One线路 | https://ghproxy.cn/https://raw.githubusercontent.com/leevi0709/one/main/jsm.json | 非 JSON 配置（网页、加密或其他格式） |
| 🚀摸鱼线路 | http://我不是.摸鱼儿.com | 非 JSON 配置（网页、加密或其他格式） |
| 🚀传说线路 | https://chuanshuo.77blog.cn/tv.json | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://chuanshuo.77blog.cn/tv.json |
| 🍯HG | https://api.hgyx.vip/hgyx.json | 非 JSON 配置（网页、加密或其他格式） |
| VOX | http://rihou.cc:88/demo.php | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 http://rihou.cc:88/demo.php |
| 🚀蓝天线路 | https://gitee.com/lukei7/lib/raw/Luck/%E8%87%AA%E5%BB%BA.json | 非 JSON 配置（网页、加密或其他格式） |
| 🚀老刘线路 | https://github.moeyy.xyz/https://raw.githubusercontent.com/liu673cn/box/main/m.json | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://github.moeyy.xyz/https://raw.githubusercontent.com/liu673cn/box/main/m.json |
| 🚀宝盒线路 | http://mzjk.top/禁止贩卖 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 http://mzjk.top/禁止贩卖 |
| 🚀小苹果线 | https://bitbucket.org/xduo/duoapi/raw/master/xpg.json | 非 JSON 配置（网页、加密或其他格式） |
| 🚀毒盒线路 | https://xn--8owq8u.com/tv/ | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://xn--8owq8u.com/tv/ |
| 🚀分享者线 | http://hucongrong.web3v.work/风水/fxz/fxz.json | 非 JSON 配置（网页、加密或其他格式） |
| 🚀高天流云 | https://gh-proxy.com/https://raw.githubusercontent.com/gaotianliuyun/gao/master/js.json | JSON，可提取 298 条站点 |
| 🚀青龙影线 | https://gitee.com/yiwu369/6758/raw/master/%E9%9D%92%E9%BE%99/1.json | 非 JSON 配置（网页、加密或其他格式） |
| 📛公众号丨挺好分享 | https://zthaa.top/th/api.json | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://zthaa.top/th/api.json |
| 🌠公众号丨挺好专享 | https://zthaa.top/thzx/th.json | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 https://zthaa.top/thzx/th.json |
| 😹吾爱 | http://52pan.top:81/api/v3/file/get/174964/%E5%90%BE%E7%88%B1%E8%AF%84%E6%B5%8B.m3u?sign=rPssLoffquDXszCARt6UNF8MobSa1FA27XomzOluJBY%3D%3A0 | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 http://52pan.top:81/api/v3/file/get/174964/%E5%90%BE%E7%88%B1%E8%AF%84%E6%B5%8B.m3u?sign=rPssLoffquDXszCARt6UNF8MobSa1FA27XomzOluJBY%3D%3A0 |
| 🚀小米线路 | http://www.mpanso.com/小米/DEMO.json | Command failed: curl.exe -sS -L --max-time 12 --max-filesize 3000000 -A Mozilla/5.0 http://www.mpanso.com/小米/DEMO.json |
