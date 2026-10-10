#!/usr/bin/env node
/* eslint-disable */
/**
 * 把「影视仓 / TVBox 配置」转成 MoonTV 的 config.json 源。
 *
 * 背景：
 *   awesome-zhuiju-free 这类导航仓库只收录「配置地址」（例如 http://ztha.top/TVBox/GYCK.json），
 *   真正的采集接口藏在那些配置文件里。MoonTV 只认苹果 CMS 接口，
 *   所以需要先拿到配置内容，再从中抽出 api 字段。
 *
 * 用法：
 *   node scripts/tvbox-to-moontv.js ./a.json ./b.json
 *   node scripts/tvbox-to-moontv.js ./.cache/tvbox/*.json --no-probe
 *   node scripts/tvbox-to-moontv.js ./a.json --dry-run
 *
 * 支持的输入形态：
 *   1. TVBox 单仓配置：{ "sites": [ { key, name, api, type, ext } ] }
 *   2. TVBox 多仓/仓库列表：{ "urls": [...] } / { "storeHouse": [...] } / 顶层数组
 *      （里面指向的还是配置文件，本机没网时请自行把每个子配置也下载下来一起传进来）
 *   3. 直接是 MoonTV 的 { "api_site": {...} } 片段
 *   4. 纯文本（任何含 api.php/provide/vod 的内容）
 *
 * 产物：同 merge-zhuiju-sources.js —— config.json / src/lib/runtime.ts /
 *       scripts/tvbox-to-moontv-report.md / scripts/tvbox-to-moontv-sources.json
 */

const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const configPath = path.join(projectRoot, 'config.json');
const runtimePath = path.join(projectRoot, 'src', 'lib', 'runtime.ts');
const reportPath = path.join(projectRoot, 'scripts', 'tvbox-to-moontv-report.md');
const snippetPath = path.join(
  projectRoot,
  'scripts',
  'tvbox-to-moontv-sources.json'
);

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// ---------------------------------------------------------------- 参数
function parseArgs(argv) {
  const opts = { files: [], probe: true, dryRun: false, timeout: 12000, concurrency: 12 };
  for (const a of argv) {
    if (a === '--no-probe') opts.probe = false;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--help' || a === '-h') {
      console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]);
      process.exit(0);
    } else if (!a.startsWith('--')) opts.files.push(a);
  }
  return opts;
}

function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

// ---------------------------------------------------------------- 抽取
const NON_API_HOST =
  /(^|\.)(github\.com|githubusercontent\.com|githubassets\.com|gitee\.com|gitcode\.(com|net)|jsdelivr\.net|ghproxy\.[a-z]+|gitea\.com)$/i;

/** 只保留真正的采集接口形态；返回归一化后的绝对地址 */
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
  if (!/provide\/vod/i.test(u.pathname) && !/api\.php/i.test(u.pathname)) return '';
  let p = u.pathname.replace(/\/+$/, '');
  if (/\/api\.php$/i.test(p)) p += '/provide/vod';
  u.pathname = p;
  u.search = '';
  u.hash = '';
  return u.toString().replace(/\/$/, '');
}

