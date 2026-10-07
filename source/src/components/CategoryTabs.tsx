'use client';
import Link from 'next/link';
export default function CategoryTabs({
  enhanced = false,
  type,
}: {
  enhanced?: boolean;
  type: string;
}) {
  const items = [
    ['movie', '电影'],
    ['tv', '剧集'],
    ...(enhanced
      ? [
          ['short', '短剧'],
          ['doc', '纪录片'],
          ['anime', '动漫'],
        ]
      : []),
    ['show', '综艺'],
  ];
  return (
    <nav
      aria-label='影视分类'
      className={
        enhanced
          ? 'mb-5 flex overflow-x-auto border-b border-gray-200 dark:border-gray-700 md:hidden'
          : 'mb-5 flex gap-2 overflow-x-auto pb-1'
      }
    >
      {items.map(([value, label]) => (
        <Link
          key={value}
          href={`${enhanced ? '/enhanced' : ''}/douban?type=${value}`}
          aria-current={type === value ? 'page' : undefined}
          className={
            enhanced
              ? 'flex min-h-[48px] min-w-fit flex-1 items-center justify-center border-b-2 px-3 text-sm transition-colors ' +
                (type === value
                  ? 'border-green-600 font-bold text-green-600 dark:border-green-400 dark:text-green-400'
                  : 'border-transparent font-medium text-gray-500 hover:text-green-600 dark:text-gray-400')
              : 'shrink-0 rounded-full px-4 py-2 text-sm font-medium ' +
                (type === value
                  ? 'bg-green-600 text-white'
                  : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300')
          }
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
