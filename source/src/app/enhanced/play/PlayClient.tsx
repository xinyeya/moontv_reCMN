/* eslint-disable @typescript-eslint/ban-ts-comment, @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console, @next/next/no-img-element */

'use client';

import { Cast } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { isCineCastAvailable, startCineDownload } from '@/lib/cast.client';
import { usePlaySync } from '@/hooks/usePlaySync';

import WatchRoomPlayEntry from '@/components/watch-room/WatchRoomPlayEntry';

import AddDownloadModal from '@/enhanced/components/AddDownloadModal';
import { BackButton } from '@/enhanced/components/BackButton';
import CacheManager from '@/enhanced/components/CacheManager';
import DanmakuSelector from '@/enhanced/components/DanmakuSelector';
import EpisodeSelector from '@/enhanced/components/EpisodeSelector';
import PageLayout from '@/enhanced/components/PageLayout';

import {
  ErrorView,
  LoadingView,
  VideoLoadingMask,
} from './components/PlayStatusView';
import { VideoDetailPanel } from './components/VideoDetailPanel';
import { usePlayEngine } from './usePlayEngine';

/**
 * 播放页客户端组件。
 *
 * 仅负责：调用 {@link usePlayEngine} 获取状态/回调，并按视图分层渲染。
 * 加载、错误、视频遮罩、详情面板等均已拆分为独立展示组件。
 */
