export function loadConfig(env = process.env) {
  const number = (name, fallback, min, max) => {
    const value = Number(env[name] ?? fallback);
    if (!Number.isInteger(value) || value < min || value > max)
      throw new Error(`Invalid configuration: ${name}`);
    return value;
  };
  if (env.ENABLE_YINHUA && !['true', 'false'].includes(env.ENABLE_YINHUA))
    throw new Error('Invalid configuration: ENABLE_YINHUA');
  if (env.ENABLE_OTAGE && !['true', 'false'].includes(env.ENABLE_OTAGE))
    throw new Error('Invalid configuration: ENABLE_OTAGE');
  const yinhuaBase = new URL(env.YINHUA_BASE_URL || 'https://www.yinhuadm.cc');
  if (
    !['https://www.yinhuadm.cc', 'https://www.yinhuadm.xyz'].includes(
      yinhuaBase.origin
    ) ||
    yinhuaBase.pathname !== '/' ||
    yinhuaBase.search ||
    yinhuaBase.username ||
    yinhuaBase.password
  )
    throw new Error('Invalid configuration: YINHUA_BASE_URL');
  const enabledProviders = (
    env.PLAYBACK_PROVIDERS ?? 'liangzi,feifan,jisu,ruyi,baofeng'
  )
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  if (
    enabledProviders.some(
      (v) => !['liangzi', 'feifan', 'jisu', 'ruyi', 'baofeng'].includes(v)
    )
  )
    throw new Error('Invalid configuration: PLAYBACK_PROVIDERS');
  return {
    enabledProviders: [...new Set(enabledProviders)],

    enableYinhua: env.ENABLE_YINHUA !== 'false',
    enableOtage: env.ENABLE_OTAGE !== 'false',
    yinhuaBase: yinhuaBase.origin,
    userAgent: env.USER_AGENT || 'Mozilla/5.0',
    timeout: number('REQUEST_TIMEOUT', 10000, 100, 60000),
    cacheMax: number('CACHE_MAX_ENTRIES', 500, 1, 10000),
    ttls: Object.fromEntries(
      ['search', 'detail', 'episodes', 'play'].map((key) => [
        key,
        number(
          `CACHE_${key.toUpperCase()}_TTL`,
          { search: 600, detail: 3600, episodes: 3600, play: 60 }[key],
          0,
          key === 'play' ? 300 : 86400
        ) * 1000,
      ])
    ),

    origins: (env.CORS_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

