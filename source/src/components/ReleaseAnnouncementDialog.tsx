'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import type { ReleaseAnnouncement } from '@/lib/types';

export default function ReleaseAnnouncementDialog() {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const acknowledged = useRef<string | null>(null);
  const [announcement, setAnnouncement] = useState<ReleaseAnnouncement | null>(
    null
  );
  const [reader, setReader] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const hidden = [
    '/tv',
    '/login',
    '/warning',
    '/admin',
    '/enhanced/admin',
    '/play',
    '/enhanced/play',
  ].some((path) => pathname === path || pathname.startsWith(path + '/'));
  useEffect(() => {
    let active = true;
    setAnnouncement(null);
    acknowledged.current = null;
    setError('');
    if (hidden) return;
    const refresh = async () => {
      try {
        const response = await fetch('/api/announcement', {
          cache: 'no-store',
        });
        if (!response.ok) return;
        const result = await response.json();
        if (!active) return;
        setReader(result.reader);
        let localRead: string | null = null;
        if (!result.reader) {
          try {
            localRead = localStorage.getItem('release-announcement:guest');
          } catch {
            /* Storage can be unavailable. */
          }
        }
        setAnnouncement(
          result.announcement &&
            !result.read &&
            acknowledged.current !== result.announcement.id &&
            localRead !== result.announcement.id
            ? result.announcement
            : null
        );
      } catch {
        /* Announcements must not prevent browsing. */
      }
    };
    void refresh();
    const focus = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', focus);
    return () => {
      active = false;
      window.removeEventListener('focus', focus);
    };
  }, [pathname, hidden]);
  useEffect(() => {
    if (announcement && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [announcement]);
  const markRead = async () => {
    if (!announcement) return;
    setSaving(true);
    setError('');
    try {
      if (reader) {
        const response = await fetch('/api/announcement/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: announcement.id }),
        });
        if (!response.ok) {
          const result = await response.json();
          throw new Error(result.error || '保存已读失败');
        }
      } else
        localStorage.setItem('release-announcement:guest', announcement.id);
      acknowledged.current = announcement.id;
      dialog.current?.close();
      setAnnouncement(null);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '保存已读失败，请重试'
      );
    } finally {
      setSaving(false);
    }
  };
  if (!announcement || hidden) return null;
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => event.preventDefault()}
      aria-labelledby='release-announcement-title'
      className='z-[3000] max-h-[85vh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-3xl bg-white p-6 text-gray-900 shadow-2xl backdrop:bg-black/60 dark:bg-gray-900 dark:text-white'
    >
      <p className='mb-2 text-xs font-semibold text-green-600 dark:text-green-400'>
        站点更新公告
      </p>
      <h2 id='release-announcement-title' className='mb-2 text-xl font-bold'>
        {announcement.title}
      </h2>
      <p className='mb-5 text-xs text-gray-500'>
        {new Date(announcement.publishedAt).toLocaleString('zh-CN')}
      </p>
      <div className='mb-6 whitespace-pre-wrap break-words text-sm leading-7'>
        {announcement.content}
      </div>
      {error && (
        <p role='alert' className='mb-3 text-sm text-red-500'>
          {error}
        </p>
      )}
      <button
        type='button'
        onClick={markRead}
        disabled={saving}
        className='w-full rounded-xl bg-green-600 px-4 py-3 font-semibold text-white hover:bg-green-700 disabled:opacity-60'
      >
        {saving ? '保存中…' : '已读，不再显示'}
      </button>
    </dialog>
  );
}
