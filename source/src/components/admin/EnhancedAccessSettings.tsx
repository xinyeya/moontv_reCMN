'use client';

import { useEffect, useState } from 'react';

import type { EnhancedAccessPolicy } from '@/lib/enhanced-policy';

export default function EnhancedAccessSettings() {
  const [policy, setPolicy] = useState<EnhancedAccessPolicy>({
    everyone: false,
    usernames: [],
  });
  const [users, setUsers] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    fetch('/api/admin/enhanced-access', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data;
      })
      .then((data) => {
        setPolicy(data.policy);
        setUsers(data.users);
        setReady(true);
      })
      .catch((error) => setMessage(error.message || '读取增强权限失败'));
  }, []);
  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch('/api/admin/enhanced-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(policy),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '保存失败');
      setMessage('VIP 建房与增强模式权限已保存');
      window.dispatchEvent(new Event('enhanced-access-changed'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };
  return (
    <details className='group rounded-xl border border-green-200 bg-white p-5 shadow-sm dark:border-green-900 dark:bg-gray-800'>
      <summary className='flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden'>
        <div className='min-w-0'>
          <h2 className='text-lg font-semibold text-gray-900 dark:text-white'>
            观影室 VIP 授权与增强模式权限
          </h2>
          <p className='mt-1 text-xs text-gray-500'>
            {ready
              ? `VIP 已选 ${policy.usernames.length} 人 · 增强模式${
                  policy.everyone ? '全员开放' : '仅指定用户'
                }`
              : '展开查看授权设置'}
          </p>
        </div>
        <span className='shrink-0 text-sm text-green-600 dark:text-green-400'>
          <span className='group-open:hidden'>展开 ▾</span>
          <span className='hidden group-open:inline'>收起 ▴</span>
        </span>
      </summary>
      <div className='mt-4'>
        <p className='mb-4 text-sm text-gray-500'>
          默认仅站长可见。可以授权指定用户，或向全部已登录用户开放；取消全员开放后仍保留指定用户授权。
          指定授权用户同时拥有 VIP
          观影室创建权限；全员开放增强模式不会开放创建权限，普通用户仍可加入房间。
        </p>
        <label className='flex items-center gap-3 rounded-lg bg-gray-50 p-3 text-sm text-gray-900 dark:bg-gray-900 dark:text-gray-100'>
          <input
            type='checkbox'
            className='h-5 w-5 shrink-0 accent-green-600'
            checked={policy.everyone}
            disabled={!ready || saving}
            onChange={(event) =>
              setPolicy({ ...policy, everyone: event.target.checked })
            }
          />
          向全部已登录用户开放
        </label>
        <p className='mt-2 text-xs text-gray-500'>
          此开关只开放增强模式。创建观影室仍需在下面单独勾选 VIP。
        </p>
        <label className='mt-4 block text-sm font-medium text-gray-900 dark:text-gray-100'>
          搜索授权用户
          <input
            type='search'
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder='输入用户名'
            className='mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white'
          />
        </label>
        <fieldset
          disabled={!ready || saving}
          className='my-4 grid max-h-80 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2'
        >
          <legend className='mb-2 text-sm font-medium text-gray-900 dark:text-gray-100'>
            VIP 用户（可创建观影室和使用增强模式） · 已选{' '}
            {policy.usernames.length} 人
          </legend>
          {users
            .filter((name) => name.toLowerCase().includes(query.toLowerCase()))
            .map((name) => (
              <label
                key={name}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm ${
                  policy.usernames.includes(name)
                    ? 'border-green-500 bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300'
                    : 'border-gray-200 text-gray-800 dark:border-gray-600 dark:text-gray-200'
                }`}
              >
                <input
                  type='checkbox'
                  className='h-5 w-5 shrink-0 accent-green-600'
                  checked={policy.usernames.includes(name)}
                  onChange={(event) =>
                    setPolicy({
                      ...policy,
                      usernames: event.target.checked
                        ? [...policy.usernames, name]
                        : policy.usernames.filter((item) => item !== name),
                    })
                  }
                />
                <span className='min-w-0 flex-1 break-all'>{name}</span>
                <span className='shrink-0 text-xs'>
                  {policy.usernames.includes(name)
                    ? 'VIP · 可建房'
                    : '普通 · 可加入'}
                </span>
              </label>
            ))}
          {ready && users.length === 0 && (
            <p className='text-sm text-gray-500'>暂无可授权用户</p>
          )}
          {ready &&
            users.length > 0 &&
            !users.some((name) =>
              name.toLowerCase().includes(query.toLowerCase())
            ) && <p className='text-sm text-gray-500'>没有匹配的用户</p>}
          {!ready && !message && (
            <p className='text-sm text-gray-500'>正在加载用户…</p>
          )}
        </fieldset>
        <button
          type='button'
          disabled={!ready || saving}
          onClick={save}
          className='rounded bg-green-600 px-4 py-2 text-white disabled:opacity-50'
        >
          {saving ? '保存中…' : '保存 VIP 与增强权限'}
        </button>
        {message && (
          <p role='status' className='mt-3 text-sm'>
            {message}
          </p>
        )}
      </div>
    </details>
  );
}
