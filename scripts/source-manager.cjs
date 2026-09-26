#!/usr/bin/env node
'use strict';

// Node.js 20+，仅使用内置模块；不导入应用依赖、不直接操作 Redis。
const fs = require('node:fs');
const path = require('node:path');
const dns = require('node:dns').promises;
const { BlockList, isIP } = require('node:net');
const { randomUUID, createHash } = require('node:crypto');

const DISCUSSION = 'https://github.com/LibreSpark/LibreTV/discussions/652';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';
const blocked = new BlockList();
for (const [ip, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10],
  ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3]]) blocked.addSubnet(ip, prefix, 'ipv4');
for (const [ip, prefix] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10],
  ['ff00::', 8], ['2001:db8::', 32]]) blocked.addSubnet(ip, prefix, 'ipv6');

function save(file, value) {
  const temp = file + '.tmp';
  const fd = fs.openSync(temp, 'w', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(value, null, 2)); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  fs.renameSync(temp, file);
  const dir = fs.openSync(path.dirname(file), 'r');
  try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
function canonical(value) {
  const url = new URL(value);
  return url.host.toLowerCase() + url.pathname.replace(/\/+$/, '') + url.search;
}
async function publicUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('无效公网 HTTP(S) 地址');
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(hostname) ? [{ address: hostname }] : await dns.lookup(hostname, { all: true });
  if (!addresses.length || addresses.some(({ address }) => blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4'))) {
    throw new Error('跳过本机或内网地址');
  }
}
async function request(url, { sample = false, admin = false, body, cookie = '' } = {}, redirects = 0) {
  if (!admin) await publicUrl(url);
  const headers = { 'User-Agent': UA, Accept: 'application/json, */*' };
  if (sample) headers.Range = 'bytes=0-1023';
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST', headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(admin ? 30000 : 10000), redirect: 'manual',
  });
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel();
    if (admin || redirects >= 4 || !response.headers.get('location')) throw new Error('重定向异常，请检查地址');
    return request(new URL(response.headers.get('location'), url).href, { sample }, redirects + 1);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
  }
  const limit = sample ? 1024 : 4 * 1024 * 1024;
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!sample && size + value.length > limit) throw new Error('响应超过 4MB');
      const chunk = sample ? value.subarray(0, limit - size) : value;
      chunks.push(Buffer.from(chunk)); size += chunk.length;
      if (sample && size >= limit) break;
    }
  } finally { await reader.cancel().catch(() => {}); }
  return { data: Buffer.concat(chunks), url: response.url, headers: response.headers };
}
function decodeHtml(text) {
  return text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code) => String.fromCodePoint(code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code)));
}
async function candidates(input) {
  let text;
  if (input) text = fs.readFileSync(input, 'utf8');
  else {
    text = (await request(DISCUSSION)).data.toString('utf8')
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<(?:br|p|div|li)\b[^>]*>/gi, '\n')
      .replace(/<a\b[^>]*href="(https?:[^"<>]+)"[^>]*>/gi, (_, href) => ` ${href} `)
      .replace(/<[^>]+>/g, '');
  }
  text = decodeHtml(text);
  const found = new Map();
  for (const line of text.split('\n')) {
    for (const match of line.matchAll(/https?:\/\/[^\s<>"']+/g)) {
      const api = match[0].replace(/[，,。;；)）\]]+$/, '');
      let url;
      try { url = new URL(api); } catch { continue; }
      if ((!url.pathname.includes('/provide/vod') && !url.pathname.endsWith('/pubdovod.php')) || url.search || url.hash || url.username || url.password) continue;
      let name = line.slice(0, match.index).trim().replace(/[\s,，:：*\-]+$/, '');
      if (!name || name.includes('http') || name.length > 40) name = url.hostname;
      name = name.split('|')[0].trim();
      const key = canonical(api);
      if (!found.has(key) || (url.protocol === 'https:' && new URL(found.get(key).api).protocol !== 'https:')) found.set(key, { name, api });
    }
  }
  if (!found.size) throw new Error('未找到采集接口；可把源列表保存为 sources.txt，使用 scan --input sources.txt');
  return [...found.values()];
}
async function apiList(api, params) {
  const { data } = await request(api + '?' + new URLSearchParams({ ac: 'videolist', ...params }));
  const value = JSON.parse(data.toString('utf8'));
  if (!Array.isArray(value?.list)) throw new Error('不是兼容的 JSON list 格式');
  return value.list;
}
async function playlist(url, depth = 0) {
  if (depth > 3) throw new Error('播放清单嵌套过深');
  const response = await request(url);
  const text = response.data.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!text.startsWith('#EXTM3U')) throw new Error('播放地址不是 M3U8');
  const lines = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const master = lines.findIndex(x => x.startsWith('#EXT-X-STREAM-INF:'));
  if (master >= 0) {
    const nested = lines.slice(master + 1).find(x => !x.startsWith('#'));
    if (!nested) throw new Error('没有子清单');
    return playlist(new URL(nested, response.url).href, depth + 1);
  }
  const segment = lines.find(x => !x.startsWith('#'));
  if (!segment || !lines.some(x => x.startsWith('#EXTINF:'))) throw new Error('没有视频分片');
  for (const line of lines) {
    if (/^#EXT-X-(KEY|MAP):/.test(line)) {
      const uri = line.match(/URI="([^"]+)"/)?.[1];
      if (uri) await sample(new URL(uri, response.url).href, 1);
    }
  }
  await sample(new URL(segment, response.url).href, 32);
}
async function sample(url, min) {
  const { data } = await request(url, { sample: true });
  if (data.length < min || /^(<!doctype|<html|\{)/i.test(data.toString('utf8').trimStart())) throw new Error('分片或密钥为空/返回错误页面');
}
async function checkSource(source, keyword) {
  const row = { ...source, status: 'REVIEW', reason: '' };
  const started = Date.now();
  try {
    const items = await apiList(source.api, { wd: keyword });
    row.search_ms = Date.now() - started;
    if (!items.length) throw new Error('关键词无结果，需换词复查，不能据此认定源失效');
    const failures = [];
    for (const item of items.slice(0, 2)) {
      try {
        const searchLink = String(item.vod_play_url || '').match(/\$(https?:\/\/[^"'\s]+?\.m3u8)/)?.[1];
        if (!searchLink || !item.vod_name || !item.vod_pic || item.vod_id == null) throw new Error('缺少当前应用所需的搜索字段或 M3U8 地址');
        const details = await apiList(source.api, { ids: String(item.vod_id) });
        const first = String(details[0]?.vod_play_url || '').split('$$$')[0];
        const detailLink = first.split('#').map(x => x.split('$')[1]).find(x => /^https?:\/\//.test(x || ''));
        if (!detailLink) throw new Error('详情第一播放线路没有地址');
        await playlist(searchLink);
        if (detailLink !== searchLink) await playlist(detailLink);
        Object.assign(row, { status: 'PASS', sample_title: item.vod_name, reason: '搜索、详情、M3U8 和分片抽查通过，仍需手机试播' });
        break;
      } catch (error) { failures.push(error.message.slice(0, 200)); }
    }
    if (row.status !== 'PASS') row.reason = failures.join('；');
  } catch (error) { row.reason = error.message.slice(0, 300); }
  row.elapsed_ms = Date.now() - started;
  return row;
}
function passwordPrompt() {
  if (!process.stdin.isTTY) throw new Error('请输入交互终端运行，Docker 需要 -it；密码不通过命令行传递');
  process.stdout.write('请输入管理员密码（不显示、不保存）：');
  return new Promise((resolve, reject) => {
    let value = '';
    process.stdin.setEncoding('utf8'); process.stdin.setRawMode(true); process.stdin.resume();
    const finish = () => { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.removeListener('data', handler); process.stdout.write('\n'); };
    const handler = chunk => {
      for (const char of chunk) {
        if (char === '\u0003') { finish(); reject(new Error('已取消')); return; }
        if (char === '\r' || char === '\n') { finish(); resolve(value); return; }
        if (char === '\u007f' || char === '\b') value = [...value].slice(0, -1).join('');
        else if (char >= ' ') value += char;
      }
    };
    process.stdin.on('data', handler);
  });
}
async function adminClient(options) {
  const base = (options['base-url'] || 'http://127.0.0.1:3000').replace(/\/$/, '');
  const url = new URL(base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('base-url 必须是站点根地址');
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('远程后台请使用 HTTPS');
  const login = await request(base + '/api/login', { admin: true, body: { username: options.username || 'admin', password: await passwordPrompt() } });
  const cookie = login.headers.getSetCookie().find(x => x.startsWith('auth='))?.split(';')[0];
  if (!cookie) throw new Error('登录没有返回 auth Cookie，请确认账号和密码');
  async function call(route, body) {
    return JSON.parse((await request(base + route, { admin: true, cookie, body })).data.toString('utf8'));
  }
  return {
    base,
    async sources() {
      const result = await call('/api/admin/config');
      if (!['owner', 'admin'].includes(result.Role) || !Array.isArray(result.Config?.SourceConfig)) throw new Error('无法读取管理员源配置');
      return result.Config.SourceConfig;
    },
    async change(body) { if ((await call('/api/admin/source', body)).ok !== true) throw new Error('后台未确认操作成功'); },
  };
}
async function scan(options, work) {
  const sources = await candidates(options.input);
  const workers = integer(options.workers, 3, 1, 4);
  const report = { version: 1, created_at: Date.now(), origin: options.input || DISCUSSION, keyword: options.keyword || '西游记', complete: false, sources: [] };
  const file = path.join(work, 'report.json'); save(file, report);
  console.log(`候选 ${sources.length} 个，并发 ${workers}，只检测，不改后台。`);
  let cursor = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (cursor < sources.length) {
      const source = sources[cursor++];
      const result = await checkSource(source, report.keyword);
      report.sources.push(result); save(file, report);
      console.log(`[${result.status}] ${result.name}：${result.reason}`);
    }
  }));
  report.sources.sort((a, b) => (a.status !== 'PASS') - (b.status !== 'PASS') || (a.search_ms ?? Infinity) - (b.search_ms ?? Infinity));
  report.complete = true; save(file, report);
  console.log(`抽查通过 ${report.sources.filter(x => x.status === 'PASS').length} 个，报告：${file}`);
}
async function apply(options, work) {
  const limit = integer(options.limit, 5, 1, 20);
  const report = read(path.join(work, 'report.json'));
  if (!report.complete || !Number.isFinite(report.created_at) || Date.now() - report.created_at > 86400000) throw new Error('报告不完整或超过 24 小时，请重新 scan');
  const admin = await adminClient(options);
  const existing = await admin.sources();
  const seen = new Set(existing.map(x => canonical(x.api)));
  const id = new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8);
  const chosen = [];
  for (const row of report.sources) {
    if (row.status !== 'PASS' || seen.has(canonical(row.api))) continue;
    await publicUrl(row.api);
    chosen.push({ key: `probe_${id}_${createHash('sha256').update(row.api).digest('hex').slice(0, 10)}`, name: row.name, api: row.api });
    seen.add(canonical(row.api));
    if (chosen.length >= limit) break;
  }
  if (!chosen.length) { console.log('没有需要导入的新源。'); return; }
  const file = path.join(work, `batch-${id}.json`);
  const batch = { version: 1, base_url: admin.base, before_sources: existing, planned: chosen, added: [], removed: [], state: 'applying' };
  save(file, batch);
  console.log(`原源配置及撤销清单已落盘：${file}`);
  try {
    for (const source of chosen) {
      if ((await admin.sources()).some(x => canonical(x.api) === canonical(source.api))) continue;
      await admin.change({ action: 'add', ...source });
      if (!(await admin.sources()).some(x => x.key === source.key && x.api === source.api)) throw new Error('导入后读回验证失败');
      batch.added.push(source.key); save(file, batch);
      console.log(`已添加并启用：${source.name}`);
    }
    batch.state = 'applied'; save(file, batch);
  } catch (error) {
    console.error(`可能已有部分源生效。请保留批次文件，用 undo --batch ${file} 撤销。`);
    throw error;
  }
  console.log(`完成，无需重启。撤销参数：undo --batch ${file}`);
}
async function undo(options) {
  if (!options.batch) throw new Error('缺少 --batch 批次文件路径');
  const file = path.resolve(options.batch), batch = read(file);
  if (batch.base_url !== (options['base-url'] || 'http://127.0.0.1:3000').replace(/\/$/, '')) throw new Error('后台地址与批次不一致');
  const admin = await adminClient(options);
  const oldKeys = new Set(batch.before_sources.map(x => x.key));
  const conflicts = [];
  for (const source of batch.planned) {
    if (oldKeys.has(source.key) || !source.key.startsWith('probe_')) throw new Error('批次异常，拒绝修改原有源');
    const current = (await admin.sources()).find(x => x.key === source.key);
    if (!current) continue;
    if (current.from !== 'custom' || current.api !== source.api || current.name !== source.name || current.detail) { conflicts.push(source.key); continue; }
    await admin.change({ action: 'delete', key: source.key });
    if ((await admin.sources()).some(x => x.key === source.key)) throw new Error('撤销读回验证失败，可用同一批次重试');
    if (!batch.removed.includes(source.key)) batch.removed.push(source.key);
    save(file, batch); console.log(`已撤销：${source.name}`);
  }
  batch.state = conflicts.length ? 'undo_conflicts' : 'undone'; save(file, batch);
  if (conflicts.length) throw new Error('以下源已被另行修改，保留供手动处理：' + conflicts.join(', '));
  console.log('撤销完成，只删除本批次新增源，不恢复整个数据库，无需重启。');
}
function integer(value, fallback, min, max) {
  const number = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw new Error(`数字参数必须在 ${min}～${max} 之间`);
  return number;
}
async function main() {
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('需要 Node.js 20+；请用配套 Docker 启动脚本');
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help') {
    console.log('用法：node source-manager.cjs scan [--input sources.txt] [--keyword 西游记] [--workers 3]\n      node source-manager.cjs apply [--limit 5] [--username admin]\n      node source-manager.cjs undo --batch source-check/batch-xxx.json\n通用：--work-dir source-check；后台：--base-url http://127.0.0.1:3000');
    return;
  }
  if (!['scan', 'apply', 'undo'].includes(command)) throw new Error('只支持 scan / apply / undo');
  const allowed = new Set(['work-dir', ...(command === 'scan' ? ['input', 'keyword', 'workers'] : ['username', 'base-url', command === 'apply' ? 'limit' : 'batch'])]);
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].replace(/^--/, '');
    if (!args[i].startsWith('--') || !allowed.has(key) || args[i + 1] === undefined || args[i + 1].startsWith('--')) throw new Error('未知或缺值参数：' + args[i]);
    options[key] = args[i + 1];
  }
  process.umask(0o077);
  const work = path.resolve(options['work-dir'] || 'source-check');
  fs.mkdirSync(work, { recursive: true, mode: 0o700 });
  const lock = path.join(work, '.lock');
  let fd;
  try { fd = fs.openSync(lock, 'wx', 0o600); }
  catch { throw new Error(`工作目录已锁定；确认没有脚本运行后才能删除 ${lock}`); }
  fs.closeSync(fd);
  const cleanup = () => { try { fs.unlinkSync(lock); } catch {} };
  const interrupted = () => { cleanup(); console.error('已中断；保留批次文件以便撤销。'); process.exit(130); };
  process.once('SIGINT', interrupted); process.once('SIGTERM', interrupted);
  try { await ({ scan, apply, undo })[command](options, work); }
  finally { cleanup(); process.removeListener('SIGINT', interrupted); process.removeListener('SIGTERM', interrupted); }
}
main().catch(error => { console.error('错误：' + error.message); process.exitCode = 1; });
