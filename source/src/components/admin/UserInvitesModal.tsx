'use client';
import { X } from 'lucide-react';

export function UserInvitesModal({
  username,
  users,
  onClose,
}: {
  username: string;
  users: { username: string; createdAt?: number }[];
  onClose: () => void;
}) {
  return (
    <div className='fixed inset-0 z-[2000] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm'>
      <section
        role='dialog'
        aria-modal='true'
        aria-label={username + ' 邀请的用户'}
        className='flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl dark:bg-gray-900'
      >
        <div className='flex items-center justify-between border-b border-gray-200 p-5 dark:border-gray-700'>
          <h3 className='text-lg font-bold'>
            {username} 邀请的用户（{users.length}人）
          </h3>
          <button
            type='button'
            onClick={onClose}
            aria-label='关闭邀请名单'
            className='rounded-full p-2 hover:bg-gray-100 dark:hover:bg-gray-800'
          >
            <X size={20} />
          </button>
        </div>
        <div className='overflow-y-auto p-5'>
          {users.length ? (
            <ul className='divide-y divide-gray-100 dark:divide-gray-800'>
              {users.map((user) => (
                <li
                  key={user.username}
                  className='flex items-center justify-between gap-4 py-3'
                >
                  <span className='font-medium'>{user.username}</span>
                  <span className='text-xs text-gray-500'>
                    {user.createdAt
                      ? new Date(user.createdAt).toLocaleString('zh-CN')
                      : '注册时间未记录'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className='py-8 text-center text-gray-500'>暂未邀请用户注册</p>
          )}
        </div>
      </section>
    </div>
  );
}
