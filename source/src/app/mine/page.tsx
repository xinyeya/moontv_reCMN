'use client';

import {
  ChevronRight,
  Clock3,
  Download,
  Heart,
  LogIn,
  LogOut,
  Shield,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { isCineCastAvailable, openCineDownloads } from '@/lib/cast.client';

import InviteUserButton from '@/components/InviteUserButton';
import PageLayout from '@/components/PageLayout';
import SiteLogo from '@/components/SiteLogo';

type Account = {
  username?: string;
  role?: 'owner' | 'admin' | 'user';
};

const sections = [
  {
    href: '/enhanced',
    title: '增强模式',
    description: '登录后使用增强模式，访问权限由管理员配置',
    icon: Sparkles,
  },
  {
    href: '/mine/favorites',
    title: '我的收藏',
    description: '保存想看的电影和剧集',
    icon: Heart,
  },
  {
    href: '/mine/history',
    title: '观影历史',
    description: '接着上次的进度继续观看',
    icon: Clock3,
  },
  {
    href: '/mine/downloads',
    title: '下载缓存',
    description: '查看手机上的离线内容',
    icon: Download,
  },
  {
    href: '/invite',
    title: '邀请用户',
    description: '复制专属邀请，和朋友一起发现好片',
    icon: UserPlus,
  },
];

export default function MinePage() {
  const enhancedIntroRef = useRef<HTMLDialogElement>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [storageType, setStorageType] = useState('localstorage');
  const [ready, setReady] = useState(false);
  const [nativeDownloadsAvailable, setNativeDownloadsAvailable] =
    useState(false);

  useEffect(() => {
    setAccount(getAuthInfoFromBrowserCookie());
    setStorageType(
      (window as Window & { RUNTIME_CONFIG?: { STORAGE_TYPE?: string } })
        .RUNTIME_CONFIG?.STORAGE_TYPE || 'localstorage'
    );
    setReady(true);
    setNativeDownloadsAvailable(isCineCastAvailable());
  }, []);

  const isOwner = account?.role === 'owner' || account?.role === 'admin';
  const displayName = account?.username || (account ? '本地用户' : '未登录');

  const logout = async () => {
    await fetch('/api/logout', { method: 'POST' }).catch(() => undefined);
    window.location.href = '/';
  };

  return (
    <PageLayout activePath='/mine'>
      <div className='mx-auto max-w-3xl px-4 pb-10 pt-6 sm:px-8 sm:pt-12'>
        <h1 className='mb-6 text-2xl font-bold text-gray-900 dark:text-white'>
          我的
        </h1>

        <div className='rounded-3xl bg-gradient-to-br from-green-600 to-emerald-700 p-6 text-white shadow-lg sm:p-8'>
          <div className='flex items-center gap-4'>
            <div className='flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/20'>
              <SiteLogo size={48} alt='用户头像' />
            </div>
            <div className='min-w-0'>
              <div className='truncate text-xl font-bold'>
                {ready ? displayName : '加载中'}
              </div>
              <div className='mt-1 text-sm text-white/80'>
                {storageType === 'localstorage'
                  ? '当前数据保存在本机'
                  : '账号数据支持云端同步'}
              </div>
            </div>
          </div>
          <div className='mt-6 border-t border-white/20 pt-5'>
            {!account ? (
              <Link
                href='/login?redirect=%2Fmine'
                className='inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 font-semibold text-green-700 hover:bg-green-50'
              >
                <LogIn className='h-4 w-4' /> 登录 / 注册
              </Link>
            ) : (
              <button
                type='button'
                onClick={logout}
                className='inline-flex items-center gap-2 rounded-xl bg-white/20 px-4 py-2.5 text-sm font-medium hover:bg-white/30'
              >
                <LogOut className='h-4 w-4' /> 退出登录
              </button>
            )}
          </div>
        </div>

        <div className='mt-8 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900'>
          {sections.map(({ href, title, description, icon: Icon }) => {
            const content = (
              <>
                <div className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-400'>
                  <Icon className='h-5 w-5' />
                </div>
                <div className='min-w-0 flex-1'>
                  <div className='font-semibold text-gray-900 dark:text-white'>
                    {title}
                  </div>
                  <div className='mt-0.5 text-sm text-gray-500 dark:text-gray-400'>
                    {href === '/mine/downloads' && !nativeDownloadsAvailable
                      ? '仅猫影安卓客户端可用'
                      : description}
                  </div>
                </div>
                <ChevronRight className='h-5 w-5 text-gray-400' />
              </>
            );
            const className =
              'flex w-full items-center gap-4 border-b border-gray-100 px-5 py-5 text-left last:border-b-0 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800';

            return href === '/invite' ? (
              <InviteUserButton
                key={href}
                loggedIn={Boolean(account)}
                returnTo='/mine'
                className={className}
              >
                {content}
              </InviteUserButton>
            ) : href === '/enhanced' && !account ? (
              <button
                key={href}
                type='button'
                className={className}
                onClick={() => enhancedIntroRef.current?.showModal()}
              >
                {content}
              </button>
            ) : href === '/mine/downloads' ? (
              <button
                key={href}
                type='button'
                disabled={!nativeDownloadsAvailable}
                onClick={openCineDownloads}
                className={`${className} disabled:cursor-not-allowed disabled:opacity-60`}
              >
                {content}
              </button>
            ) : (
              <Link
                key={href}
                href={
                  account ? href : `/login?redirect=${encodeURIComponent(href)}`
                }
                className={className}
              >
                {content}
              </Link>
            );
          })}
        </div>

        <dialog
          ref={enhancedIntroRef}
          aria-labelledby='enhanced-intro-title'
          className='w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white p-6 text-gray-900 shadow-2xl backdrop:bg-black/50 dark:bg-gray-900 dark:text-white'
        >
          <div className='mb-4 flex items-center gap-3'>
            <Sparkles className='h-6 w-6 text-green-600' />
            <h2 id='enhanced-intro-title' className='text-xl font-bold'>
              探索增强模式
            </h2>
          </div>
          <p className='mb-4 text-sm text-gray-500 dark:text-gray-400'>
            更多内容分类和播放功能，让你更方便找到想看的影片。
          </p>
          <ul className='mb-5 space-y-3 text-sm'>
            <li>短剧、纪录片、动漫等独立分类，查找更方便</li>
            <li>弹幕选择与自动匹配，边看边聊</li>
            <li>更多可用视频源，支持搜索和播放时换源</li>
            <li>榜单推荐，发现热门影片</li>
          </ul>
          <p className='mb-5 text-xs text-gray-500 dark:text-gray-400'>
            {account
              ? '增强模式的访问权限由管理员配置。'
              : '增强模式仅对登录用户开放，游客请先登录。'}
          </p>
          <div className='flex gap-3'>
            <form method='dialog' className='flex-1'>
              <button className='w-full rounded-xl bg-gray-100 px-4 py-3 text-sm dark:bg-gray-800'>
                暂不体验
              </button>
            </form>
            <Link
              href={account ? '/enhanced' : '/login?redirect=%2Fenhanced'}
              className='flex-1 rounded-xl bg-green-600 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-green-700'
            >
              {account ? '进入增强模式' : '登录并体验'}
            </Link>
          </div>
        </dialog>

        {isOwner && (
          <Link
            href='/admin'
            className='mt-5 flex items-center gap-3 rounded-2xl border border-gray-200 bg-white px-5 py-4 font-medium text-gray-800 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-100 dark:hover:bg-gray-800'
          >
            <Shield className='h-5 w-5 text-green-600' /> 管理后台
            <ChevronRight className='ml-auto h-5 w-5 text-gray-400' />
          </Link>
        )}
      </div>
    </PageLayout>
  );
}
