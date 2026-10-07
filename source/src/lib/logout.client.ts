'use client';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

export async function logoutCurrentSession(): Promise<void> {
  const auth = getAuthInfoFromBrowserCookie();
  // WebView can restore an old cookie from disk after its process is killed.
  // Keep the logout decision in DOM storage so that cookie cannot restore the UI.
  if (auth) {
    localStorage.setItem('maoying.logged-out-session', JSON.stringify({
      username: auth.username || '',
      timestamp: auth.timestamp || 0,
    }));
  }
  document.cookie = 'auth=; Path=/; Max-Age=0; SameSite=Lax';
  const response = await fetch('/api/logout', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!response.ok) throw new Error('注销请求失败');
}
