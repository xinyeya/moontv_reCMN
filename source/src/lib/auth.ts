import type { NextRequest } from 'next/server';

function parseAuthCookie(value: string) {
  let decoded = value;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = JSON.parse(decoded);
      return result && typeof result === 'object' ? result : null;
    } catch {
      /* Try the next encoding layer. */
    }
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      return null;
    }
  }
  return null;
}

// CookieManager may restore a cookie that was deleted just before App shutdown.
export function discardLoggedOutAuthCookie(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const value = document.cookie.split(';').map(cookie => cookie.trim())
      .find(cookie => cookie.startsWith('auth='))?.slice(5);
    if (!value) return false;
    const auth = parseAuthCookie(value);
    const saved = localStorage.getItem('maoying.logged-out-session');
    if (!auth || !saved) return false;
    const logout = JSON.parse(saved);
    if (logout.username !== (auth.username || '') ||
        Number(auth.timestamp || 0) > Number(logout.timestamp)) return false;
    document.cookie = 'auth=; Path=/; Max-Age=0; SameSite=Lax';
    return true;
  } catch {
    return false;
  }
}

// 从cookie获取认证信息 (服务端使用)
export function getAuthInfoFromCookie(request: NextRequest): {
  password?: string;
  username?: string;
  signature?: string;
  timestamp?: number;
} | null {
  const authCookie = request.cookies.get('auth');

  if (!authCookie) {
    return null;
  }

  try {
    return parseAuthCookie(authCookie.value);
  } catch (error) {
    return null;
  }
}

// 从cookie获取认证信息 (客户端使用)
export function getAuthInfoFromBrowserCookie(): {
  password?: string;
  username?: string;
  signature?: string;
  timestamp?: number;
  role?: 'owner' | 'admin' | 'user';
} | null {
  if (typeof window === 'undefined') {
    return null;
  }

  if (discardLoggedOutAuthCookie()) return null;

  try {
    // 解析 document.cookie
    const cookies = document.cookie.split(';').reduce((acc, cookie) => {
      const trimmed = cookie.trim();
      const firstEqualIndex = trimmed.indexOf('=');

      if (firstEqualIndex > 0) {
        const key = trimmed.substring(0, firstEqualIndex);
        const value = trimmed.substring(firstEqualIndex + 1);
        if (key && value) {
          acc[key] = value;
        }
      }

      return acc;
    }, {} as Record<string, string>);

    const authCookie = cookies['auth'];
    if (!authCookie) {
      return null;
    }

    return parseAuthCookie(authCookie);
  } catch (error) {
    return null;
  }
}
