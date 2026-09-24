'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import {
  Favorite,
  getAllFavorites,
  getAllPlayRecords,
  PlayRecord,
  subscribeToDataUpdates,
} from '@/lib/db.client';

import PageLayout from './PageLayout';
import VideoCard from './VideoCard';

type LibraryItem = {
  key: string;
  source: string;
  id: string;
  favorite?: Favorite;
  record?: PlayRecord;
};

export default function MineLibrary({ kind }: { kind: 'favorites' | 'history' }) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const title = kind === 'favorites' ? '我的收藏' : '观影历史';

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = kind === 'favorites' ? await getAllFavorites() : await getAllPlayRecords();
        const mapped = Object.entries(data)
          .sort(([, a], [, b]) => b.save_time - a.save_time)
          .map(([key, value]) => {
            const split = key.indexOf('+');
            return {
              key,
              source: key.slice(0, split),
              id: key.slice(split + 1),
              ...(kind === 'favorites'
                ? { favorite: value as Favorite }
                : { record: value as PlayRecord }),
            };
          })
          .filter((item) => item.source && item.id);
        if (active) setItems(mapped);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const unsubscribe = subscribeToDataUpdates(
      kind === 'favorites' ? 'favoritesUpdated' : 'playRecordsUpdated',
      () => void load()
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [kind]);

  return (
    <PageLayout activePath='/mine'>
      <div className='mx-auto max-w-6xl px-4 pb-10 pt-6 sm:px-8 sm:pt-12'>
        <Link href='/mine' className='mb-5 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-green-600'>
          <ArrowLeft className='h-4 w-4' /> 返回我的
        </Link>
        <h1 className='mb-7 text-2xl font-bold text-gray-900 dark:text-white'>{title}</h1>
        {loading ? (
          <p className='text-gray-500'>正在加载…</p>
        ) : items.length === 0 ? (
          <div className='rounded-2xl border border-dashed border-gray-300 p-12 text-center text-gray-500 dark:border-gray-700'>
            {kind === 'favorites' ? '还没有收藏内容' : '还没有观影记录'}
          </div>
        ) : (
          <div className='grid grid-cols-3 gap-x-3 gap-y-10 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] sm:gap-x-8'>
            {items.map(({ key, source, id, favorite, record }) => (
              <VideoCard
                key={key}
                id={id}
                source={source}
                title={(favorite || record)?.title}
                poster={(favorite || record)?.cover}
                year={(favorite || record)?.year}
                source_name={(favorite || record)?.source_name}
                episodes={favorite?.total_episodes || record?.total_episodes}
                currentEpisode={record?.index}
                progress={record?.total_time ? (record.play_time / record.total_time) * 100 : 0}
                query={(favorite || record)?.search_title}
                from={kind === 'favorites' ? 'favorite' : 'playrecord'}
                type={(favorite?.total_episodes || record?.total_episodes || 0) > 1 ? 'tv' : ''}
                onDelete={() => setItems((current) => current.filter((item) => item.key !== key))}
              />
            ))}
          </div>
        )}
      </div>
    </PageLayout>
  );
}
