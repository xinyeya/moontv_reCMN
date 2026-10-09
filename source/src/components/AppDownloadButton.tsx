'use client';

import { Download, Tv } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { isCineCastAvailable } from '@/lib/cast.client';

const AppDownloadButton = ({ compact = false }: { compact?: boolean }) => {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(!isCineCastAvailable());
  }, []);
  if (!visible) return null;
  return (
    <div className='flex shrink-0 items-center gap-1.5'>
      <a
        href='/app/maoying.apk'
        download
        title='下载猫影 App'
        aria-label='下载猫影 App'
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-700 dark:bg-green-600 dark:hover:bg-green-500 ${
          compact ? 'px-2 py-1.5 text-xs' : ''
        }`}
      >
        <Download className='h-4 w-4 shrink-0' />
        <span>{compact ? 'App' : '下载 App'}</span>
      </a>
      <Link
        href='/tv'
        title='下载云视听猫影 TV 版'
        aria-label='下载云视听猫影 TV 版'
        className='inline-flex items-center justify-center gap-1.5 rounded-lg border border-green-600/30 bg-green-600/10 px-2 py-1.5 text-xs font-medium text-green-700 transition-colors hover:bg-green-600/20 dark:text-green-400'
      >
        <Tv className='h-4 w-4 shrink-0' />
        <span>{compact ? 'TV版' : '下载 TV 版'}</span>
      </Link>
    </div>
  );
};

export default AppDownloadButton;
