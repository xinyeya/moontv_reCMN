/** Keep return URLs on this site and map only routes supported by enhanced mode. */
export function loginDestination(
  requested: string | null,
  enhancedAllowed: boolean
): string {
  if (
    !requested ||
    !requested.startsWith('/') ||
    requested.startsWith('//') ||
    requested.includes('\\')
  ) {
    return enhancedAllowed ? '/enhanced' : '/';
  }
  if (!enhancedAllowed) return requested;
  const url = new URL(requested, 'http://localhost');
  const routes: Record<string, string> = {
    '/': '/enhanced',
    '/search': '/enhanced/search',
    '/play': '/enhanced/play',
    '/douban': '/enhanced/douban',
    '/mine': '/enhanced/mine',
  };
  return routes[url.pathname]
    ? routes[url.pathname] + url.search + url.hash
    : requested;
}
