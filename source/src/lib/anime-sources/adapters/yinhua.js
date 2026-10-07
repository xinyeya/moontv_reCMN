import { load } from 'cheerio';
import { AnimeSource } from './base.js';
import { ApiError } from '../utils/errors.js';
import { TTLCache } from '../services/cache.js';
import { decodeYinhuaPlayer, readPlayerData } from '../utils/playerEnvelope.js';
const valid = id => { if (!/^[1-9]\d{0,15}$/.test(String(id))) throw new ApiError('INVALID_INPUT', '作品 ID 无效', 400); return String(id); };
export class YinhuaSource extends AnimeSource {
  id = 'yinhua'; name = '樱花动漫';
  constructor(request, config) { super(); this.request = request; this.config = config; this.pages = new TTLCache(config.cacheMax); this.base = config.yinhuaBase; }
  async page(path) {
    try { return await this.request(new URL(path, this.base).href, this.base); }
    catch (error) {
      if (!['SOURCE_OFFLINE','SOURCE_TIMEOUT'].includes(error.code)) throw error;
      const mirror = this.base.includes('.xyz') ? 'https://www.yinhuadm.cc' : 'https://www.yinhuadm.xyz';
      return this.request(new URL(path, mirror).href, mirror);
    }
  }
  async calendar() {
    return this.pages.remember('calendar', this.config.ttls.search, async () => {
      const $ = load(await this.page('/label/week.html'));
      const days = { '周一': 'Mon', '周二': 'Tue', '周三': 'Wed', '周四': 'Thu', '周五': 'Fri', '周六': 'Sat', '周日': 'Sun' };
      const tabs = $('.module-tab-week .module-tab-item'), lists = $('.module-main.tab-list');
      if (tabs.length !== 7 || lists.length !== 7) throw new ApiError('SOURCE_OFFLINE', '樱花周表结构已变化');
      return tabs.map((index, tab) => ({
        weekday: { en: days[$(tab).text().trim()] },
        items: lists.eq(index).find('a.module-poster-item[href^="/v/"]').map((_, item) => {
          const node = $(item), id = node.attr('href')?.match(/\/v\/(\d+)\.html/)?.[1];
          const title = node.attr('title') || node.find('.module-poster-item-title').text().trim();
          const cover = node.find('img').attr('data-original') || node.find('img').attr('src');
          if (!id || !title || !cover) return null;
          const url = new URL(cover, this.base).href;
          return { id: Number(id), name: title, name_cn: title, air_date: '', images: { large: url, common: url, medium: url, small: url, grid: url } };
        }).get(),
      })).get();
    });
  }
  async search(keyword) {
    const $ = load(await this.page(`/vch/${encodeURIComponent(keyword)}.html`));
    return $('.module-card-item').map((_, item) => {
      const node = $(item); const link = node.find('a[href^="/v/"]').first(); const id = link.attr('href')?.match(/\/v\/(\d+)\.html/)?.[1];
      const title = node.find('.module-card-item-title, h3').first().text().trim() || node.find('a[href^="/v/"]').filter((_,a) => !/^(HD|详情|立即播放|已完结|更新|第)/.test($(a).text().trim())).first().text().trim();
      if (!id || !title) return null;
      const cover = node.find('img').attr('data-original') || node.find('img').attr('src');
      const year = node.text().match(/\b(19\d{2}|20\d{2})\b/)?.[1];
      return { source: this.id, id, title, originalTitle: '', cover: cover ? new URL(cover, this.base).href : '', year: year ? Number(year) : null, type: 'anime', episodes: null };
    }).get();
  }
  async detail(id) {
    valid(id);
    return this.pages.remember(`detail:${id}`, this.config.ttls.detail, async () => {
      const $ = load(await this.page(`/v/${id}.html`)); const title = $('h1').first().text().trim();
      if (!title) throw new ApiError('NOT_FOUND', '作品不存在', 404);
      const lines = $('.module-play-list').map((line, item) => ({
        id: line + 1, name: $('.module-tab-item').eq(line).text().replace(/\d+\s*$/, '').trim() || `线路 ${line+1}`,
        episodes: $(item).find('a[href^="/p/"]').map((_,a) => {
          const href = $(a).attr('href'); const match = href?.match(/^\/p\/(\d+)-(\d+)-(\d+)\.html$/);
          if (!match || match[1] !== String(id)) return null;
          return { id: `${match[1]}-${match[2]}-${match[3]}`, episode: Number(match[3]), title: $(a).text().trim(), source: this.id, line: Number(match[2]) };
        }).get()
      })).get().filter(line => line.episodes.length);
      const cover = $('.module-info-poster img').attr('data-original') || $('.module-info-poster img').attr('src');
      const year = $('.module-info-tag a[href*="/year/"]').first().text().match(/\d{4}/)?.[0];
      return { anime: { source: this.id, id: String(id), title, originalTitle: '', cover: cover ? new URL(cover, this.base).href : '', description: $('.module-info-introduction').text().trim(), year: year ? Number(year) : null,
        status: /已完结|全\d+集/.test($('.module-info').text()) ? 'completed' : 'ongoing', episodeCount: Math.max(0, ...lines.map(l=>l.episodes.length)), lines: lines.map(({id,name,episodes})=>({id,name,episodeCount:episodes.length})) }, lines };
    });
  }
  async getAnime(id) { return (await this.detail(id)).anime; }
  async getEpisodes(id) {
    const { lines } = await this.detail(id);
    const episodes = new Map();
    for (const line of lines) for (const ep of line.episodes) {
      if (!episodes.has(ep.episode)) episodes.set(ep.episode, { ...ep, alternatives: [] });
      episodes.get(ep.episode).alternatives.push({ id: ep.id, line: line.id, name: line.name });
    }
    return [...episodes.values()].sort((a,b)=>a.episode-b.episode);
  }
  async getPlayUrl(episodeId) {
    if (!/^[1-9]\d{0,15}-[1-9]\d{0,3}-[1-9]\d{0,5}$/.test(episodeId)) throw new ApiError('INVALID_INPUT', '剧集 ID 无效', 400);
    const [animeId] = episodeId.split('-');
    const { lines } = await this.detail(animeId);
    if (!lines.some(l=>l.episodes.some(ep=>ep.id === episodeId))) throw new ApiError('NOT_FOUND', '剧集不存在', 404);
    const pageUrl = `${this.base}/p/${episodeId}.html`;
    const player = readPlayerData(await this.page(`/p/${episodeId}.html`));
    let url = player.url;
    if (typeof url !== 'string') throw new ApiError('PLAY_URL_NOT_FOUND', '源站未返回播放信息');
    if (url.startsWith('MCZY-')) {
      const frame = new URL('https://player.mcue.cc/yinhua/'); frame.searchParams.set('url', url); frame.searchParams.set('title', player.vod_data?.vod_name || '');
      url = decodeYinhuaPlayer(await this.request(frame.href, pageUrl));
    } else {
      if (Number(player.encrypt) === 1) url = decodeURIComponent(url);
      if (Number(player.encrypt) === 2) url = decodeURIComponent(Buffer.from(url, 'base64').toString('utf8'));
    }
    let parsed; try { parsed = new URL(url); } catch { throw new ApiError('PLAY_URL_NOT_FOUND', '未解析到实际媒体地址'); }
    const type = /\.m3u8$/i.test(parsed.pathname) ? 'hls' : /\.mp4$/i.test(parsed.pathname) ? 'mp4' : null;
    if (!type || !['http:','https:'].includes(parsed.protocol)) throw new ApiError('PLAY_URL_NOT_FOUND', '播放器未提供支持的媒体格式');
    return { source: this.id, url: parsed.href, type, headers: { 'User-Agent': this.config.userAgent }, referrerPolicy: 'no-referrer', line: Number(episodeId.split('-')[1]) };
  }
  async healthCheck() { const html = await this.page('/'); return /樱花动漫/.test(html); }
}
