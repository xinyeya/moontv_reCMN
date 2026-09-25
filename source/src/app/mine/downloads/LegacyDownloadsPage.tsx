'use client';

// 保留旧的网页下载记录实现，当前下载缓存入口改为直接打开安卓原生页面。

import { ArrowLeft, Download, HardDrive, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import PageLayout from '@/components/PageLayout';
import { isCineCastAvailable, openCineDownloads } from '@/lib/cast.client';
import { DownloadRecord } from '@/lib/types';

const STATUS_TEXT: Record<DownloadRecord['status'], string> = {
  queued: '等待下载',
  downloading: '下载中',
  paused: '已暂停',
  completed: '已下载',
  failed: '下载失败',
  deleted: '已删除',
};

// 暂时隐藏网页端最近下载记录，保留读取与渲染逻辑供以后重新开启。
const SHOW_RECENT_DOWNLOADS = false;

function formatBytes(value = 0) {
  if (!value || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${index === 0 ? Math.round(size) : size.toFixed(1)} ${units[index]}`;
}

export default function LegacyDownloadsPage() {
  const [records, setRecords] = useState<DownloadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [nativeAvailable, setNativeAvailable] = useState(false);

  useEffect(() => {
    setNativeAvailable(isCineCastAvailable());
    if (!SHOW_RECENT_DOWNLOADS) return;
    let cancelled = false;
    fetch('/api/downloads', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return [];
        return (await response.json()) as DownloadRecord[];
      })
      .then((data) => {
        if (!cancelled) setRecords(Array.isArray(data) ? data : []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openNative = () => {
    if (!openCineDownloads()) {
      alert('下载文件保存在猫影安卓客户端中，请在安卓客户端打开此页面。');
    }
  };

  return (
    <PageLayout activePath='/mine'>
      <div className='mx-auto max-w-3xl px-4 pb-10 pt-6 sm:px-8 sm:pt-12'>
        <Link
          href='/mine'
          className='mb-5 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-green-600'
        >
          <ArrowLeft className='h-4 w-4' /> 返回我的
        </Link>

        <h1 className='mb-2 text-2xl font-bold text-gray-900 dark:text-white'>
          下载缓存
        </h1>
        <p className='mb-6 text-sm text-gray-500 dark:text-gray-400'>
          离线视频文件保存在各自的安卓设备中；这里同步显示下载记录。
        </p>

        <div className='mb-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900'>
          <div className='flex items-center gap-3'>
            <div className='rounded-xl bg-green-50 p-3 text-green-600 dark:bg-green-950/40'>
              <HardDrive className='h-6 w-6' />
            </div>
            <div className='min-w-0 flex-1'>
              <p className='font-semibold text-gray-900 dark:text-white'>
                安卓原生下载管理
              </p>
              <p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                暂停/继续、本地播放、批量删除、空间管理和 Wi‑Fi 下载都在这里操作。
              </p>
            </div>
          </div>
          <button
            type='button'
            onClick={openNative}
            className='mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3 font-medium text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60'
          >
            <Smartphone className='h-5 w-5' />
            {nativeAvailable ? '打开本机下载管理' : '请在猫影安卓客户端中打开'}
          </button>
        </div>

        {SHOW_RECENT_DOWNLOADS && (
          <div className='space-y-3'>
          <h2 className='text-base font-semibold text-gray-900 dark:text-white'>
            最近下载记录
          </h2>
          {loading ? (
            <div className='rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900'>
              正在读取…
            </div>
          ) : records.length === 0 ? (
            <div className='rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center dark:border-gray-700 dark:bg-gray-900'>
              <Download className='mx-auto mb-3 h-9 w-9 text-green-600' />
              <p className='font-semibold text-gray-900 dark:text-white'>暂无下载记录</p>
              <p className='mt-2 text-sm text-gray-500 dark:text-gray-400'>
                在影片播放页点击下载按钮即可创建离线任务。
              </p>
            </div>
          ) : (
            records.map((record) => (
              <div
                key={record.id}
                className='rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900'
              >
                <div className='flex items-start justify-between gap-4'>
                  <div className='min-w-0'>
                    <p className='truncate font-medium text-gray-900 dark:text-white'>
                      {record.title}
                      {record.episode_title ? ` · ${record.episode_title}` : ''}
                    </p>
                    <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                      {record.source_name || record.source} · {STATUS_TEXT[record.status]}
                    </p>
                  </div>
                  <span className='shrink-0 text-sm font-medium text-green-600'>
                    {record.status === 'completed'
                      ? '100%'
                      : `${Math.round(record.progress || 0)}%`}
                  </span>
                </div>
                <div className='mt-3 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800'>
                  <div
                    className='h-full rounded-full bg-green-600 transition-all'
                    style={{ width: `${Math.max(0, Math.min(100, record.status === 'completed' ? 100 : record.progress || 0))}%` }}
                  />
                </div>
                <p className='mt-2 text-xs text-gray-400'>
                  {formatBytes(record.downloaded_bytes)}
                  {record.total_bytes ? ` / ${formatBytes(record.total_bytes)}` : ''}
                </p>
              </div>
            ))
          )}
          </div>
        )}
      </div>
    </PageLayout>
  );
}
