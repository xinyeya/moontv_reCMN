import { ApiError } from './errors.js';
export function createWebRequest(config, fetcher = fetch) {
  const origins = new Set(['https://www.yinhuadm.cc', 'https://www.yinhuadm.xyz', 'https://otage.cc', 'https://www.otage.cc', 'https://www.agedm.io', 'https://player.mcue.cc', 'https://cj.lziapi.com', 'https://api.ffzyapi.com', 'https://jszyapi.com', 'https://cj.rycjapi.com', 'https://macapi1.com']);
  return async function request(value, referer) {
    let url = new URL(value);
    if (!origins.has(url.origin)) throw new ApiError('INVALID_INPUT', '站点地址不在源白名单', 400);
    try {
      for (let redirects = 0; redirects < 3; redirects++) {
        const response = await fetcher(url, { headers: { 'User-Agent': config.userAgent, ...(referer ? { Referer: referer } : {}) }, signal: AbortSignal.timeout(config.timeout), redirect: 'manual', cache: 'no-store' });
        if ([301,302,303,307,308].includes(response.status)) {
          const target = new URL(response.headers.get('location'), url);
          await response.body?.cancel();
          if (target.origin !== url.origin) throw new ApiError('SOURCE_OFFLINE', '源站跳转到了未核实的域名');
          url = target; continue;
        }
        if ([429,503].includes(response.status)) throw new ApiError('RATE_LIMIT', '源站限制请求频率或暂时维护', 429);
        if (response.status === 404) throw new ApiError('NOT_FOUND', '源站页面不存在', 404);
        if (!response.ok) throw new ApiError('SOURCE_OFFLINE', `源站 HTTP ${response.status}`);
        if (Number(response.headers.get('content-length')) > 5 * 1024 * 1024) { await response.body?.cancel(); throw new ApiError('SOURCE_OFFLINE', '源站响应过大'); }
        const reader = response.body.getReader(); let size = 0; const chunks = [];
        try {
          let chunk = await reader.read(); while (!chunk.done) { const value = chunk.value; size += value.length; if (size > 5 * 1024 * 1024) throw new ApiError('SOURCE_OFFLINE', '源站响应过大'); chunks.push(Buffer.from(value)); chunk = await reader.read(); }
        } finally { await reader.cancel(); }
        const html = Buffer.concat(chunks).toString('utf8');
        if (/请输入验证码|captcha|cf-chl-/i.test(html) && !/player_\w+\s*=/.test(html)) throw new ApiError('AUTH_REQUIRED', '源站要求验证码或浏览器验证，当前无法自动请求', 403);
        return html;
      }
      throw new ApiError('SOURCE_OFFLINE', '源站跳转次数过多');
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (['TimeoutError','AbortError'].includes(error.name)) throw new ApiError('SOURCE_TIMEOUT', '源站请求超时', 504);
      throw new ApiError('SOURCE_OFFLINE', '无法连接源站或解析响应');
    }
  };
}

