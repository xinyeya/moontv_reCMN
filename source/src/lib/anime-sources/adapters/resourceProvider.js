import { ApiError } from '../utils/errors.js';
import { TTLCache } from '../services/cache.js';
export const providerDefinitions = [
  {
    id: 'ruyi',
    name: '如意',
    from: 'rym3u8',
    endpoint: 'https://cj.rycjapi.com/api.php/provide/vod/',
  },
  {
    id: 'baofeng',
    name: '暴风',
    from: 'bfzym3u8',
    endpoint: 'https://macapi1.com/maccms/json/baofeng/',
    mode: 'videolist',
  },
  {
    id: 'liangzi',
    name: '量子',
    from: 'lzm3u8',
    endpoint: 'https://cj.lziapi.com/api.php/provide/vod/',
  },
  {
    id: 'feifan',
    name: '非凡',
    from: 'ffm3u8',
    endpoint: 'https://api.ffzyapi.com/api.php/provide/vod/',
  },
  {
    id: 'jisu',
    name: '极速',
    from: 'jsm3u8',
    endpoint: 'https://jszyapi.com/api.php/provide/vod/from/jsm3u8/at/json/',
  },
];
export const titleKey = (value) =>
  String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '');
export function parseProviderRecords(data, definition) {
  if (
    Number(data.code) !== 1 ||
    !Array.isArray(data.list) ||
    data.list.length > 1000
  )
    throw new ApiError('SOURCE_OFFLINE', '采集接口格式变化');
  return data.list
    .filter(
      (v) =>
        /动漫|动画/.test(v.type_name || '') &&
        !/解说|预告/.test(v.type_name || '') &&
        /^[1-9]\d{0,15}$/.test(String(v.vod_id))
    )
    .map((v) => {
      const groups = String(v.vod_play_url || '').split('$$$');
      const from = String(v.vod_play_from || '').split('$$$');
      const lines = from.flatMap((code, lineIndex) => {
        if (code !== definition.from) return [];
        const seen = new Set();
        const episodes = (groups[lineIndex] || '')
          .split('#')
          .flatMap((pair) => {
            const delimiter = pair.indexOf('$');
            if (delimiter < 0) return [];
            const title = pair.slice(0, delimiter);
            let url;
            try {
              url = new URL(pair.slice(delimiter + 1));
            } catch {
              return [];
            }
            if (
              !['http:', 'https:'].includes(url.protocol) ||
              url.username ||
              url.password ||
              !/\.(m3u8|mp4)$/i.test(url.pathname)
            )
              return [];
            const match = title.match(/^(?:第\s*)?(\d{1,6})(?:\s*[集话期]|$)/);
            // Standalone films can have a single HD entry; do not guess series episode numbers.
            const episode = match
              ? Number(match[1])
              : /^(HD|BD|正片|全集)(?:[\s\w\u4e00-\u9fff]*)$/i.test(title) &&
                !groups[lineIndex].includes('#')
              ? 1
              : null;
            if (!episode || seen.has(episode)) return [];
            seen.add(episode);
            return [
              {
                source: definition.id,
                id: `${v.vod_id}-${lineIndex + 1}-${episode}`,
                line: lineIndex + 1,
                episode,
                title,
                url: url.href,
                type: /\.m3u8$/i.test(url.pathname) ? 'hls' : 'mp4',
              },
            ];
          });
        return episodes.length
          ? [{ id: lineIndex + 1, name: definition.name, episodes }]
          : [];
      });
      // Only matching keys and playback data survive; discard upstream artwork and descriptions.
      return {
        id: String(v.vod_id),
        title: String(v.vod_name || ''),
        year: Number(v.vod_year) || null,
        lines,
      };
    })
    .filter((v) => v.lines.length);
}
export class ResourceProvider {
  constructor(definition, request, config) {
    this.definition = definition;
    this.request = request;
    this.config = config;
    this.cache = new TTLCache(config.cacheMax);
    this.nextRequestAt = 0;
  }
  async match(anime) {
    const records = await this.cache.remember(
      `search:${anime.title}`,
      this.config.ttls.search,
      async () => {
        const now = Date.now();
        const wait = Math.max(0, this.nextRequestAt - now);
        if (wait > this.config.timeout)
          throw new ApiError('RATE_LIMIT', '采集接口等待队列已满', 429);
        this.nextRequestAt = now + wait + 1000;
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
        const url = new URL(this.definition.endpoint);
        url.searchParams.set('ac', this.definition.mode || 'detail');
        url.searchParams.set('wd', anime.title);
        let data;
        try {
          data = JSON.parse(await this.request(url.href));
        } catch (error) {
          if (error instanceof ApiError) throw error;
          throw new ApiError('SOURCE_OFFLINE', '采集接口响应无效');
        }
        return parseProviderRecords(data, this.definition);
      }
    );
    const exact = records.filter(
      (record) =>
        titleKey(record.title) === titleKey(anime.title) &&
        anime.year &&
        record.year === anime.year
    );
    return exact.length === 1 ? exact[0] : null;
  }
}
