#!/usr/bin/env node
/* eslint-disable */
/**
 * 从 awesome-zhuiju-free（或任意同类“追剧资源导航 / TVBox 配置聚合”仓库）
 * 抽取可接入 MoonTV 的采集源，并合并进 config.json。
 *
 * MoonTV 只认「苹果 CMS V10 JSON 采集接口」，即形如：
 *   https://xxx.com/api.php/provide/vod
 * TVBox 里的 Spider / JAR / 网盘（阿里/夸克/UC）、直播源一律无法接入，脚本会自动归到
 * incompatible 列表里，不写入配置。
 *
 * 用法：
 *   node scripts/merge-zhuiju-sources.js                 # 抓默认地址 + 探测 + 合并
 *   node scripts/merge-zhuiju-sources.js --no-probe      # 不探测，只按格式筛选
 *   node scripts/merge-zhuiju-sources.js --dry-run       # 只出报告，不改文件
 *   node scripts/merge-zhuiju-sources.js --input ./.cache/zhuiju/resources.json
 *   node scripts/merge-zhuiju-sources.js --url <URL>     # 覆盖默认抓取地址（可重复）
 *
 * 产物：
 *   config.json                        合并后的配置（用 --dry-run 时不写）
 *   src/lib/runtime.ts                 由 config.json 重新生成
 *   scripts/merge-zhuiju-report.md     本次抽取/探测报告
 *   scripts/merge-zhuiju-sources.json  本次新增源的 api_site 片段（可直接当“订阅”导入）
 */

const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const configPath = path.join(projectRoot, 'config.json');
const runtimePath = path.join(projectRoot, 'src', 'lib', 'runtime.ts');
const cacheDir = path.join(projectRoot, '.cache', 'zhuiju');
const reportPath = path.join(projectRoot, 'scripts', 'merge-zhuiju-report.md');
const snippetPath = path.join(projectRoot, 'scripts', 'merge-zhuiju-sources.json');

// 官方仓库 + 常见镜像（哪个通用哪个，可用 --url 覆盖）
const DEFAULT_URLS = [
  'https://raw.githubusercontent.com/laoma528/awesome-zhuiju-free/main/data/resources.json',
  'https://raw.githubusercontent.com/laoma528/awesome-zhuiju-free/main/README.md',
  'https://ghproxy.net/https://raw.githubusercontent.com/laoma528/awesome-zhuiju-free/main/README.md',
  'https://cdn.jsdelivr.net/gh/laoma528/awesome-zhuiju-free@main/README.md',
];

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// ---------------------------------------------------------------- 参数解析
function parseArgs(argv) {
  const opts = {
    inputs: [],
    urls: [],
    probe: true,
    dryRun: false,
    timeout: 12000,
    concurrency: 12,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-probe') opts.probe = false;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--input') opts.inputs.push(argv[++i]);
    else if (a === '--url') opts.urls.push(argv[++i]);
    else if (a === '--timeout') opts.timeout = Number(argv[++i]) || opts.timeout;
    else if (a === '--concurrency')
      opts.concurrency = Number(argv[++i]) || opts.concurrency;
    else if (a === '-h' || a === '--help') {
      console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]);
      process.exit(0);
    }
  }
  return opts;
}

// ---------------------------------------------------------------- 工具函数
function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

