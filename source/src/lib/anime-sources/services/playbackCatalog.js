import { ApiError } from '../utils/errors.js';
import { TTLCache } from './cache.js';
import { titleKey } from '../adapters/resourceProvider.js';
export class PlaybackCatalog {
  constructor(manager, providers, config) {
    this.manager = manager;
    this.providers = providers;
    this.config = config;
    this.cache = new TTLCache(config.cacheMax);
  }
  async search(keyword) {
    return this.manager.search(keyword, 'yinhua');
  }
  async entry(id, otageLink) {
    if (!/^[1-9]\d{0,15}$/.test(id))
      throw new ApiError('INVALID_INPUT', '作品 ID 无效', 400);
    // Cache bounded normalized playback data; remote cover/content never enters this catalog.
    return this.cache.remember(
      JSON.stringify([id, otageLink || '']),
      this.config.ttls.search,
      async () => {
        const [anime, baseEpisodes] = await Promise.all([
          this.manager.call('yinhua', 'detail', id),
          this.manager.call('yinhua', 'episodes', id),
        ]);
        const episodes = baseEpisodes.map((ep) => ({
          ...ep,
          alternatives: ep.alternatives.map((line) => ({
            ...line,
            id: `yinhua-${line.id}`,
            provider: 'yinhua',
            episodeId: line.id,
            name: `樱花 · ${line.name}`,
          })),
        }));
        const episodeMap = new Map(episodes.map((ep) => [ep.episode, ep]));
        const targetEpisode = (ep) => {
          let target = episodeMap.get(ep.episode);
          if (!target) {
            target = {
              id: `${id}-episode-${ep.episode}`,
              source: 'yinhua',
              episode: ep.episode,
              title: ep.title,
              alternatives: [],
            };
            episodeMap.set(ep.episode, target);
            episodes.push(target);
          }
          return target;
        };
        const results = await Promise.allSettled(
          this.providers.map((provider) => provider.match(anime))
        );
        const warnings = [];
        const matching = [];
        const media = new Map();
        for (let index = 0; index < results.length; index++) {
          const result = results[index];
          const definition = this.providers[index].definition;
          if (result.status === 'rejected') {
            warnings.push({
              source: definition.id,
              code: result.reason.code || 'SOURCE_OFFLINE',
            });
            continue;
          }
          if (!result.value) continue;
          matching.push({
            provider: definition.id,
            providerId: result.value.id,
          });
          for (const line of result.value.lines)
            for (const ep of line.episodes) {
              const target = targetEpisode(ep);
              const choice = {
                id: `${definition.id}-${ep.id}`,
                provider: definition.id,
                episodeId: ep.id,
                line: line.id,
                name: definition.name,
              };
              target.alternatives.push(choice);
              media.set(choice.id, {
                source: definition.id,
                url: ep.url,
                type: ep.type,
                line: line.id,
                headers: { 'User-Agent': this.config.userAgent },
                referrerPolicy: 'no-referrer',
              });
            }
        }
        if (otageLink) {
          const otage = this.manager.get('otage');
          const [record] = await otage.search(otageLink);
          if (
            titleKey(record.title) !== titleKey(anime.title) ||
            !anime.year ||
            record.year !== anime.year
          )
            throw new ApiError(
              'INVALID_INPUT',
              'otage 作品名称或年份与樱花不一致，不能合并',
              400
            );
          for (const ep of await otage.getEpisodes(record.id)) {
            const target = targetEpisode(ep);
            for (const line of ep.alternatives)
              target.alternatives.push({
                ...line,
                id: `otage-${line.id}`,
                provider: 'otage',
                episodeId: line.id,
                name: `otage · ${line.name}`,
              });
          }
        }
        episodes.sort((a, b) => a.episode - b.episode);
        return { anime, episodes, warnings, matching, media };
      }
    );
  }
  async getAnime(id, otageLink) {
    const { media, matching, ...entry } = await this.entry(id, otageLink);
    return entry;
  }
  async play(id, choiceId, otageLink) {
    const entry = await this.entry(id, otageLink);
    const choice = entry.episodes
      .flatMap((ep) => ep.alternatives)
      .find((line) => line.id === choiceId);
    if (!choice) throw new ApiError('NOT_FOUND', '该播放线路不属于此作品', 404);
    if (['yinhua', 'otage'].includes(choice.provider))
      return this.manager.call(choice.provider, 'play', choice.episodeId);
    return entry.media.get(choice.id);
  }
}
