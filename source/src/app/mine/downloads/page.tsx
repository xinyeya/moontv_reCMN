import { ArrowLeft, Download } from 'lucide-react';
import Link from 'next/link';

import PageLayout from '@/components/PageLayout';

export default function DownloadsPage() {
  return (
    <PageLayout activePath='/mine'>
      <div className='mx-auto max-w-3xl px-4 pb-10 pt-6 sm:px-8 sm:pt-12'>
        <Link href='/mine' className='mb-5 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-green-600'>
          <ArrowLeft className='h-4 w-4' /> 返回我的
        </Link>
        <h1 className='mb-7 text-2xl font-bold text-gray-900 dark:text-white'>下载缓存</h1>
        <div className='rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center dark:border-gray-700 dark:bg-gray-900'>
          <Download className='mx-auto mb-4 h-10 w-10 text-green-600' />
          <p className='font-semibold text-gray-900 dark:text-white'>手机离线下载尚未接入</p>
          <p className='mt-2 text-sm text-gray-500 dark:text-gray-400'>接入安卓下载管理后，这里将显示下载中和已下载的视频。</p>
        </div>
      </div>
    </PageLayout>
  );
}
