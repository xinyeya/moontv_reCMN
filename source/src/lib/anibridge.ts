import { getAnimeCatalog } from '@/lib/anime-sources/index.js';

export async function searchAnime(keyword: string) {
  return (await getAnimeCatalog().search(keyword)).data;
}
export async function getAnimeDetail(id: string, otage?: string) {
  return getAnimeCatalog().getAnime(id, otage);
}
export async function getAnimePlayback(
  id: string,
  choiceId: string,
  otage?: string
) {
  return getAnimeCatalog().play(id, choiceId, otage);
}
export function animeErrorStatus(error: unknown): number {
  const status = (error as { status?: number })?.status;
  return typeof status === 'number' && status >= 400 && status <= 599
    ? status
    : 502;
}
