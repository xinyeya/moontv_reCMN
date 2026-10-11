import { Suspense } from 'react';

import './enhanced.css';

import ConditionalNav from '@/enhanced/components/ConditionalNav';
import EnhancedRuntime from '@/enhanced/components/EnhancedRuntime';
import GlobalDownloadManager from '@/enhanced/components/GlobalDownloadManager';
import { NavigationLoadingIndicator } from '@/enhanced/components/NavigationLoadingIndicator';
import { NavigationLoadingProvider } from '@/enhanced/components/NavigationLoadingProvider';
import UserOnlineUpdate from '@/enhanced/components/UserOnlineUpdate';
import { getConfig } from '@/enhanced/lib/config';
export const dynamic = 'force-dynamic';
export default async function EnhancedLayout({children}:{children:React.ReactNode}) {
 const config=await getConfig();
 const runtime={DOUBAN_PROXY_TYPE:config.SiteConfig.DoubanProxyType,DOUBAN_IMAGE_PROXY_TYPE:config.SiteConfig.DoubanImageProxyType,DOUBAN_IMAGE_PROXY:config.SiteConfig.DoubanImageProxy,DANMU_API_BASE_URL:config.SiteConfig.DanmakuApiBaseUrl,DANMU_SOURCE_MODE:config.SiteConfig.DanmakuSourceMode,PLAYBACK_SAVE_INTERVAL:config.SiteConfig.PlaybackSaveInterval};
 return <div className='moontv-enhanced min-h-screen'><EnhancedRuntime config={runtime}><NavigationLoadingProvider><Suspense><ConditionalNav/><NavigationLoadingIndicator/><GlobalDownloadManager/><UserOnlineUpdate/></Suspense><div className='relative w-full pb-20'>{children}</div></NavigationLoadingProvider></EnhancedRuntime></div>;
}
