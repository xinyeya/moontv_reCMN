'use client';
import { Film, Home, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';


// 影视入口按路径前缀匹配。
function matchPrefix(href: string) {
  if (href.includes('/douban')) return '/douban';
  if (href === '/watch-room') return '/watch-room';
  if (href.endsWith('/mine')) return '/mine';
  return href;
}

export default function MobileBottomNav({
  activePath,
}: {
  activePath?: string;
}) {
  const pathname = usePathname();
  const active = activePath ?? pathname;
  // 观影室未启用（或服务不可用）时不显示入口。
  const items = [
    { icon: Home, label: '首页', href: '/' },
    { icon: Film, label: '影视', href: '/douban?type=movie' },
    { icon: UserRound, label: '我的', href: '/mine' },
  ];
  return (
    <nav
      className='md:hidden fixed inset-x-0 bottom-0 z-[600] border-t border-gray-200/50 bg-white/90 backdrop-blur-xl dark:border-gray-700/50 dark:bg-gray-900/80'
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}
    >
      <ul className='flex'>
        {items.map(({ icon: Icon, label, href }) => {
          const prefix = matchPrefix(href);
          const selected =
            prefix === '/' ? active === '/' : active.startsWith(prefix);
          return (
            <li key={href} className='min-w-0 flex-1'>
              <Link
                href={href}
                aria-current={selected ? 'page' : undefined}
                className={
                  'flex h-14 flex-col items-center justify-center gap-1 text-xs ' +
                  (selected
                    ? 'text-green-600 dark:text-green-400'
                    : 'text-gray-500 dark:text-gray-400')
                }
              >
                <Icon className='h-6 w-6' />
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
