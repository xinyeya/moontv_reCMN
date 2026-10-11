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
      setMessage('增强权限已保存');
      window.dispatchEvent(new Event('enhanced-access-changed'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className='rounded-lg border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800'>
      <h2 className='mb-2 text-lg font-semibold'>增强模式权限（仅站长管理）</h2>
      <p className='mb-4 text-sm text-gray-500'>
        默认仅站长可见。可以授权指定用户，或向全部已登录用户开放；取消全员开放后仍保留指定用户授权。
        指定授权用户同时拥有 VIP 观影室创建权限；全员开放增强模式不会开放创建权限，普通用户仍可加入房间。
      </p>
      <label className='flex items-center gap-2'>
        <input
          type='checkbox'
          checked={policy.everyone}
          disabled={!ready || saving}
          onChange={(event) =>
            setPolicy({ ...policy, everyone: event.target.checked })
          }
        />
        向全部已登录用户开放
      </label>
      <fieldset
        disabled={!ready || saving}
        className='my-4 flex flex-wrap gap-4'
      >
        <legend className='mb-2 text-sm font-medium'>指定授权用户</legend>
        {users.map((name) => (
          <label key={name} className='flex items-center gap-2'>
            <input
              type='checkbox'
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
            {name}
          </label>
        ))}
        {ready && users.length === 0 && (
          <p className='text-sm text-gray-500'>暂无可授权用户</p>
        )}
      </fieldset>
      <button
        type='button'
        disabled={!ready || saving}
        onClick={save}
        className='rounded bg-green-600 px-4 py-2 text-white disabled:opacity-50'
      >
        {saving ? '保存中…' : '保存增强权限'}
      </button>
      {message && (
        <p role='status' className='mt-3 text-sm'>
          {message}
        </p>
      )}
    </section>
  );
}
