'use client';

import {
  ArrowDown,
  ArrowLeft,
  Check,
  Download,
  Monitor,
  Smartphone,
  Tv,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import styles from './tv.module.css';

type Release = {
  version: string;
  sizeMB: string;
  minAndroid: string;
  sha256: string;
};
const guides = [
  {
    id: 'push',
    name: '手机推送',
    hint: '电视已经装有当贝市场时，优先用这个方法。',
    steps: [
      [
        '手机先下载',
        '用手机打开本页，点击「下载 TV 正式版」，保存 APK 安装包。',
      ],
      [
        '连接同一个 Wi-Fi',
        '手机和电视连接家里的同一个网络，电视打开当贝市场 → 管理 → 远程推送。',
      ],
      [
        '把安装包传到电视',
        '按电视屏幕提示，在手机上打开推送地址或扫描二维码，选择刚下载的 APK 上传。',
      ],
      [
        '在电视上确认安装',
        '传输完成后，用遥控器确认安装。若提示安装权限，按系统提示允许。',
      ],
    ],
    note: '“远程推送”是在朋友家里的局域网内操作，你只需要把本页链接发给他。菜单名称和可用功能以电视实际显示为准。',
    source: 'https://club.dangbei.com/2596.html',
  },
  {
    id: 'hisense',
    name: '海信电视',
    hint: '有「Hi投屏 · 文件投屏」的海信电视，可以试这个方法。',
    steps: [
      [
        '准备手机和电视',
        '手机下载本页的 APK，并安装聚好看 App。手机和海信电视连接同一个 Wi-Fi。',
      ],
      [
        '打开文件投屏',
        '电视进入应用 → 我的应用 → Hi投屏 → 文件投屏。参考教程要求 Hi投屏 4.0 或以上。',
      ],
      [
        '手机选择 APK',
        '聚好看 App 中连接电视，在工具 → 文件投屏中选择已下载的云视听猫影安装包并发送。',
      ],
      [
        '完成安装',
        '等电视收到文件后，用遥控器确认安装，再从应用列表打开云视听猫影。',
      ],
    ],
    note: '海信不同机型差别较大。如果没有文件投屏入口，或系统不允许安装 APK，请改用电视现有的文件管理工具或 U 盘方法。',
    source: 'https://www.dangbei.com/haixin.html',
  },
  {
    id: 'browser',
    name: '电视浏览器',
    hint: '适合电视已有浏览器，并支持下载和打开 APK 的情况。',
    steps: [
      [
        '在电视上打开本页',
        '在电视浏览器输入 tv.xinyehome.top/tv，进入这个下载说明页面。',
      ],
      ['下载正式安装包', '点击「下载 TV 正式版」，等待下载完成。'],
      [
        '打开下载的文件',
        '在浏览器下载记录或电视文件管理器中找到 maoying-tv.apk，并打开安装。',
      ],
      ['启动并登录', '安装后回到应用列表打开云视听猫影，使用猫影账号登录。'],
    ],
    note: '有些电视浏览器只能浏览网页，不能安装 APK。遇到这种情况请使用手机推送；当前页面不能绕过电视的安装限制。',
  },
  {
    id: 'usb',
    name: 'U 盘备用',
    hint: '朋友也可以自己用 U 盘安装，不需要你到场。',
    steps: [
      ['下载安装包', '在电脑上下载 TV 正式版，将安装包复制到 U 盘。'],
      [
        '插入电视',
        '把 U 盘插到电视，打开 U 盘助手或文件管理器，选择全部文件。',
      ],
      [
        '找不到 APK 时',
        '部分电视会隐藏 .apk 文件。可下载下方的「无后缀安装包」，复制到 U 盘再打开。',
      ],
      [
        '安装并打开',
        '选择软件包安装程序，按电视提示确认安装，然后打开云视听猫影并登录。',
      ],
    ],
    note: '无后缀文件与 APK 内容相同，仅用于部分电视 U 盘助手隐藏 APK 的情况。其他安装方式优先使用标准 APK。',
  },
];

export default function TVDownload({ release }: { release: Release }) {
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    // Let this long guide scroll with the document rather than the site's
    // fixed-height app shell. Restore styles when returning to the player.
    const elements = [document.documentElement, document.body];
    const previous = elements.map((element) => ({
      height: element.style.height,
      overflowX: element.style.overflowX,
    }));
    elements.forEach((element) => {
      element.style.height = 'auto';
      element.style.overflowX = 'clip';
    });
    return () =>
      elements.forEach((element, i) => {
        element.style.height = previous[i].height;
        element.style.overflowX = previous[i].overflowX;
      });
  }, []);
  const guide = guides[selected];
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href='/' className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src='/maoying_logo.png' width='42' height='42' alt='' />
          <span>
            云视听猫影 <b>TV</b>
          </span>
        </Link>
        <Link href='/' className={styles.back}>
          <ArrowLeft size={15} /> 返回视频网站
        </Link>
      </header>

      <section className={styles.hero} aria-labelledby='download-title'>
        <div className={styles.intro}>
          <span className={styles.eyebrow}>
            <span /> 为电视而生 · 原生 Android 客户端
          </span>
          <h1 id='download-title'>
            喜欢的故事，
            <br />
            <em>在大屏继续。</em>
          </h1>
          <p className={styles.description}>
            把云视听猫影装到电视上。遥控器选片、自由切换线路，
            <br className={styles.desktopBreak} />
            一集结束，自动接着看下一集。
          </p>
          <div className={styles.badges}>
            <span>
              <Check size={14} /> 正式签名版 {release.version}
            </span>
            <span>Android {release.minAndroid}+</span>
            <span>{release.sizeMB} MB</span>
          </div>
          <div className={styles.actions}>
            <a
              href='/app/tv/maoying-tv.apk'
              download='maoying-tv.apk'
              className={styles.download}
            >
              <Download size={20} /> 下载 TV 正式版 <span>APK</span>
            </a>
            <a href='#install' className={styles.guideLink}>
              先看安装方法 <ArrowDown size={16} />
            </a>
          </div>
          <p className={styles.downloadNote}>
            手机打开本页即可下载。微信内无法下载时，请用右上角菜单在浏览器打开。
          </p>
          <div className={styles.features}>
            <span>
              <Tv size={18} /> 遥控器操作
            </span>
            <span>
              <Monitor size={18} /> 横屏大屏界面
            </span>
            <span>
              <Smartphone size={18} /> 支持安卓手机触屏
            </span>
          </div>
        </div>
        <aside className={styles.qrCard} aria-label='手机扫码下载'>
          <div className={styles.qrTop}>
            <Smartphone size={21} />
            <span>手机扫码，下载到手边</span>
          </div>
          <div className={styles.qrPaper}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src='/app/tv/download-qr.svg'
              width='208'
              height='208'
              alt='打开云视听猫影 TV 下载页的二维码'
            />
          </div>
          <strong>tv.xinyehome.top/tv</strong>
          <p>
            将这个页面发给朋友，
            <br />
            按下面的步骤安装到电视。
          </p>
          <span className={styles.qrFoot}>无需登录即可下载安装包</span>
        </aside>
      </section>

      <section
        id='install'
        className={styles.install}
        aria-labelledby='install-title'
      >
        <div className={styles.sectionHeading}>
          <div>
            <span className={styles.eyebrow}>几步就能开始</span>
            <h2 id='install-title'>选一种适合你的安装方式</h2>
          </div>
          <span className={styles.installHint}>先下载，再传到电视</span>
        </div>
        <div className={styles.tabs} role='tablist' aria-label='电视安装方式'>
          {guides.map((item, i) => (
            <button
              key={item.id}
              id={`tab-${item.id}`}
              role='tab'
              aria-selected={selected === i}
              aria-controls={`panel-${item.id}`}
              tabIndex={selected === i ? 0 : -1}
              className={selected === i ? styles.activeTab : ''}
              onClick={() => setSelected(i)}
              onKeyDown={(event) => {
                let next = i;
                if (event.key === 'ArrowRight') next = (i + 1) % guides.length;
                else if (event.key === 'ArrowLeft')
                  next = (i + guides.length - 1) % guides.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = guides.length - 1;
                else return;
                event.preventDefault();
                setSelected(next);
                document.getElementById(`tab-${guides[next].id}`)?.focus();
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div
          role='tabpanel'
          id={`panel-${guide.id}`}
          aria-labelledby={`tab-${guide.id}`}
          className={styles.guidePanel}
        >
          <p className={styles.panelHint}>{guide.hint}</p>
          <ol className={styles.steps}>
            {guide.steps.map(([title, description], i) => (
              <li key={title}>
                <span className={styles.stepNumber}>0{i + 1}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ol>
          <div className={styles.tip}>
            <span>小提示</span>
            <p>{guide.note}</p>
            {guide.source && (
              <a href={guide.source} target='_blank' rel='noreferrer'>
                查看参考教程 ↗
              </a>
            )}
          </div>
          {guide.id === 'usb' && (
            <a
              className={styles.secondaryDownload}
              href='/app/tv/maoying-tv'
              download='maoying-tv'
            >
              下载无后缀安装包 →
            </a>
          )}
        </div>
      </section>

      <section className={styles.afterInstall}>
        <div className={styles.afterIcon}>
          <Check size={24} />
        </div>
        <div>
          <h2>装好之后，就可以登录看了。</h2>
          <p>
            在电视应用列表打开「云视听猫影」，使用猫影账号登录。没有账号？联系分享这个链接的朋友。
          </p>
        </div>
        <a href='/app/tv/maoying-tv.apk' download='maoying-tv.apk'>
          <Download size={17} /> 下载正式版
        </a>
      </section>

      <section className={styles.faq} aria-labelledby='faq-title'>
        <h2 id='faq-title'>安装前，你可能想知道</h2>
        <details>
          <summary>哪些电视能用？</summary>
          <p>
            应用适用于 Android 5.0 及以上、允许安装第三方 APK
            的电视或安卓电视盒子。不同品牌、机型和固件的安装权限、视频解码能力会有差别，暂不能保证全部机型兼容。非安卓电视不能直接安装。
          </p>
        </details>
        <details>
          <summary>我已经装过测试版，能直接更新吗？</summary>
          <p>
            首次从测试版切换到正式签名版，需要先卸载测试版，再安装本页的正式版并重新登录。之后使用同一正式签名的新版本，可覆盖安装。卸载会清除本机配置，已同步到服务器的收藏和观看记录仍保留。
          </p>
        </details>
        <details>
          <summary>下载了，为什么电视上找不到安装包？</summary>
          <p>
            用手机推送时，先确认手机和电视连接同一个 Wi-Fi。使用 U
            盘时，打开文件管理器的「全部文件」；若 APK 被隐藏，试用 U
            盘教程中的无后缀安装包。系统明确禁止安装第三方应用时，下载页面无法解除限制。
          </p>
        </details>
        <details>
          <summary>安装成功但某条线路播不了，怎么办？</summary>
          <p>
            进入影片详情页，点击显示当前线路的按钮，自行选择其他线路。测速仅供参考，检测失败的线路仍可手动尝试；实际播放还受网络和电视解码能力影响。
          </p>
        </details>
        <details>
          <summary>如何确认下载文件完整？</summary>
          <p>
            版本 {release.version}，文件大小约 {release.sizeMB}{' '}
            MB。安装失败时可以重新下载。需要校验时，使用下面的 SHA256 值。
          </p>
          <code className={styles.hash}>{release.sha256}</code>
        </details>
      </section>
      <footer className={styles.footer}>
        <span>云视听猫影 · 让大屏更好用</span>
        <a
          href='https://github.com/LunaTechLab/MoonTV'
          target='_blank'
          rel='noreferrer'
        >
          网站基于 MoonTV 开源项目
        </a>
        <Link href='/'>返回视频网站 ↗</Link>
      </footer>
    </main>
  );
}
