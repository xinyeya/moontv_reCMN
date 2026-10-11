'use client';

interface Props {
  query: string;
  onChange: (query: string) => void;
  count: number;
  total: number;
}

export default function UserListSearch({
  query,
  onChange,
  count,
  total,
}: Props) {
  return (
    <div className='mb-4 space-y-2'>
      <div className='flex items-center gap-2'>
        <input
          type='search'
          aria-label='搜索用户列表'
          placeholder='搜索用户名或备注'
          value={query}
          onChange={(event) => onChange(event.target.value)}
          className='min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100'
        />
        {query && (
          <button
            type='button'
            onClick={() => onChange('')}
            className='shrink-0 rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'
          >
            清空
          </button>
        )}
      </div>
      <p role='status' className='text-xs text-gray-500 dark:text-gray-400'>
        {count === 0 ? '没有匹配的用户' : `显示 ${count} / ${total} 位用户`}
      </p>
    </div>
  );
}
