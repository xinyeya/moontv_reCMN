let sessionCheck: Promise<{ authenticated: boolean } | null> | undefined;
let redirecting = false;

export async function fetchWithSession(
  url: string,
  options?: RequestInit
): Promise<Response> {
  const response = await fetch(url, {
    ...options,
    credentials: options?.credentials || 'same-origin',
  });
  if (response.ok) return response;
  if (
    response.status === 401 &&
    typeof window !== 'undefined' &&
    !['/login', '/warning'].includes(window.location.pathname)
  ) {
    // A failed data endpoint is not proof that the shared login has expired.
    if (!sessionCheck) {
      sessionCheck = fetch('/api/enhanced-access', {
        cache: 'no-store',
        credentials: 'same-origin',
      })
        .then((result) => (result.ok ? result.json() : null))
        .catch(() => null);
    }
    const session = await sessionCheck;
    sessionCheck = undefined;
    if (session?.authenticated === false && !redirecting) {
      redirecting = true;
      const login = new URL('/login', window.location.origin);
      login.searchParams.set(
        'redirect',
        window.location.pathname + window.location.search
      );
      window.location.assign(login.toString());
    }
  }
  throw new Error(`请求 ${url} 失败: ${response.status}`);
}
