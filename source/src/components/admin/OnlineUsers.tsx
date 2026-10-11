'use client';

import { useEffect, useState } from 'react';

interface OnlineState {
  online: number; otherOnline: number; loggedIn: number; guests: number; playing: number; inRoom: number; updatedAt: number;
  users: Array<{ username: string; playing: boolean; inRoom: boolean; tabs: number }>;
}
export default function OnlineUsers() {
  const [data, setData] = useState<OnlineState | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController(); let pending = false;
    const refresh = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const response = await fetch('/api/admin/online', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('在线状态读取失败，请勿将其视为无人在线');
        setData(await response.json()); setError('');
      } catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '读取失败'); }
      finally { pending = false; }
    };
    void refresh(); const timer = setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  return <section className='rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30'>
    <h4 className='font-semibold'>当前在线用户</h4>
    {error && <p role='alert' className='mt-2 text-sm text-red-600'>{error}</p>}
    {data ? <>
      <p className='mt-2 text-lg'>在线 {data.online} · 登录用户 {data.loggedIn} · 游客 {data.guests}</p>
      <p className='text-sm'>除站长本人外，其他在线用户 {data.otherOnline}</p>
      <p className='text-sm'>播放中 {data.playing} · 观影室中 {data.inRoom}</p>
      <p className='mt-2 text-xs text-gray-500'>按最近 90 秒心跳统计，同账号多页签合并；游客按浏览器合并。最后更新：{new Date(data.updatedAt).toLocaleTimeString('zh-CN')}</p>
      {data.users.length > 0 && <ul className='mt-3 space-y-1 text-sm'>{data.users.map(user => <li key={user.username}>{user.username} · {user.playing ? '播放中' : '浏览中'}{user.inRoom ? ' · 观影室' : ''} · {user.tabs} 个页面</li>)}</ul>}
      <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>更新会中断观影室和站点服务；请参考在线状态安排更新时间。重启后统计会等待新心跳恢复。</p>
    </> : <p className='mt-2 text-sm'>正在读取在线状态…</p>}
  </section>;
}
