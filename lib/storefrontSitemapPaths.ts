import { getStickersSubcategoryHref } from './stickersSubcategoryHref'

export type SitemapPathEntry = {
  path: string
  priority: number
  changeFrequency: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'
}

export type CmsSitemapSubcategory = {
  category?: string
  title?: string
  linkUrl?: string
  isActive?: boolean
}

export type CmsSitemapCategory = {
  title?: string
  linkUrl?: string
  isActive?: boolean
}

/** Public shop URLs that stay in the sitemap regardless of CMS tiles. */
export const STOREFRONT_SITEMAP_CORE_PATHS: SitemapPathEntry[] = [
  { path: '', priority: 1, changeFrequency: 'weekly' },
  { path: '/stickers', priority: 0.9, changeFrequency: 'weekly' },
  { path: '/hot-goods', priority: 0.9, changeFrequency: 'weekly' },
  { path: '/custom-design', priority: 0.75, changeFrequency: 'monthly' },
  { path: '/fundraising', priority: 0.7, changeFrequency: 'monthly' },
  { path: '/about', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/contact', priority: 0.65, changeFrequency: 'monthly' },
  { path: '/help', priority: 0.55, changeFrequency: 'monthly' },
  { path: '/benefits', priority: 0.55, changeFrequency: 'monthly' },
  { path: '/community', priority: 0.55, changeFrequency: 'weekly' },
  { path: '/privacy', priority: 0.4, changeFrequency: 'yearly' },
  { path: '/terms', priority: 0.4, changeFrequency: 'yearly' },
  { path: '/refund', priority: 0.4, changeFrequency: 'yearly' },
  { path: '/promo-codes', priority: 0.35, changeFrequency: 'monthly' },
]

/** Live active sticker collections when CMS cannot be read. */
export const STOREFRONT_SITEMAP_FALLBACK_STICKER_PATHS: SitemapPathEntry[] = [
  { path: '/stickers/custom', priority: 0.85, changeFrequency: 'monthly' },
  { path: '/stickers/basic', priority: 0.75, changeFrequency: 'weekly' },
  { path: '/stickers/premium', priority: 0.75, changeFrequency: 'weekly' },
  { path: '/stickers/mixed-labels', priority: 0.75, changeFrequency: 'weekly' },
  { path: '/stickers/stationery', priority: 0.75, changeFrequency: 'weekly' },
]

function normalizePath(path: string): string {
  const raw = (path || '').trim()
  if (!raw || raw === '/') return ''
  return raw.startsWith('/') ? raw.replace(/\/+$/, '') : `/${raw.replace(/\/+$/, '')}`
}

function stickerHrefFromCms(item: CmsSitemapSubcategory): string {
  return getStickersSubcategoryHref({
    title: String(item.title || ''),
    linkUrl: String(item.linkUrl || ''),
  })
}

function isActiveFlag(value: unknown): boolean {
  return value === true
}

/**
 * Build crawlable listing URLs from CMS.
 * Inactive sticker collections, Stamps, and Phone Cases stay out until re-enabled.
 */
export function buildStorefrontSitemapListingPaths(input: {
  subcategoryItems?: CmsSitemapSubcategory[] | null
  categoryItems?: CmsSitemapCategory[] | null
}): SitemapPathEntry[] {
  const subs = Array.isArray(input.subcategoryItems) ? input.subcategoryItems : []
  const cats = Array.isArray(input.categoryItems) ? input.categoryItems : []
  const hasCmsNav = subs.length > 0 || cats.length > 0

  const stickerPaths: SitemapPathEntry[] = []
  if (hasCmsNav && subs.length > 0) {
    const seen = new Set<string>()
    for (const item of subs) {
      if ((item.category || 'stickers') !== 'stickers') continue
      if (!isActiveFlag(item.isActive)) continue
      const href = normalizePath(stickerHrefFromCms(item))
      if (!href.startsWith('/stickers/') || href === '/stickers') continue
      // The customize tool is noindex even if a CMS card points at it.
      if (href === '/stickers/customize') continue
      if (seen.has(href)) continue
      seen.add(href)
      const monthly = href === '/stickers/custom'
      stickerPaths.push({
        path: href,
        priority: monthly ? 0.85 : 0.75,
        changeFrequency: monthly ? 'monthly' : 'weekly',
      })
    }
  } else {
    stickerPaths.push(...STOREFRONT_SITEMAP_FALLBACK_STICKER_PATHS)
  }

  const extraHubs: SitemapPathEntry[] = []
  for (const cat of cats) {
    if (!isActiveFlag(cat.isActive)) continue
    const href = normalizePath(String(cat.linkUrl || ''))
    if (href === '/stamp') {
      extraHubs.push({ path: '/stamp', priority: 0.7, changeFrequency: 'weekly' })
    }
    if (href === '/phone-cases') {
      extraHubs.push({ path: '/phone-cases', priority: 0.5, changeFrequency: 'monthly' })
    }
  }

  const merged = [...STOREFRONT_SITEMAP_CORE_PATHS, ...stickerPaths, ...extraHubs]
  const deduped = new Map<string, SitemapPathEntry>()
  for (const entry of merged) {
    const key = normalizePath(entry.path)
    if (!deduped.has(key)) deduped.set(key, { ...entry, path: key })
  }
  return Array.from(deduped.values())
}
