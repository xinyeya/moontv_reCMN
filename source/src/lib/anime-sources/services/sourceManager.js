import { ApiError } from '../utils/errors.js';
export class SourceManager {
  constructor(sources, cache, ttls) { this.sources = new Map(sources.map(s => [s.id, s])); this.cache = cache; this.ttls = ttls; }
  get(id) { const source = this.sources.get(id); if (!source) throw new ApiError('NOT_FOUND', '来源不存在或未启用', 404); return source; }
  call(sourceId, kind, value) {
    const source = this.get(sourceId);
    const method = { search: 'search', detail: 'getAnime', episodes: 'getEpisodes', play: 'getPlayUrl' }[kind];
    return this.cache.remember(JSON.stringify([sourceId, kind, value]), this.ttls[kind], () => source[method](value));
  }
  async search(keyword, sourceId) {
    if (sourceId) return { data: await this.call(sourceId, 'search', keyword) };
    if (!this.sources.size) throw new ApiError('SOURCE_OFFLINE', '没有启用的来源', 503);
    const ids = [...this.sources.keys()];
    const results = await Promise.allSettled(ids.map(id => this.call(id, 'search', keyword)));
    if (results.every(r => r.status === 'rejected')) throw results[0].reason;
    return { data: results.flatMap(r => r.status === 'fulfilled' ? r.value : []),
      warnings: results.flatMap((r, i) => r.status === 'rejected' ? [{ source: ids[i], code: r.reason.code || 'UNKNOWN_ERROR' }] : []) };
  }
  async health() {
    return Promise.all([...this.sources.values()].map(async source => {
      const state = await this.cache.remember(`health:${source.id}`, 30000, async () => {
        try { return { status: await source.healthCheck() ? 'online' : 'offline' }; }
        catch (error) { return { status: 'offline', error: { code: error.code || 'UNKNOWN_ERROR' } }; }
      });
      return { id: source.id, name: source.name, enabled: true, ...state };
    }));
  }
}
