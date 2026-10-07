'use client';
import { useEffect, useState } from 'react';

import type { ReleaseAnnouncement } from '@/lib/types';

export default function AnnouncementPublisher() {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [current, setCurrent] = useState<ReleaseAnnouncement | null>(null);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    fetch('/api/admin/announcement', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || '读取失败');
        setCurrent(data.announcement);
        setTitle(data.announcement?.title || '功能更新');
        setContent(data.announcement?.content || '');
        setReady(true);
      })
      .catch((error) => setMessage(error.message || '读取失败'));
  }, []);
  const publish = async () => {
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/announcement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '发布失败');
      setCurrent(data.announcement);
      setMessage('公告已发布，用户下次进入页面时会看到新公告');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '发布失败');
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className='mt-6 rounded-xl border border-gray-200 p-5 dark:border-gray-700'>
      <h3 className='mb-2 text-lg font-bold'>版本公告（仅站长可发布）</h3>
      <p className='mb-4 text-xs text-gray-500'>
        每次发布都会生成新版本。用户点击已读后不再显示，下一次发布会重新提示。
      </p>
      {current && (
        <p className='mb-4 text-sm text-gray-500'>
          当前公告：{current.title} ·{' '}
          {new Date(current.publishedAt).toLocaleString('zh-CN')}
        </p>
      )}
      <label className='mb-4 block text-sm'>
        公告标题
        <input
          value={title}
          maxLength={100}
          onChange={(event) => setTitle(event.target.value)}
          className='mt-2 block w-full rounded-lg border border-gray-300 bg-white p-3 dark:border-gray-600 dark:bg-gray-800'
        />
      </label>
      <label className='mb-4 block text-sm'>
        更新内容
        <textarea
          value={content}
          maxLength={10000}
          rows={8}
          onChange={(event) => setContent(event.target.value)}
          placeholder='例如：新增邀请用户、投屏功能；优化移动端分类和榜单…'
          className='mt-2 block w-full rounded-lg border border-gray-300 bg-white p-3 dark:border-gray-600 dark:bg-gray-800'
        />
      </label>
      <button
        type='button'
        onClick={publish}
        disabled={!ready || saving || !title.trim() || !content.trim()}
        className='rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50'
      >
        {saving ? '发布中…' : '发布新公告'}
      </button>
      {message && (
        <p
          role='status'
          className='mt-3 text-sm text-green-600 dark:text-green-400'
        >
          {message}
        </p>
      )}
    </section>
  );
}
