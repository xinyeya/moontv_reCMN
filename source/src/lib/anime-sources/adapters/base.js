export class AnimeSource {
  async search(keyword) { throw new Error('search must be implemented'); }
  async getAnime(id) { throw new Error('getAnime must be implemented'); }
  async getEpisodes(id) { throw new Error('getEpisodes must be implemented'); }
  async getPlayUrl(episodeId) { throw new Error('getPlayUrl must be implemented'); }
  async healthCheck() { return false; }
}
