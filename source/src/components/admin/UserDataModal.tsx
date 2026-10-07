/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';

type Tab = 'history' | 'favorites' | 'downloads' | 'activity';

interface UserData {
  canViewLoginIp?: boolean;
  user: {
    username: string;
    createdAt?: number;
    lastLoginAt?: number;
    lastLoginDevice?: string;
  };
  summary: Record<string, number>;
  playRecords: any[];
  favorites: any[];
  downloads: any[];
  activities: any[];
}

function formatTime(value?: number) {
  return value ? new Date(value).toLocaleString('zh-CN') : '—';
}

function deviceText(device?: string) {
  if (device === 'android') return '安卓';
  if (device === 'pc') return 'PC';
  return device ? '其他' : '未知';
}

export function UserDataModal({
  username,
  onClose,
}: {
  username: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<UserData | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('history');

  useEffect(() => {
    fetch(`/api/admin/user-data?username=${encodeURIComponent(username)}`, {
      cache: 'no-store',
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || '读取失败');
        setData(result);
      })
      .catch((reason) =>
        setError(reason instanceof Error ? reason.message : '读取失败')
      );
  }, [username]);

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'history', label: '观影历史', count: data?.playRecords.length || 0 },
    { key: 'favorites', label: '收藏影片', count: data?.favorites.length || 0 },
    { key: 'downloads', label: '下载记录', count: data?.downloads.length || 0 },
    { key: 'activity', label: '行为日志', count: data?.activities.length || 0 },
  ];

  const renderRows = () => {
    const rows =
      tab === 'history'
        ? data?.playRecords
        : tab === 'favorites'
        ? data?.favorites
        : tab === 'downloads'
        ? data?.downloads
        : data?.activities;

    if (!rows?.length) {
      return <div className='py-12 text-center text-gray-500'>暂无数据</div>;
    }

    return (
      <div className='divide-y divide-gray-200 dark:divide-gray-700'>
        {rows.map((item, index) => {
          const title = item.title || item.action || '未知记录';
          const source =
            item.source_name || item.source || item.key?.split('+')[0];
          const time = item.updated_at || item.save_time || item.created_at;
          return (
            <div key={item.id || item.key || index} className='flex gap-3 py-3'>
              {item.cover && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.cover}
                  alt=''
                  className='h-16 w-11 shrink-0 rounded object-cover bg-gray-200'
                />
              )}
              <div className='min-w-0 flex-1'>
                <div className='truncate font-medium text-gray-900 dark:text-gray-100'>
                  {title}
                  {item.episode_title
                    ? ` · ${item.episode_title}`
                    : item.index
                    ? ` · 第${item.index}集`
                    : ''}
                </div>
                <div className='mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500'>
                  {source && <span>来源：{source}</span>}
                  <span>设备：{deviceText(item.device)}</span>
                  <span>时间：{formatTime(time)}</span>
                  {data?.canViewLoginIp &&
                    item.action === 'login' &&
                    item.ip && <span>登录 IP：{item.ip}</span>}
                  {typeof item.progress === 'number' && (
                    <span>进度：{Math.round(item.progress)}%</span>
                  )}
                  {item.status && <span>状态：{item.status}</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className='fixed inset-0 z-[2000] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm'>
      <div className='flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-gray-900'>
        <div className='flex items-start justify-between border-b border-gray-200 p-5 dark:border-gray-700'>
          <div>
            <h3 className='text-xl font-bold'>{username} 的用户数据</h3>
            {data && (
              <p className='mt-1 text-xs text-gray-500'>
                注册：{formatTime(data.user.createdAt)} {' · '} 最后登录：
                {formatTime(data.user.lastLoginAt)}（
                {deviceText(data.user.lastLoginDevice)}）
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className='rounded-full p-2 hover:bg-gray-100 dark:hover:bg-gray-800'
          >
            <X size={20} />
          </button>
        </div>

        <div className='flex gap-2 overflow-x-auto border-b border-gray-200 px-5 py-3 dark:border-gray-700'>
          {tabs.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-sm ${
                tab === item.key
                  ? 'bg-green-600 text-white'
                  : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
              }`}
            >
              {item.label}（{item.count}）
            </button>
          ))}
        </div>

        <div className='overflow-y-auto px-5 py-2'>
          {error ? (
            <div className='py-12 text-center text-red-600'>{error}</div>
          ) : !data ? (
            <div className='py-12 text-center text-gray-500'>加载中...</div>
          ) : (
            renderRows()
          )}
        </div>
      </div>
    </div>
  );
}
