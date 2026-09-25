'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { isCineCastAvailable, openCineDownloads } from '@/lib/cast.client';

export default function DownloadsPage() {
  const router = useRouter();

  useEffect(() => {
    // 兼容旧书签和登录回跳：安卓直开原生页，网页返回“我的”。
    if (isCineCastAvailable()) openCineDownloads();
    router.replace('/mine');
  }, [router]);

  return null;
}
