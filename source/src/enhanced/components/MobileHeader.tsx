'use client';
import { Search } from 'lucide-react';
import Link from 'next/link';

import AppDownloadButton from '@/components/AppDownloadButton';
import SiteLogo from '@/components/SiteLogo';

import { BackButton } from './BackButton';
import { useSite } from './SiteProvider';
export default function MobileHeader({
  showBackButton = false,
}: {
  showBackButton?: boolean;
}) {
  const { siteName } = useSite();
  return (
    <header
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}
      className='md:hidden w-full border-b border-gray-200/50 bg-white/70 backdrop-blur-xl dark:border-gray-700/50 dark:bg-gray-900/70'
    >
      <div className='flex h-14 items-center gap-2 px-3'>
        {showBackButton && <BackButton />}
        <Link
          href='/enhanced'
          className='shrink-0 text-lg font-bold tracking-tight text-green-600'
        >
          <SiteLogo alt={siteName} size={40} className='h-10 w-10' />
        </Link>
        <Link
          href='/enhanced/search'
          aria-label='搜索电影、剧集'
          className='flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-gray-100 px-3 text-sm text-gray-500 dark:bg-gray-800 dark:text-gray-400'
        >
          <Search className='h-4 w-4 shrink-0' />
          <span className='truncate'>搜索影片</span>
        </Link>
        <AppDownloadButton compact />
      </div>
    </header>
  );
}
