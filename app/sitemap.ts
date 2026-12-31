import type { MetadataRoute } from 'next'
import { readCatalogSnapshot } from '@/lib/server/catalogStore'
import { keepLastGoodRender } from '@/lib/seo/revalidationGuard'
import { readCmsNavForSitemap } from '@/lib/server/readCmsNavForSitemap'
import { getPublicSiteUrl } from '@/lib/publicSiteUrl'
import { buildStorefrontSitemapListingPaths } from '@/lib/storefrontSitemapPaths'

/** Refresh hourly so new products and CMS collections appear without a deploy. */
export const revalidate = 3600

function validDate(value: unknown): Date | undefined {
  const time = typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isFinite(time) && time > 0 ? new Date(time) : undefined
}

/**
 * Public SEO URLs only. Private cart/checkout/account paths are omitted (also Disallow in robots.ts).
 * Inactive CMS collections and hubs stay out until they are turned back on.
 * `lastModified` is omitted without a real edit date; a build timestamp teaches Google to ignore it.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getPublicSiteUrl()
  let catalogFailed = false
  const [snapshot, cmsNav] = await Promise.all([
    readCatalogSnapshot({ onRemoteError: () => (catalogFailed = true) }),
    readCmsNavForSitemap(),
  ])
  if (catalogFailed) keepLastGoodRender('sitemap catalog')
  const catalog = snapshot.products
  const latestCatalogUpdate = catalog
    .map((p) => (p.updatedAt ? Date.parse(p.updatedAt) : NaN))
    .filter((v) => Number.isFinite(v))
    .reduce((max, v) => Math.max(max, v), 0)
  const catalogLastModified = latestCatalogUpdate ? { lastModified: new Date(latestCatalogUpdate) } : {}

  const listingPaths = buildStorefrontSitemapListingPaths(cmsNav)
  const staticEntries = listingPaths.map(({ path: routePath, priority, changeFrequency }) => ({
    url: `${base}${routePath}`,
    ...(routePath.startsWith('/stickers/') && routePath !== '/stickers/custom' ? catalogLastModified : {}),
    changeFrequency,
    priority,
  }))

  const productEntries: MetadataRoute.Sitemap = catalog
    .filter((p) => p?.id && p.hasDetailPage !== false)
    .map((p) => {
      const lastModified = validDate(p.updatedAt)
      return {
        url: `${base}/products/${encodeURIComponent(p.id)}`,
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      }
    })

  const catalogPageEntries: MetadataRoute.Sitemap = [
    {
      url: `${base}/stickers`,
      ...catalogLastModified,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${base}/hot-goods`,
      ...catalogLastModified,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
  ]

  const merged = [...staticEntries, ...catalogPageEntries, ...productEntries]
  const deduped = new Map<string, MetadataRoute.Sitemap[number]>()
  for (const entry of merged) deduped.set(entry.url, entry)
  return Array.from(deduped.values())
}
