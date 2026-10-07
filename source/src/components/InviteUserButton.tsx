'use client';

import { useRouter } from 'next/navigation';
import { ReactNode, useState } from 'react';

export default function InviteUserButton({
  loggedIn,
  returnTo,
  className,
  children,
}: {
  loggedIn: boolean;
  returnTo: string;
  className: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [manualText, setManualText] = useState('');
  const invite = async () => {
    if (!loggedIn) {
      router.push('/login?redirect=' + encodeURIComponent(returnTo));
      return;
    }
    setBusy(true);
    setMessage('');
    setManualText('');
    try {
      const response = await fetch('/api/invite', {
        method: 'POST',
        cache: 'no-store',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '生成邀请失败');
      const link = new URL('/login', window.location.origin);
      link.searchParams.set('mode', 'register');
      link.searchParams.set('invite', data.code);
      const text = [
        '邀请你来' + data.siteName + '，一起发现想看的电影、剧集和短剧！',
        '注册入口：' + link.toString(),
        '我的专属邀请码：' + data.code,
        '打开链接，填写用户名和密码即可注册；邀请码已自动填写。',
      ].join('\n');
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        const input = document.createElement('textarea');
        input.value = text;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        try {
          copied = document.execCommand('copy');
        } finally {
          input.remove();
        }
      }
      if (copied) setMessage('邀请内容已复制，粘贴分享给朋友即可');
      else {
        setManualText(text);
        setMessage('自动复制未成功，请长按或选中下方内容复制');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '生成邀请失败');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className='border-b border-gray-100 dark:border-gray-800'>
      <button
        type='button'
        onClick={invite}
        disabled={busy}
        className={className + ' disabled:opacity-60'}
      >
        {children}
      </button>
      {message && (
        <p
          role='status'
          className='px-5 pb-4 text-sm text-green-600 dark:text-green-400'
        >
          {message}
        </p>
      )}
      {manualText && (
        <textarea
          aria-label='完整邀请内容'
          readOnly
          value={manualText}
          rows={6}
          onFocus={(event) => event.currentTarget.select()}
          className='mx-5 mb-4 w-[calc(100%-2.5rem)] rounded-xl bg-gray-100 p-3 text-sm dark:bg-gray-800'
        />
      )}
    </div>
  );
}
