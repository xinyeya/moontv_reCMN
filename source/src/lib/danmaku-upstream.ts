export const PLUS_DANMAKU_BASE = 'https://mtvpls-danmu.netlify.app/87654321';
let publicRetryAt = 0;

/** A brief cooldown avoids retrying an unavailable public service on every request. */
export async function fetchDanmakuUpstream({
  mode,
  selfUrl,
  selfAvailable,
  route,
  search,
  init,
}: {
  mode: 'self' | 'public-fallback';
  selfUrl: string;
  selfAvailable: boolean;
  route: string;
  search: string;
  init: RequestInit;
}): Promise<Response> {
  if (mode === 'public-fallback' && Date.now() >= publicRetryAt) {
    try {
      const response = await fetch(PLUS_DANMAKU_BASE + '/' + route + search, {
        ...init,
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) return response;
      await response.body?.cancel();
    } catch {
      // Network errors and timeouts use the configured self-hosted service.
    }
    publicRetryAt = Date.now() + 60000;
  }
  if (!selfAvailable) throw new Error('Self-hosted danmaku is not configured');
  return fetch(selfUrl, { ...init, signal: AbortSignal.timeout(30000) });
}
