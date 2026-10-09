/* eslint-disable no-console */
'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import {
  discardLoggedOutAuthCookie,
  getAuthInfoFromBrowserCookie,
} from '@/lib/auth';
import {
  migrateLegacyLocalDataToCloud,
  preloadUserData,
} from '@/lib/db.client';

export function UserDataBootstrap() {
  const pathname = usePathname();
  const loadedUser = useRef<string>();
  useEffect(() => {
    if (pathname === '/tv') return;
    if (discardLoggedOutAuthCookie()) {
      loadedUser.current = undefined;
      window.location.replace('/login');
      return;
    }
    const user = getAuthInfoFromBrowserCookie()?.username;
    if (!user || pathname === '/login' || pathname === '/warning') {
      loadedUser.current = undefined;
      return;
    }
    if (loadedUser.current === user) return;
    loadedUser.current = user;
    const bootstrap = async () => {
      try {
        await migrateLegacyLocalDataToCloud();
        await preloadUserData();
      } catch (error) {
        console.warn('用户云端数据初始化失败:', error);
      }
    };
    bootstrap();
  }, [pathname]);

  return null;
}
