import { load } from 'cheerio';
import { YinhuaSource } from './yinhua.js';
import { ApiError } from '../utils/errors.js';
import { readPlayerData } from '../utils/playerEnvelope.js';

export class OtageSource extends YinhuaSource {
  id = 'otage';
  name = 'AGE 动漫（otage）';
  constructor(request, config) {
    super(request, config);
    this.base = 'https://otage.cc';
  }
  async page(path) {
    return this.request(new URL(path, this.base).href, this.base);
  }
  async search(keyword) {
    let id;
    let requestedEpisodeId;
    if (/^[1-9]\d{0,15}$/.test(keyword)) id = keyword;
    else if (/^https?:\/\//.test(keyword)) {
      let url;
      try {
        url = new URL(keyword);
      } catch {
        throw new ApiError('INVALID_INPUT', '作品链接无效', 400);
      }
      if (
        !['https://otage.cc', 'https://www.otage.cc'].includes(url.origin) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        throw new ApiError(
          'INVALID_INPUT',
          '请使用 otage.cc 作品详情链接',
          400
        );
      id = url.pathname.match(
        /^\/index\.php\/vod\/detail\/id\/([1-9]\d{0,15})\.html$/
      )?.[1];
      if (!id) {
        const match = url.pathname.match(
          /^\/index\.php\/vod\/play\/id\/([1-9]\d{0,15})\/sid\/([1-9]\d{0,3})\/nid\/([1-9]\d{0,5})\.html$/
        );
        if (!match)
          throw new ApiError(
            'INVALID_INPUT',
            '请使用 otage.cc 详情或播放链接',
            400
          );
        id = match[1];
        requestedEpisodeId = `${match[1]}-${match[2]}-${match[3]}`;
      }
    }
    if (id) {
      const anime = await this.getAnime(id);
      return [
        {
          ...anime,
          episodes: anime.episodeCount,
          ...(requestedEpisodeId ? { requestedEpisodeId } : {}),
        },
      ];
    }
    let html;
    try {
      html = await this.page(
        `/index.php/vod/search.html?wd=${encodeURIComponent(keyword)}`
      );
    } catch (error) {
      if (error.code === 'AUTH_REQUIRED')
        throw new ApiError(
          'AUTH_REQUIRED',
          'otage 站内搜索要求验证码，请在源站搜索后粘贴作品详情链接或作品 ID',
          403
        );
      throw error;
    }
    const $ = load(html);
    const results = new Map();
    $('a[href*="/vod/detail/id/"]').each((_, item) => {
      const node = $(item);
      const id = node
        .attr('href')
        ?.match(/\/vod\/detail\/id\/(\d+)\.html$/)?.[1];
      const title = node.attr('title') || node.text().trim();
      if (!id || !title) return;
      const cover =
        node.find('img').attr('data-original') ||
        node.find('img').attr('data-src');
      if (!results.has(id))
        results.set(id, {
          source: this.id,
          id,
          title,
          cover: cover ? new URL(cover, this.base).href : '',
          year: null,
          type: 'anime',
          episodes: null,
        });
    });
    return [...results.values()];
  }
  async detail(id) {
    if (!/^[1-9]\d{0,15}$/.test(String(id)))
      throw new ApiError('INVALID_INPUT', '作品 ID 无效', 400);
    return this.pages.remember(
      `detail:${id}`,
      this.config.ttls.detail,
      async () => {
        const $ = load(await this.page(`/index.php/vod/detail/id/${id}.html`));
        const title = $('.this-desc-title').first().text().trim();
        if (!title) throw new ApiError('NOT_FOUND', '作品不存在', 404);
        const lines = $('.anthology-list-box')
          .map((index, item) => {
            const label = $('.anthology-tab .swiper-slide').eq(index).clone();
            label.find('.badge').remove();
            const episodes = $(item)
              .find('a[href*="/vod/play/id/"]')
              .map((_, a) => {
                const match = $(a)
                  .attr('href')
                  ?.match(
                    /^\/index\.php\/vod\/play\/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)\.html$/
                  );
                if (!match || match[1] !== String(id)) return null;
                return {
                  source: this.id,
                  id: `${match[1]}-${match[2]}-${match[3]}`,
                  line: Number(match[2]),
                  episode: Number(match[3]),
                  title: $(a).text().trim(),
                };
              })
              .get();
            return {
              id: episodes[0]?.line,
              name: label.text().trim() || `线路 ${index + 1}`,
              episodes,
            };
          })
          .get()
          .filter((line) => line.episodes.length);
        const info = $('.this-desc-info').text();
        const cover = $('.this-pic-bj')
          .attr('style')
          ?.match(/url\(['"]?([^'")]+)['"]?\)/)?.[1];
        return {
          anime: {
            source: this.id,
            id: String(id),
            title,
            originalTitle: '',
            cover: cover ? new URL(cover, this.base).href : '',
            description: $('.this-desc .text')
              .text()
              .replace(/^\s*描述[:：]/, '')
              .trim(),
            year: Number(info.match(/\b(19\d{2}|20\d{2})\b/)?.[1]) || null,
            status: /已完结|全\d+集/.test(info) ? 'completed' : 'ongoing',
            episodeCount: Math.max(
              0,
              ...lines.map((line) => line.episodes.length)
            ),
            lines: lines.map((line) => ({
              id: line.id,
              name: line.name,
              episodeCount: line.episodes.length,
            })),
          },
          lines,
        };
      }
    );
  }
  async getPlayUrl(episodeId) {
    if (!/^[1-9]\d{0,15}-[1-9]\d{0,3}-[1-9]\d{0,5}$/.test(episodeId))
      throw new ApiError('INVALID_INPUT', '剧集 ID 无效', 400);
    const [id, sid, nid] = episodeId.split('-');
    const { lines } = await this.detail(id);
    if (!lines.some((line) => line.episodes.some((ep) => ep.id === episodeId)))
      throw new ApiError('NOT_FOUND', '剧集不存在', 404);
    const player = readPlayerData(
      await this.page(`/index.php/vod/play/id/${id}/sid/${sid}/nid/${nid}.html`)
    );
    let url = player.url;
    try {
      if (Number(player.encrypt) === 1) url = decodeURIComponent(url);
      if (Number(player.encrypt) === 2)
        url = decodeURIComponent(Buffer.from(url, 'base64').toString('utf8'));
      const parsed = new URL(url);
      const type = /\.m3u8$/i.test(parsed.pathname)
        ? 'hls'
        : /\.mp4$/i.test(parsed.pathname)
        ? 'mp4'
        : null;
      if (
        !type ||
        !['https:', 'http:'].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password
      )
        throw Error();
      return {
        source: this.id,
        url: parsed.href,
        type,
        headers: { 'User-Agent': this.config.userAgent },
        referrerPolicy: 'no-referrer',
        line: Number(sid),
      };
    } catch {
      throw new ApiError(
        'PLAY_URL_NOT_FOUND',
        '此线路未提供直接媒体地址，请切换线路'
      );
    }
  }
  async healthCheck() {
    return /AGE动漫/.test(await this.page('/'));
  }
}
