import { createHash, createDecipheriv } from 'node:crypto';
import { load } from 'cheerio';
import { ApiError } from './errors.js';
// Reproduce the public player's URL-envelope decoding, not media DRM.
// Never execute scripts obtained from a source website.
export function decodeYinhuaPlayer(html) {
  try {
    const $ = load(html);
    const order = $('meta[charset="UTF-8"]').attr('id')?.replace(/^now_/, '');
    const letters = $('meta[name="viewport"]').attr('id')?.replace(/^now_/, '');
    const cipher = html.match(/"url"\s*:\s*"([^"\n]+)"/)?.[1];
    if (!order || !letters || order.length !== letters.length || !/^\d{10}$/.test(order) || !cipher) throw Error();
    const sorted = [...order].map((id, index) => ({ id: Number(id), letter: letters[index] })).sort((a,b) => a.id - b.id).map(p => p.letter).join('');
    const hash = createHash('md5').update(sorted + 'lemon').digest('hex');
    const decipher = createDecipheriv('aes-128-cbc', Buffer.from(hash.slice(16)), Buffer.from(hash.slice(0,16)));
    const value = Buffer.concat([decipher.update(cipher, 'base64'), decipher.final()]).toString('utf8');
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error();
    return url.href;
  } catch { throw new ApiError('PLAY_URL_NOT_FOUND', '源站播放器格式已变化或未返回媒体地址'); }
}
export function readPlayerData(html) {
  try {
    const raw = html.match(/var\s+player_\w+\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/)?.[1];
    if (!raw) throw Error();
    const data = JSON.parse(raw);
    if (data.trysee || Number(data.points) > 0) throw new ApiError('AUTH_REQUIRED', '源站仅提供试看或需要付费权限', 403);
    return data;
  } catch (error) { if (error instanceof ApiError) throw error; throw new ApiError('PLAY_URL_NOT_FOUND', '无法读取源站播放信息'); }
}