/** ext 里的 site 字段就是资源站主域，MoonTV 用它做 detail */
function detailFromExt(ext) {
  if (!ext) return '';
  let s = ext;
  if (typeof s === 'object') s = JSON.stringify(s);
  if (typeof s !== 'string') return '';
  try {
    const parsed = JSON.parse(s);
    const v = parsed.site || parsed.detail || parsed.api || '';
    if (/^https?:\/\//i.test(String(v))) return String(v).trim().replace(/\/+$/, '');
  } catch {
    const m = s.match(/site=([^&"'\s]+)/);
    if (m) {
      const v = decodeURIComponent(m[1]);
      if (/^https?:\/\//i.test(v)) return v.replace(/\/+$/, '');
    }
  }
  return '';
}

/** 把任意形态的 TVBox / MoonTV 配置递归抽成站点数组 */
function collect(node, out, seenKeys, stats, depth = 0) {
  if (!node || depth > 8) return;
  if (Array.isArray(node)) {
    for (const item of node) collect(item, out, seenKeys, stats, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;

  // TVBox site 叶子
  if (typeof node.api === 'string') {
    const api = normalizeApi(node.api);
    if (!api) {
      stats.incompatible.push({
        name: node.name || node.key || '',
        api: String(node.api).slice(0, 120),
        reason:
          /\.(jar|apk)/i.test(String(node.api)) || Number(node.type) === 3
            ? 'Spider/JAR 插件源（MoonTV 无法加载）'
            : '不是苹果 CMS 采集接口',
      });
    } else if (!seenKeys.has(api)) {
      seenKeys.add(api);
      out.push({
        api,
        name: node.name || node.key || '',
        detail: /^https?:\/\//i.test(String(node.detail || ''))
          ? String(node.detail).replace(/\/+$/, '')
          : detailFromExt(node.ext),
      });
    }
    if (!node.sites) return;
  }

  // 多仓：把 urls/storeHouse 记下来提醒用户
  for (const [k, v] of Object.entries(node)) {
    if ((k === 'urls' || k === 'storeHouse' || k === 'storehouse') && Array.isArray(v)) {
      for (const u of v) {
        const url = typeof u === 'string' ? u : u && u.url;
        if (url) stats.multiRepoUrls.push(String(url));
      }
    }
    if (v && typeof v === 'object') collect(v, out, seenKeys, stats, depth + 1);
  }
}

function collectFromText(text, out, seenKeys, stats) {
  const re = /https?:\/\/[^\s"'`<>)\]}，。、]+/g;
  let m;
  while ((m = re.exec(text))) {
    const api = normalizeApi(m[0]);
    if (!api || seenKeys.has(api)) continue;
    seenKeys.add(api);
    out.push({ api, name: '', detail: '' });
  }
}

// ---------------------------------------------------------------- 探测
async function probe(api, timeout) {
  const target = `${api}?ac=videolist&wd=${encodeURIComponent('庆余年')}`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(target, {
      signal: ctl.signal,
      headers: { 'user-agent': UA, accept: 'application/json,*/*' },
    });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, reason: '返回不是 JSON' };
    }
    const list = Array.isArray(data.list) ? data.list : [];
    if (!list.length) return { ok: false, reason: '搜索无结果' };
    return {
      ok: true,
      reason: `命中 ${list.length} 条`,
      sample: String(list[0].vod_name || '').slice(0, 40),
    };
  } catch (e) {
    return { ok: false, reason: `请求失败：${(e && e.message) || e}` };
  } finally {
    clearTimeout(timer);
  }
}

async function probeAll(sites, opts) {
  const results = new Map();
  const queue = [...sites];
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(opts.concurrency, queue.length)) }, async () => {
      while (queue.length) {
        const s = queue.shift();
        results.set(s.api, await probe(s.api, opts.timeout));
      }
    })
  );
  return results;
}

// ---------------------------------------------------------------- 报告
function buildReport(info) {
  const { files, total, compatible, added, skipped, failed, incompatible, multiRepoUrls, dryRun } = info;
  const L = [];
  L.push('# 影视仓配置 → MoonTV 源 转换报告');
  L.push('');
  L.push(`- 生成时间：${new Date().toLocaleString('zh-CN')}`);
  L.push(`- 输入文件：${files.join(' , ') || '（无）'}`);
  L.push(`- 解析到站点条目：${total}`);
  L.push(`- 可用采集接口：${compatible}`);
  L.push(`- 新增入库：${added.length}${dryRun ? '（dry-run，未写文件）' : ''}`);
  L.push(`- 已存在跳过：${skipped.length}`);
  L.push(`- 探测失败剔除：${failed.length}`);
  L.push('');
  if (added.length) {
    L.push('## 新增源');
    L.push('');
    L.push('| key | 名称 | 接口 | 探测 |');
    L.push('| --- | --- | --- | --- |');
    for (const a of added) L.push(`| ${a.key} | ${a.name || '-'} | ${a.api} | ${a.probe || '-'} |`);
    L.push('');
  }
  if (failed.length) {
    L.push('## 探测失败（未写入）');
    L.push('');
    L.push('| 接口 | 原因 |');
    L.push('| --- | --- |');
    for (const f of failed) L.push(`| ${f.api} | ${f.reason} |`);
    L.push('');
  }
  if (skipped.length) {
    L.push('## 已存在（跳过）');
    L.push('');
    for (const s of skipped) L.push(`- ${s.api}${s.name ? `（${s.name}）` : ''}`);
    L.push('');
  }
  if (incompatible.length) {
    L.push('## 无法接入 MoonTV 的条目');
    L.push('');
    for (const i of incompatible.slice(0, 80))
      L.push(`- ${i.reason}：${i.name || ''} ${i.api}`.trim());
    if (incompatible.length > 80)
      L.push(`- ...另有 ${incompatible.length - 80} 条`);
    L.push('');
  }
  if (multiRepoUrls.length) {
    L.push('## 多仓地址（需要再下载这些文件后重新转换）');
    L.push('');
    for (const u of [...new Set(multiRepoUrls)].slice(0, 40)) L.push(`- ${u}`);
    L.push('');
  }
  L.push('## 后续');
  L.push('');
  L.push('- 重新构建生效：`pnpm gen:runtime && pnpm build`，或 `docker compose up -d --build`。');
  L.push('- 采集站失效频繁，建议定期重跑并向 config.json 里补充新源。');
  L.push('');
  return L.join('\n');
}

// ---------------------------------------------------------------- 主流程
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.files.length) {
    console.error('请至少传入一个配置文件，例如：');
    console.error('  node scripts/tvbox-to-moontv.js ./GYCK.json');
    console.error('（可用 --help 查看说明）');
    process.exit(1);
  }

  const config = readJSON(configPath);
  config.api_site = config.api_site || {};
  const existingApis = new Set(
    Object.values(config.api_site)
      .map((s) => normalizeApi(s.api))
      .filter(Boolean)
  );
  const existingKeys = new Set(Object.keys(config.api_site));

  const raw = [];
  const seenKeys = new Set();
  const stats = { incompatible: [], multiRepoUrls: [] };
  for (const file of opts.files) {
    const abs = path.resolve(projectRoot, file);
    const text = fs.readFileSync(abs, 'utf8');
    const trimmed = text.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        collect(JSON.parse(trimmed), raw, seenKeys, stats);
        continue;
      } catch {
        /* 落回文本解析 */
      }
    }
    collectFromText(trimmed, raw, seenKeys, stats);
  }

  const compatible = raw.filter((s) => /provide\/vod$/.test(s.api));
  const fresh = [];
  const skipped = [];
  const byApi = new Set();
  for (const s of compatible) {
    if (existingApis.has(s.api) || byApi.has(s.api)) {
      skipped.push(s);
      continue;
    }
    byApi.add(s.api);
    fresh.push(s);
  }

  let added = fresh;
  const failed = [];
  if (opts.probe && fresh.length) {
    console.log(`… 探测 ${fresh.length} 个新接口`);
    const results = await probeAll(fresh, opts);
    added = [];
    for (const s of fresh) {
      const r = results.get(s.api) || { ok: false, reason: '未探测' };
      if (r.ok) {
        s.probe = r.reason + (r.sample ? `（${r.sample}）` : '');
        added.push(s);
      } else {
        failed.push({ api: s.api, name: s.name, reason: r.reason });
      }
    }
  }

  const pickKey = (site) => {
    let host = '';
    try {
      host = new URL(site.api).host.replace(/^www\./, '').split('.')[0];
    } catch {
      /* ignore */
    }
    const base = (host || 'src').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'src';
    let key = base;
    let n = 2;
    while (existingKeys.has(key)) key = `${base}${n++}`;
    existingKeys.add(key);
    return key;
  };

  const snippet = {};
  for (const s of added) {
    const key = pickKey(s);
    const entry = { api: s.api, name: s.name || key };
    if (s.detail) entry.detail = s.detail;
    s.key = key;
    config.api_site[key] = entry;
    snippet[key] = entry;
  }

  const report = buildReport({
    files: opts.files,
    total: raw.length + stats.incompatible.length,
    compatible: compatible.length,
    added,
    skipped,
    failed,
    incompatible: stats.incompatible,
    multiRepoUrls: stats.multiRepoUrls,
    dryRun: opts.dryRun,
  });

  if (opts.dryRun) {
    console.log(report);
    console.log('（--dry-run：未修改任何文件）');
    return;
  }

  writeJSON(configPath, config);
  fs.writeFileSync(
    runtimePath,
    `// 该文件由 scripts/convert-config.js 自动生成，请勿手动修改\n` +
      `/* eslint-disable */\n\n` +
      `export const config = ${JSON.stringify(config, null, 2)} as const;\n\n` +
      `export type RuntimeConfig = typeof config;\n\n` +
      `export default config;\n`,
    'utf8'
  );
  fs.writeFileSync(reportPath, report, 'utf8');
  writeJSON(snippetPath, { cache_time: config.cache_time, api_site: snippet });

  console.log(`✔ config.json 新增 ${added.length} 个源（现有 ${Object.keys(config.api_site).length} 个）`);
  console.log('✔ src/lib/runtime.ts 已重新生成');
  console.log(`✔ 报告：${path.relative(projectRoot, reportPath)}`);
  console.log(`✔ 订阅片段：${path.relative(projectRoot, snippetPath)}`);
}

main().catch((e) => {
  console.error('\n✘ 失败：' + ((e && e.stack) || e));
  process.exit(1);
});
