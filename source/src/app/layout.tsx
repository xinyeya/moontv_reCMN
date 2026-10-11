/* eslint-disable @typescript-eslint/no-explicit-any */

import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';

import './globals.css';
import 'sweetalert2/dist/sweetalert2.min.css';

import { getConfig } from '@/lib/config';
import { ONLINE_STATS_ENABLED } from '@/lib/online-settings';
import RuntimeConfig from '@/lib/runtime';
import { displaySiteName } from '@/lib/site-brand';

import OnlinePresence from '@/components/OnlinePresence';
import ReleaseAnnouncementDialog from '@/components/ReleaseAnnouncementDialog';
import EnhancedWatchRoomChat from '@/components/watch-room/EnhancedWatchRoomChat';
import { WatchRoomProvider } from '@/components/WatchRoomProvider';

import { GlobalErrorIndicator } from '../components/GlobalErrorIndicator';
import { SiteProvider } from '../components/SiteProvider';
import { ThemeProvider } from '../components/ThemeProvider';
import { UserDataBootstrap } from '../components/UserDataBootstrap';

const inter = Inter({ subsets: ['latin'] });

// 账号配置和站点信息由运行中的服务读取，不能在镜像构建时固定。
export const dynamic = 'force-dynamic';

// 动态生成 metadata，支持配置更新后的标题变化
export async function generateMetadata(): Promise<Metadata> {
  let siteName = displaySiteName(process.env.SITE_NAME);
  if (
    process.env.NEXT_PUBLIC_STORAGE_TYPE !== 'd1' &&
    process.env.NEXT_PUBLIC_STORAGE_TYPE !== 'upstash'
  ) {
    const config = await getConfig();
    siteName = config.SiteConfig.SiteName;
  }

  return {
    title: siteName,
    description: `${siteName} · 发现想看的电影、剧集和短剧`,
    openGraph: {
      title: siteName,
      siteName,
      description: `${siteName} · 发现想看的电影、剧集和短剧`,
      type: 'website',
      locale: 'zh_CN',
    },
    twitter: {
      card: 'summary',
      title: siteName,
      description: `${siteName} · 影视聚合`,
    },
    manifest: '/manifest.json',
    icons: {
      icon: { url: '/favicon.png', type: 'image/png' },
      shortcut: '/favicon.png',
    },
  };
}

export const viewport: Viewport = {
  themeColor: '#000000',
  viewportFit: 'cover',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let siteName = displaySiteName(process.env.SITE_NAME);
  let announcement =
    process.env.ANNOUNCEMENT ||
    '本网站仅提供影视信息搜索服务，所有内容均来自第三方网站。本站不存储任何视频资源，不对任何内容的准确性、合法性、完整性负责。';
  let enableRegister = process.env.NEXT_PUBLIC_ENABLE_REGISTER === 'true';
  let requireLogin = process.env.NEXT_PUBLIC_REQUIRE_LOGIN !== 'false';
  let imageProxy = process.env.NEXT_PUBLIC_IMAGE_PROXY || '';
  let doubanProxy = process.env.NEXT_PUBLIC_DOUBAN_PROXY || '';
  let disableYellowFilter =
    process.env.NEXT_PUBLIC_DISABLE_YELLOW_FILTER === 'true';
  let customCategories =
    (RuntimeConfig as any).custom_category?.map((category: any) => ({
      name: 'name' in category ? category.name : '',
      type: category.type,
      query: category.query,
    })) || ([] as Array<{ name: string; type: 'movie' | 'tv'; query: string }>);
  if (
    process.env.NEXT_PUBLIC_STORAGE_TYPE !== 'd1' &&
    process.env.NEXT_PUBLIC_STORAGE_TYPE !== 'upstash'
  ) {
    const config = await getConfig();
    siteName = config.SiteConfig.SiteName;
    announcement = config.SiteConfig.Announcement;
    enableRegister = config.UserConfig.AllowRegister;
    requireLogin = config.UserConfig.RequireLogin;
    imageProxy = config.SiteConfig.ImageProxy;
    doubanProxy = config.SiteConfig.DoubanProxy;
    disableYellowFilter = config.SiteConfig.DisableYellowFilter;
    customCategories = config.CustomCategories.filter(
      (category) => !category.disabled
    ).map((category) => ({
      name: category.name || '',
      type: category.type,
      query: category.query,
    }));
  }

  // 将运行时配置注入到全局 window 对象，供客户端在运行时读取
  const runtimeConfig = {
    STORAGE_TYPE: process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage',
    ENABLE_REGISTER: enableRegister,
    REQUIRE_LOGIN: requireLogin,
    IMAGE_PROXY: imageProxy,
    DOUBAN_PROXY: doubanProxy,
    DISABLE_YELLOW_FILTER: disableYellowFilter,
    CUSTOM_CATEGORIES: customCategories,
    MEDIA_PROXY_ENABLED: process.env.MEDIA_PROXY_ENABLED === 'true',
    // 观影室语音策略：webrtc-fallback（默认，优先 P2P，失败回退服务器中转）
    // 或 server-only（只走服务器中转）。读取方见 src/hooks/useVoiceChat.ts。
    VOICE_CHAT_STRATEGY:
      process.env.WATCH_ROOM_VOICE_RELAY === 'false' ? 'p2p-only' : 'webrtc-fallback',
  };

  return (
    <html lang='zh-CN' suppressHydrationWarning>
      <head>
        <meta
          name='viewport'
          content='width=device-width, initial-scale=1.0, viewport-fit=cover'
        />
        <link rel='apple-touch-icon' href='/icons/icon-192x192.png' />
        {/* 将配置序列化后直接写入脚本，浏览器端可通过 window.RUNTIME_CONFIG 获取 */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script
          dangerouslySetInnerHTML={{
            __html: `window.RUNTIME_CONFIG = ${JSON.stringify(runtimeConfig)};`,
          }}
        />
      </head>
      <body
        className={`${inter.className} min-h-screen bg-white text-gray-900 dark:bg-black dark:text-gray-200`}
      >
        <ThemeProvider
          attribute='class'
          defaultTheme='system'
          enableSystem
          disableTransitionOnChange
        >
          <SiteProvider siteName={siteName} announcement={announcement}>
            <UserDataBootstrap />
            {/* 观影室需要全局状态与聊天悬浮窗，因此挂在根布局上 */}
            <WatchRoomProvider>
              {ONLINE_STATS_ENABLED && <OnlinePresence />}
              {children}
              <EnhancedWatchRoomChat />
            </WatchRoomProvider>
            <ReleaseAnnouncementDialog />
            <GlobalErrorIndicator />
          </SiteProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
