'use client';
import { useEffect, useState } from 'react';

import {
  LOCAL_SUBTITLE_EVENT,
  localSubtitlesEnabled,
  setLocalSubtitlesEnabled,
} from '@/enhanced/lib/local-subtitle-preference';

export default function LocalSubtitleSettings() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    setEnabled(localSubtitlesEnabled());
    const changed = (event: Event) =>
      setEnabled((event as CustomEvent<boolean>).detail);
    window.addEventListener(LOCAL_SUBTITLE_EVENT, changed);
    return () => window.removeEventListener(LOCAL_SUBTITLE_EVENT, changed);
  }, []);
  return (
    <div className='flex items-center justify-between gap-4'>
      <div>
        <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
          外挂字幕
        </h4>
        <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
          开启后可在播放器设置中选择本地 SRT/VTT、ASS/SSA 或 PGS/SUP
          字幕，文件不会上传。特效和图片字幕可能增加设备耗电。
        </p>
      </div>
      <label className='flex shrink-0 cursor-pointer items-center'>
        <div className='relative'>
          <input
            type='checkbox'
            role='switch'
            aria-label='开启外挂字幕'
            checked={enabled}
            onChange={(event) => {
              setEnabled(event.target.checked);
              setLocalSubtitlesEnabled(event.target.checked);
            }}
            className='peer sr-only'
          />
          <div className='h-6 w-11 rounded-full bg-gray-300 transition-colors peer-checked:bg-green-500 peer-focus-visible:ring-2 peer-focus-visible:ring-green-500 peer-focus-visible:ring-offset-2 dark:bg-gray-600' />
          <div className='absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform peer-checked:translate-x-5' />
        </div>
      </label>
    </div>
  );
}
