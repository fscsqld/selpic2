import type { MetadataRoute } from 'next'
import { getPublicSiteUrl } from '@/lib/publicSiteUrl'
import { CRAWLER_DISALLOWS, CRAWLER_RENDER_API_ALLOWS } from '@/lib/seo/crawlerRules'

/**
 * Crawl rules for Google Search Console.
 * Allow public shop URLs and the read-only APIs needed to render them;
 * block admin/API/auth and private commerce/account paths.
 */
export default function robots(): MetadataRoute.Robots {
  const base = getPublicSiteUrl()
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', ...CRAWLER_RENDER_API_ALLOWS],
        disallow: CRAWLER_DISALLOWS,
      },
    ],
    host: base,
    sitemap: [`${base}/sitemap.xml`],
  }
}
