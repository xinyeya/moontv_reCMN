/* eslint-disable no-console */
'use client';

import { useEffect } from 'react';

import {
  migrateLegacyLocalDataToCloud,
  preloadUserData,
} from '@/lib/db.client';

export function UserDataBootstrap() {
  useEffect(() => {
    const bootstrap = async () => {
      try {
        await migrateLegacyLocalDataToCloud();
        await preloadUserData();
      } catch (error) {
        console.warn('用户云端数据初始化失败:', error);
      }
    };
    bootstrap();
  }, []);

  return null;
}
