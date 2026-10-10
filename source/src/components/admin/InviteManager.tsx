'use client';

import { Copy, Plus, Power, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { InviteCode } from '@/lib/admin.types';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

function formatTime(value?: number) {
  return value ? new Date(value).toLocaleString('zh-CN') : '—';
}

export function InviteManager() {
  const [invites, setInvites] = useState<InviteCode[]>([]);
  const [showAll, setShowAll] = useState(false);
  const username = getAuthInfoFromBrowserCookie()?.username;
  const visibleInvites = invites.filter(
    (invite) => showAll || invite.createdBy === username
  );
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/invites', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '读取邀请码失败');
      setInvites(data);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '读取邀请码失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const operate = async (
    action: 'generate' | 'toggle' | 'delete',
    code?: string,
    enabled?: boolean
  ) => {
    setMessage('');
    try {
      const response = await fetch('/api/admin/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, code, enabled }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '操作失败');
      setInvites(data.invites || []);
      setMessage(action === 'generate' ? '邀请码已生成' : '操作成功');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '操作失败');
    }
  };

  const copy = async (code: string) => {
    await navigator.clipboard.writeText(code);
    setMessage(`已复制邀请码 ${code}`);
  };

  return (
    <div className='space-y-3'>
      <div className='flex items-center justify-between gap-3'>
        <div>
          <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
            注册邀请码
          </h4>
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            邀请码可重复使用；停用后已经注册的账号不受影响。
          </p>
        </div>
        <button
          onClick={() => operate('generate')}
          className='inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700'
        >
          <Plus size={15} /> 生成邀请码
        </button>
      </div>

      <label className='flex items-center gap-2 text-sm'>
        <input
          type='checkbox'
          checked={showAll}
          onChange={(e) => setShowAll(e.target.checked)}
        />
        查看所有邀请码（关闭时只看自己）
      </label>
      {message && (
        <div className='rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300'>
          {message}
        </div>
      )}

      <div className='overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700'>
        <table className='min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700'>
          <thead className='bg-gray-50 dark:bg-gray-900'>
            <tr>
              <th className='px-4 py-3 text-left'>邀请码</th>
              <th className='px-4 py-3 text-left'>创建者</th>
              <th className='px-4 py-3 text-left'>状态</th>
              <th className='px-4 py-3 text-left'>使用次数</th>
              <th className='px-4 py-3 text-left'>创建/最后使用</th>
              <th className='px-4 py-3 text-right'>操作</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-gray-200 dark:divide-gray-700'>
            {loading ? (
              <tr>
                <td colSpan={6} className='px-4 py-6 text-center text-gray-500'>
                  加载中...
                </td>
              </tr>
            ) : visibleInvites.length === 0 ? (
              <tr>
                <td colSpan={6} className='px-4 py-6 text-center text-gray-500'>
                  暂无邀请码，请先生成一个。
                </td>
              </tr>
            ) : (
              visibleInvites.map((invite) => (
                <tr key={invite.code}>
                  <td className='px-4 py-3 font-mono font-semibold'>
                    {invite.code}
                  </td>
                  <td className='px-4 py-3'>{invite.createdBy || '未记录'}</td>
                  <td className='px-4 py-3'>
                    {invite.enabled ? '启用' : '停用'}
                  </td>
                  <td className='px-4 py-3'>{invite.useCount}</td>
                  <td className='px-4 py-3 text-xs text-gray-500'>
                    <div>{formatTime(invite.createdAt)}</div>
                    <div>{formatTime(invite.lastUsedAt)}</div>
                  </td>
                  <td className='px-4 py-3'>
                    <div className='flex justify-end gap-2'>
                      <button
                        onClick={() => copy(invite.code)}
                        title='复制'
                        className='rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800'
                      >
                        <Copy size={16} />
                      </button>
                      <button
                        onClick={() =>
                          operate('toggle', invite.code, !invite.enabled)
                        }
                        title={invite.enabled ? '停用' : '启用'}
                        className='rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800'
                      >
                        <Power size={16} />
                      </button>
                      <button
                        onClick={() => operate('delete', invite.code)}
                        title='删除'
                        className='rounded p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30'
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
