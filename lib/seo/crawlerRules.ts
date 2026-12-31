/**
 * Crawl rules shared by robots.ts and its regression test.
 * Google applies the longest matching rule, so a specific Allow beats `Disallow: /api/`.
 */

/**
 * Read-only endpoints Google needs to render public pages the way customers see them.
 * Keep `/api/site-config/public` out: it carries promo codes and bank details, so CMS copy
 * must reach crawlers through server-rendered props instead.
 * JSON endpoints listed here also send `X-Robots-Tag: noindex` (next.config.js).
 */
export const CRAWLER_RENDER_API_ALLOWS = [
  '/api/storefront-media?',
  '/api/catalog/public',
  '/api/media/public',
  '/api/community/public',
  '/api/products/*/reviews',
]

export const CRAWLER_DISALLOWS = [
  '/admin/',
  '/api/',
  '/auth/',
  '/cart',
  '/checkout',
  '/orders',
  '/profile',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/unsubscribe',
  '/success',
]

function ruleMatches(rule: string, path: string): boolean {
  const anchored = rule.endsWith('$')
  const body = (anchored ? rule.slice(0, -1) : rule)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*')
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path)
}

/** Google semantics: longest match wins, Allow wins a tie. */
export function isCrawlAllowed(
  path: string,
  allow: string[] = ['/', ...CRAWLER_RENDER_API_ALLOWS],
  disallow: string[] = CRAWLER_DISALLOWS
): boolean {
  const longest = (rules: string[]) =>
    rules.filter((rule) => ruleMatches(rule, path)).reduce((max, rule) => Math.max(max, rule.length), -1)
  return longest(allow) >= longest(disallow)
}
