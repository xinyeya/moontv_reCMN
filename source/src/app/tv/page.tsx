import type { Metadata } from 'next';

import TVDownload from './TVDownload';

import release from '~/app/tv/release.json';

export const metadata: Metadata = {
  title: '云视听猫影 TV · 下载与安装',
  description: '下载云视听猫影电视版，查看手机推送、海信电视和 U 盘安装教程。',
};

export default function TVDownloadPage() {
  return <TVDownload release={release} />;
}
