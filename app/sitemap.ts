import type { MetadataRoute } from 'next'
import { readCatalogProducts } from '@/lib/server/catalogStore'
import { readCmsNavForSitemap } from '@/lib/server/readCmsNavForSitemap'
import { getPublicSiteUrl } from '@/lib/publicSiteUrl'
import { buildStorefrontSitemapListingPaths } from '@/lib/storefrontSitemapPaths'

/**
 * Public SEO URLs only. Private cart/checkout/account paths are omitted (also Disallow in robots.ts).
 * Inactive CMS collections and hubs stay out until they are turned back on.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getPublicSiteUrl()
  const now = new Date()
  const [catalog, cmsNav] = await Promise.all([
    readCatalogProducts(),
    readCmsNavForSitemap(),
  ])
  const latestCatalogUpdate = catalog
    .map((p) => (p.updatedAt ? Date.parse(p.updatedAt) : NaN))
    .filter((v) => Number.isFinite(v))
    .reduce((max, v) => Math.max(max, v), 0)
  const catalogLastModified = latestCatalogUpdate ? new Date(latestCatalogUpdate) : now

  const listingPaths = buildStorefrontSitemapListingPaths(cmsNav)
  const staticEntries = listingPaths.map(({ path: routePath, priority, changeFrequency }) => ({
    url: `${base}${routePath}`,
    lastModified: now,
    changeFrequency,
    priority,
  }))

  const productEntries: MetadataRoute.Sitemap = catalog
    .filter((p) => p.hasDetailPage !== false)
    .map((p) => ({
      url: `${base}/products/${encodeURIComponent(p.id)}`,
      lastModified: p.updatedAt ? new Date(p.updatedAt) : now,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    }))

  const catalogPageEntries: MetadataRoute.Sitemap = [
    {
      url: `${base}/stickers`,
      lastModified: catalogLastModified,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${base}/hot-goods`,
      lastModified: catalogLastModified,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
  ]

  const merged = [...staticEntries, ...catalogPageEntries, ...productEntries]
  const deduped = new Map<string, MetadataRoute.Sitemap[number]>()
  for (const entry of merged) deduped.set(entry.url, entry)
  return Array.from(deduped.values())
}