async function fetchText(url, timeout) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctl.signal,
      headers: { 'user-agent': UA, accept: '*/*' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

// 仓库/镜像/网盘页面等非接口主机，避免把 README 里的普通链接当成采集接口
const NON_API_HOST =
  /(^|\.)(github\.com|githubusercontent\.com|githubassets\.com|gitee\.com|gitcode\.(com|net)|jsdelivr\.net|ghproxy\.[a-z]+|gitea\.com|deepwiki\.com|greasyfork\.org)$/i;

/**
 * 归一化采集接口地址：
 *  - 只接受真正的采集接口形态（含 provide/vod、api.php 或 ?ac= 参数）
 *  - 去掉查询串与 hash，补全 /api.php/provide/vod
 * 其他普通网页地址返回空字符串（由调用方丢弃）。
 */
function normalizeApi(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const url = raw.trim().replace(/^["'`]|["'`]$/g, '');
  if (!/^https?:\/\//i.test(url)) return '';
  let u;
  try {
    u = new URL(url);
  } catch {
    return '';
  }
  if (NON_API_HOST.test(u.hostname)) return '';
  const looksLikeApi = /provide\/vod/i.test(u.pathname) || /api\.php/i.test(u.pathname);
  if (!looksLikeApi) return '';
  let p = u.pathname.replace(/\/+$/, '');
  if (/\/api\.php$/i.test(p)) p += '/provide/vod';
  u.pathname = p;
  u.search = '';
  u.hash = '';
  return u.toString().replace(/\/$/, '');
}

/** 从站点 key/api/name/ext 构造 MoonTV 的 api_site 条目 */
function toApiSite(site) {
  const api = normalizeApi(site.api);
  if (!api) return null;
  const out = { api, name: (site.name || '').trim() || api };

  // TVBox 的 ext 里常带 {site: "https://xxx"} 或 "?site=https://xxx"
  let detail = site.detail;
  let ext = site.ext;
  if (ext && typeof ext === 'object') ext = JSON.stringify(ext);
  if (!detail && typeof ext === 'string' && ext.trim()) {
    try {
      const parsed = JSON.parse(ext.trim());
      detail = parsed.site || parsed.detail || '';
    } catch {
      const m = ext.match(/site=([^&"'\s]+)/);
      if (m) detail = decodeURIComponent(m[1]);
    }
  }
  if (detail && /^https?:\/\//i.test(String(detail).trim())) {
    out.detail = String(detail).trim().replace(/\/+$/, '');
  }
  return out;
}

/** 把任意形态的输入递归抽取成 {api,name,detail,ext} 数组 */
function collectSites(node, out, seen) {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) collectSites(item, out, seen);
    return;
  }
  if (typeof node !== 'object') return;

  // 形如 {api:"...", name:"..."} 的叶子节点
  if (typeof node.api === 'string') {
    const key = node.api + '|' + (node.name || '');
    if (!seen.has(key)) {
      seen.add(key);
      out.push({
        api: node.api,
        name: node.name || node.title || '',
        detail: node.detail || node.site || '',
        ext: typeof node.ext === 'string' ? node.ext : node.ext ? JSON.stringify(node.ext) : '',
      });
    }
    // sites 里可能还有 spi/extend，但那些不是 MoonTV 能吃的，继续往下列没意义
    if (!node.sites) return;
  }
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') collectSites(value, out, seen);
  }
}

/** 纯文本（README / Markdown / 粘贴内容）里抓接口地址 */
function collectFromText(text, out, seen) {
  const re = /https?:\/\/[^\s"'`<>)\]}，。、]+/g;
  let m;
  while ((m = re.exec(text))) {
    const api = normalizeApi(m[0]);
    if (!api || seen.has(api)) continue;
    seen.add(api);
    out.push({ api, name: '', detail: '', ext: '' });
  }
}

/** 不兼容资源打标，便于报告里说明为什么没接 */
function classifyIncompatible(text) {
  const hits = [];
  const rules = [
    [/\.(jar|apk)(\?|$)/i, 'JAR/APK 插件源（TVBox Spider，MoonTV 无法加载）'],
    [/\/spider|spider=|csp_|type\s*[:=]\s*3/i, 'Spider 接口源（需要 TVBox 运行时）'],
    [/aliyundrive|alipan|quark|uc\.cn|115\.com|123pan|pan\./i, '网盘源（需网盘解析，MoonTV 不支持）'],
    [/\.m3u8?(\?|$)|live\.txt|直播源/i, 'IPTV/直播源（MoonTV 仅点播）'],
  ];
  for (const [re, label] of rules) if (re.test(text)) hits.push(label);
  return hits;
}

// ---------------------------------------------------------------- 探测采集站
async function probe(api, timeout) {
  const target = `${api}?ac=videolist&wd=${encodeURIComponent('庆余年')}`;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    let text;
    try {
      const res = await fetch(target, {
        signal: ctl.signal,
        headers: { 'user-agent': UA, accept: 'application/json,*/*' },
      });
      if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
      text = await res.text();
    } finally {
      clearTimeout(timer);
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, reason: '返回不是 JSON（不是苹果 CMS 接口）' };
    }
    const list = Array.isArray(data.list) ? data.list : [];
    if (!list.length) return { ok: false, reason: '搜索结果为空（可能已失效或被墙）' };
    return {
      ok: true,
      reason: `命中 ${list.length} 条`,
      sample: String(list[0].vod_name || '').slice(0, 40),
    };
  } catch (e) {
    return { ok: false, reason: `请求失败：${(e && e.message) || e}` };
  }
}

async function probeAll(sites, opts) {
  const results = new Map();
  const queue = [...sites];
  const workers = Array.from(
    { length: Math.max(1, Math.min(opts.concurrency, queue.length)) },
    async () => {
      while (queue.length) {
        const site = queue.shift();
        results.set(site.api, await probe(site.api, opts.timeout));
      }
    }
  );
  await Promise.all(workers);
  return results;
}

// ---------------------------------------------------------------- 报告
function buildReport(info) {
  const { source, total, compatible, added, skipped, failed, incompatible, dryRun } = info;
  const lines = [];
  lines.push('# 追剧资源抽取 / 合并报告');
  lines.push('');
  lines.push(`- 生成时间：${new Date().toLocaleString('zh-CN')}`);
  lines.push(`- 数据来源：${source}`);
  lines.push(`- 解析到条目：${total}`);
  lines.push(`- 苹果 CMS 兼容接口：${compatible}`);
  lines.push(`- 新增入库：${added.length}${dryRun ? '（dry-run，未写文件）' : ''}`);
  lines.push(`- 已存在跳过：${skipped.length}`);
  lines.push(`- 探测失败剔除：${failed.length}`);
  lines.push('');
  if (added.length) {
    lines.push('## 新增源');
    lines.push('');
    lines.push('| key | 名称 | 接口 | 探测 |');
    lines.push('| --- | --- | --- | --- |');
    for (const a of added) {
      lines.push(`| ${a.key} | ${a.name} | ${a.api} | ${a.probe || '-'} |`);
    }
    lines.push('');
  }
  if (failed.length) {
    lines.push('## 探测失败（未写入）');
    lines.push('');
    lines.push('| 接口 | 原因 |');
    lines.push('| --- | --- |');
    for (const f of failed) lines.push(`| ${f.api} | ${f.reason} |`);
    lines.push('');
  }
  if (skipped.length) {
    lines.push('## 已存在（跳过）');
    lines.push('');
    for (const s of skipped) lines.push(`- ${s.api}${s.name ? `（${s.name}）` : ''}`);
    lines.push('');
  }
  if (incompatible.length) {
    lines.push('## 无法接入 MoonTV 的资源（仅记录，不写入配置）');
    lines.push('');
    for (const i of incompatible.slice(0, 60)) {
      lines.push(`- ${i.reason}：${i.raw}`);
    }
    if (incompatible.length > 60)
      lines.push(`- ...另有 ${incompatible.length - 60} 条同类资源`);
    lines.push('');
  }
  lines.push('## 接入说明');
  lines.push('');
  lines.push(
    '- MoonTV 只支持苹果 CMS V10 JSON 采集接口（`?ac=videolist&wd=关键词` 返回 JSON）。'
  );
  lines.push('- TVBox 的 Spider/JAR、网盘源、直播源需要 TVBox 运行时，无法接入。');
  lines.push('- 合并后重新构建即可生效：`pnpm gen:runtime && pnpm build`，或 `docker compose up -d --build`。');
  lines.push('');
  return lines.join('\n');
}

// ---------------------------------------------------------------- 主流程
async function main() {
  const opts = parseArgs(process.argv.slice(2));

  // 1. 读现有配置
  const config = readJSON(configPath);
  config.api_site = config.api_site || {};
  const existingApis = new Set(
    Object.values(config.api_site)
      .map((s) => normalizeApi(s.api))
      .filter(Boolean)
  );
  const existingKeys = new Set(Object.keys(config.api_site));

  // 2. 取原始数据：本地文件优先，否则按 URL 逐个尝试
  const texts = [];
  const sources = [];
  for (const file of opts.inputs) {
    const abs = path.resolve(projectRoot, file);
    texts.push(fs.readFileSync(abs, 'utf8'));
    sources.push(abs);
  }
  if (!texts.length) {
    const urls = opts.urls.length ? opts.urls : DEFAULT_URLS;
    const errors = [];
    for (const url of urls) {
      try {
        const text = await fetchText(url, opts.timeout * 2);
        texts.push(text);
        sources.push(url);
        console.log(`✔ 抓取成功：${url}（${text.length} 字节）`);
        // 抓到一个能解析出 api 的就够，继续抓镜像意义不大
        if (/provide\/vod/.test(text)) break;
      } catch (e) {
        errors.push(`${url} -> ${(e && e.message) || e}`);
        console.warn(`✘ 抓取失败：${url} -> ${(e && e.message) || e}`);
      }
    }
    if (!texts.length) {
      fs.mkdirSync(cacheDir, { recursive: true });
      throw new Error(
        '所有地址都抓不到数据（本机网络/DNS 被拦？）。\n' +
          errors.map((e) => '  - ' + e).join('\n') +
          `\n可以把内容存成文件后用 --input 指定，例如：\n` +
          `  --input ${path.relative(projectRoot, cacheDir)}\\resources.json`
      );
    }
  }

  // 3. 抽取
  const raw = [];
  const seen = new Set();
  const incompatible = [];
  for (const text of texts) {
    const trimmed = text.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        collectSites(JSON.parse(trimmed), raw, seen);
      } catch {
        collectFromText(trimmed, raw, seen);
      }
    } else {
      collectFromText(trimmed, raw, seen);
    }
    // 记录不兼容资源（同一地址只记一次）
    const re = /https?:\/\/[^\s"'`<>)\]}，。、]+/g;
    let m;
    while ((m = re.exec(text))) {
      const hits = classifyIncompatible(m[0]);
      if (!hits.length) continue;
      if (incompatible.some((i) => i.raw === m[0])) continue;
      incompatible.push({ raw: m[0], reason: hits[0] });
    }
  }

  const compatible = raw
    .map(toApiSite)
    .filter(Boolean)
    .filter((s) => /provide\/vod$/.test(s.api));

  // 4. 去重 + 跳过已存在
  const fresh = [];
  const skipped = [];
  const byApi = new Set();
  for (const site of compatible) {
    if (existingApis.has(site.api) || byApi.has(site.api)) {
      skipped.push(site);
      continue;
    }
    byApi.add(site.api);
    fresh.push(site);
  }

  // 5. 探测
  let added = fresh;
  let failed = [];
  if (opts.probe && fresh.length) {
    console.log(`… 探测 ${fresh.length} 个新接口（并发 ${opts.concurrency}）`);
    const results = await probeAll(fresh, opts);
    added = [];
    for (const site of fresh) {
      const r = results.get(site.api) || { ok: false, reason: '未探测' };
      if (r.ok) {
        site.probe = r.reason + (r.sample ? `（${r.sample}）` : '');
        added.push(site);
      } else {
        failed.push({ api: site.api, name: site.name, reason: r.reason });
      }
    }
  }

  // 6. 生成 key 并合并
  const pickKey = (site) => {
    let host = '';
    try {
      host = new URL(site.api).host.replace(/^www\./, '').split('.')[0];
    } catch {
      /* ignore */
    }
    const base =
      (host || 'src')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 10) || 'src';
    let key = base;
    let n = 2;
    while (existingKeys.has(key)) key = `${base}${n++}`;
    existingKeys.add(key);
    return key;
  };

  const snippet = {};
  for (const site of added) {
    const key = pickKey(site);
    const entry = { api: site.api, name: site.name || key };
    if (site.detail) entry.detail = site.detail;
    site.key = key;
    config.api_site[key] = entry;
    snippet[key] = entry;
  }

  // 7. 写文件
  const report = buildReport({
    source: sources.join(' , '),
    total: raw.length,
    compatible: compatible.length,
    added,
    skipped,
    failed,
    incompatible,
    dryRun: opts.dryRun,
  });

  if (opts.dryRun) {
    console.log(report);
    console.log('（--dry-run：未修改任何文件）');
    return;
  }

  writeJSON(configPath, config);

  const tsContent =
    `// 该文件由 scripts/convert-config.js 自动生成，请勿手动修改\n` +
    `/* eslint-disable */\n\n` +
    `export const config = ${JSON.stringify(config, null, 2)} as const;\n\n` +
    `export type RuntimeConfig = typeof config;\n\n` +
    `export default config;\n`;
  fs.writeFileSync(runtimePath, tsContent, 'utf8');

  fs.writeFileSync(reportPath, report, 'utf8');
  writeJSON(snippetPath, { cache_time: config.cache_time, api_site: snippet });

  console.log(`✔ config.json 新增 ${added.length} 个源（现有 ${Object.keys(config.api_site).length} 个）`);
  console.log('✔ src/lib/runtime.ts 已重新生成');
  console.log(`✔ 报告：${path.relative(projectRoot, reportPath)}`);
  console.log(`✔ 订阅片段：${path.relative(projectRoot, snippetPath)}`);
  console.log('下一步：pnpm build 或 docker compose up -d --build');
}

main().catch((e) => {
  console.error('\n✘ 失败：' + ((e && e.stack) || e));
  process.exit(1);
});