export default function PlayClient() {
  const router = useRouter();
  const [showAddDownload, setShowAddDownload] = useState(false);

  const {
    // 加载 / 错误
    loading,
    loadingStage,
    loadingMessage,
    error,
    // 视频与元数据
    detail,
    totalEpisodes,
    videoTitle,
    videoYear,
    videoDoubanId,
    currentSource,
    currentId,
    searchTitle,
    currentEpisodeIndex,
    videoUrl,
    skipConfig,
    handleCineCast,
    // 播放器
    artRef,
    artPlayerRef,
    isVideoLoading,
    videoLoadingStage,
    setLoading,
    setIsVideoLoading,
    setVideoLoadingStage,
    // 源 / 换源
    availableSources,
    sourceSearchLoading,
    sourceSearchError,
    sourceProbesPending,
    precomputedVideoInfo,
    preferBestSource,
    handleSourceChange,
    handleEpisodeChange,
    // 弹幕
    showDanmakuSelector,
    isDanmakuLoading,
    handleDanmakuSelect,
    handleDanmakuClose,
    // 缓存管理
    showCacheManager,
    setShowCacheManager,
    // 收藏 / 追更
    favorited,
    following,
    handleToggleFavorite,
    handleToggleFollowing,
  } = usePlayEngine();

  // 观影室同步：增强版播放页（/enhanced/play）
  usePlaySync({
    artPlayerRef,
    videoId: currentId,
    videoName: videoTitle,
    videoYear,
    searchTitle,
    currentEpisode: currentEpisodeIndex + 1,
    currentSource,
    videoUrl,
    page: '/enhanced/play',
  });

  if (loading) {
    return (
      <PageLayout activePath='/enhanced/play'>
        {/* 加载态也留一个返回入口：搜错片/等太久不想等时能直接退出去。
            用绝对定位覆盖，避免给整屏的加载视图额外撑出滚动条。 */}
        <div className='relative'>
          <div className='absolute left-3 top-3 z-10 lg:left-[5rem] lg:top-4 2xl:left-32'>
            <BackButton showLabel />
          </div>
          <LoadingView stage={loadingStage} message={loadingMessage} />
        </div>
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout activePath='/enhanced/play'>
        <ErrorView
          message={error}
          videoTitle={videoTitle}
          onPrimary={() =>
            videoTitle
              ? router.push(
                  `/enhanced/search?q=${encodeURIComponent(videoTitle)}`
                )
              : router.back()
          }
          onRetry={() => window.location.reload()}
        />
      </PageLayout>
    );
  }

  return (
    <PageLayout activePath='/enhanced/play'>
      <div className='flex flex-col px-0 lg:px-[5rem] 2xl:px-32'>
        {/* 顶部操作栏：返回上一级（不想看了直接退出，不用回主页重新找） */}
        <div className='flex items-center gap-3 px-3 pt-3 pb-2 lg:px-0 lg:pt-4'>
          <BackButton showLabel />
          {videoTitle && (
            <span className='min-w-0 flex-1 truncate text-sm text-gray-500 dark:text-gray-400'>
              {videoTitle}
              {totalEpisodes > 1 && ` · 第 ${currentEpisodeIndex + 1} 集`}
            </span>
          )}
          <button
            type='button'
            onClick={handleCineCast}
            aria-label='投屏到电视或投影仪'
            className='ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-green-600 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-900/30'
          >
            <Cast className='h-5 w-5' />
            投屏
          </button>
        </div>

        {/* 播放器和选集 */}
        <WatchRoomPlayEntry artRef={artRef} />
        <div>
          <div className='grid lg:h-[500px] xl:h-[650px] 2xl:h-[750px] grid-cols-1 md:grid-cols-4 md:gap-0'>
            {/* 播放器 */}
            <div className='h-full border-0 md:border-t md:border-b md:border-l md:border-white/0 md:dark:border-white/30 md:col-span-3'>
              <div className='relative w-full h-[300px] lg:h-full'>
                <div
                  ref={artRef}
                  className='bg-black w-full h-full overflow-hidden shadow-lg'
                ></div>

                {/* 弹幕选择器 */}
                {showDanmakuSelector && (
                  <DanmakuSelector
                    videoTitle={videoTitle}
                    isVisible={showDanmakuSelector}
                    currentEpisode={currentEpisodeIndex + 1}
                    currentEpisodeTitle={
                      detail?.episodes_titles?.[currentEpisodeIndex]
                    }
                    onSelect={handleDanmakuSelect}
                    onClose={handleDanmakuClose}
                  />
                )}

                {/* 换源加载蒙层 */}
                <VideoLoadingMask
                  visible={isVideoLoading}
                  stage={videoLoadingStage}
                />

                {/* 弹幕加载提示 */}
                {isDanmakuLoading && (
                  <div className='absolute top-4 left-4 right-4 z-[400] flex justify-center'>
                    <div className='bg-gray-800/90 text-white px-4 py-2 rounded-lg shadow-lg'>
                      正在自动加载弹幕...
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 选集和换源 */}
            <div className='h-[300px] lg:h-full md:overflow-hidden md:col-span-1'>
              <EpisodeSelector
                totalEpisodes={totalEpisodes}
                episodes_titles={detail?.episodes_titles || []}
                value={currentEpisodeIndex + 1}
                onChange={handleEpisodeChange}
                onSourceChange={handleSourceChange}
                currentSource={currentSource}
                currentId={currentId}
                videoTitle={searchTitle || videoTitle}
                availableSources={availableSources}
                sourceSearchLoading={sourceSearchLoading}
                sourceSearchError={sourceSearchError}
                sourceProbesPending={sourceProbesPending}
                precomputedVideoInfo={precomputedVideoInfo}
                preferBestSource={preferBestSource}
                setLoading={setLoading}
                setIsVideoLoading={setIsVideoLoading}
                setVideoLoadingStage={setVideoLoadingStage}
              />
            </div>
          </div>
        </div>

        {/* 详情展示 */}
        <button
          type='button'
          onClick={() =>
            window.location.assign(
              '/play?' +
                new URLSearchParams({
                  source: currentSource,
                  id: currentId,
                  title: videoTitle,
                  stitle: searchTitle,
                  ep: String(currentEpisodeIndex),
                }).toString()
            )
          }
          className='mb-3 rounded-lg border border-green-600 px-4 py-2 text-sm text-green-700 dark:text-green-400'
        >
          切换原版播放器（iKun弹幕）
        </button>
        <VideoDetailPanel
          videoTitle={videoTitle}
          videoYear={videoYear}
          totalEpisodes={totalEpisodes}
          currentEpisodeIndex={currentEpisodeIndex}
          detail={detail}
          favorited={favorited}
          following={following}
          onToggleFavorite={handleToggleFavorite}
          onToggleFollowing={handleToggleFollowing}
          videoUrl={videoUrl}
          videoDoubanId={videoDoubanId}
          currentSource={currentSource}
          currentId={currentId}
          onDownload={() => setShowAddDownload(true)}
        />
      </div>

      {/* 视频缓存管理面板 */}
      <CacheManager
        isOpen={showCacheManager}
        onClose={() => setShowCacheManager(false)}
      />

      {/* 添加下载弹窗 */}
      <AddDownloadModal
        isOpen={showAddDownload}
        onClose={() => setShowAddDownload(false)}
        onAddTask={(config) => {
          if (isCineCastAvailable()) {
            const index =
              detail?.episodes.findIndex((url) => url === config.url) ??
              currentEpisodeIndex;
            startCineDownload({
              url: config.url,
              title: videoTitle,
              episodeTitle: detail?.episodes_titles?.[index] || config.title,
              poster: detail?.poster,
              source: currentSource,
              sourceName: detail?.source_name,
              mediaId: currentId,
              episodeId: String(index + 1),
              totalEpisodes,
              quality: 'best',
            });
            setShowAddDownload(false);
            return;
          }
          // 触发自定义事件，通知导航栏的下载管理器
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('addDownloadTask', { detail: config })
            );
          }
          setShowAddDownload(false);
        }}
        initialUrl={videoUrl || ''}
        episodes={(detail?.episodes || []).map((url, i) => ({
          url,
          title: `${videoTitle}_${
            detail?.episodes_titles?.[i] || `第${i + 1}集`
          }`,
          label: detail?.episodes_titles?.[i] || `第${i + 1}集`,
        }))}
        currentEpisodeIndex={currentEpisodeIndex}
        initialTitle={`${videoTitle}${
          totalEpisodes > 1
            ? `_${
                detail?.episodes_titles?.[currentEpisodeIndex] ||
                `第${currentEpisodeIndex + 1}集`
              }`
            : ''
        }`}
        skipConfig={skipConfig}
      />
    </PageLayout>
  );
}
