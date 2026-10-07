/* eslint-disable @typescript-eslint/no-explicit-any */
import { getAnimeCatalog } from '@/lib/anime-sources/index.js';
import type { SearchResult } from './types';
export const animeSites = [
  { key: 'anime-yinhua', name: '樱花动漫', api: 'internal:yinhua' },
  ...[2, 3].map(line => ({ key: `anime-yinhua-${line}`, name: `樱花线路 ${line}`, api: `internal:yinhua-${line}` })),
  ...['ruyi', 'baofeng', 'liangzi', 'feifan', 'jisu'].map((key, i) => ({
    key: `anime-${key}`, name: ['如意动漫', '暴风动漫', '量子动漫', '非凡动漫', '极速动漫'][i], api: `internal:${key}`,
  })),
];
export async function animeDetail(source: string, id: string): Promise<SearchResult> {
  const entry = await getAnimeCatalog().entry(id);
  const rawProvider = source.replace(/^anime-/, '');
  const line = rawProvider.match(/^yinhua-(\d+)$/)?.[1];
  const provider = line ? 'yinhua' : rawProvider;
  const selected = entry.episodes.flatMap((episode: any) => {
    const choice = episode.alternatives.find((item: any) => item.provider === provider && (!line || Number(item.line) === Number(line)));
    const media = choice ? entry.media.get(choice.id) : undefined;
    return [{ number: episode.episode, title: episode.title || `第${episode.episode}集`, url: choice ? (media?.url || `/api/enhanced/anime/media/${id}/${choice.id}.m3u8`) : '' }];
  });
  if (!selected.some((item: any) => item.url)) throw new Error('该来源没有匹配的剧集');
  const numbered = Array.from({ length: Math.max(...selected.map((item: any) => item.number)) }, (_, i) => selected.find((item: any) => item.number === i + 1) || { title: `第${i + 1}集`, url: '' });
  return {
    id, source, source_name: animeSites.find(site => site.key === source)?.name || '樱花动漫',
    title: entry.anime.title, poster: entry.anime.cover, year: entry.anime.year ? String(entry.anime.year) : 'unknown',
    desc: entry.anime.description, type_name: '动漫',
    episodes: numbered.map((item: any) => item.url), episodes_titles: numbered.map((item: any) => item.title),
  };
}
export async function* searchAnimeSource(source: string, query: string) {
  const records = (await getAnimeCatalog().search(query)).data;
  for (const record of records) {
    try { yield [await animeDetail(source, record.id)]; }
    catch (error) { if (source === 'anime-yinhua') throw error; }
  }
}
