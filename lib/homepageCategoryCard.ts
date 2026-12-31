/** Storefront Shop by Category card overlay. CMS keys stay; UI chrome is gated. */

const NON_CATALOG_HOME_TITLES = new Set(['Custom Design', 'SELPIC N'])

export function homepageCategoryCardEmoji(emoji: string | undefined | null): string {
  return (emoji || '').trim()
}

export function newParentCategoryChrome(): { emoji: string; tags: string[] } {
  return { emoji: '', tags: [] }
}

export function homepageCategoryCardTags(tags: string[] | undefined | null): string[] {
  if (!Array.isArray(tags)) return []
  return tags.map((tag) => String(tag).trim()).filter(Boolean)
}

const NON_CATALOG_HOME_PATHS = new Set(['/custom-design', '/community'])

type CategoryCardRef = {
  id?: string | null
  title?: string | null
  linkUrl?: string | null
  categoryType?: string | null
}

/** Lowercase path of a CMS link: leading slash, no query, hash or trailing slash. External URLs return ''. */
export function normalizeCategoryLinkPath(linkUrl: string | undefined | null): string {
  const raw = String(linkUrl || '').trim()
  if (!raw || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) return ''
  const path = raw.split(/[?#]/)[0].trim().toLowerCase().replace(/\/+$/, '')
  if (!path) return '/'
  return path.startsWith('/') ? path : `/${path}`
}

/** Finds the Custom Design card by link, then by its seeded id, then by title, so renames keep working. */
export function findCustomDesignCategory<T extends CategoryCardRef>(
  categories: readonly T[] | undefined | null
): T | undefined {
  const list = Array.isArray(categories) ? categories.filter(Boolean) : []
  return (
    list.find((c) => normalizeCategoryLinkPath(c.linkUrl) === '/custom-design') ||
    list.find((c) => c.id === 'category-6') ||
    list.find((c) => String(c.title || '').trim().toLowerCase() === 'custom design')
  )
}

export function shouldShowHomepageCategoryProductCount(
  title: string | undefined | null,
  count: number,
  linkUrl?: string | null
): boolean {
  if (!Number.isFinite(count) || count <= 0) return false
  const name = (title || '').trim()
  if (!name || NON_CATALOG_HOME_TITLES.has(name)) return false
  if (NON_CATALOG_HOME_PATHS.has(normalizeCategoryLinkPath(linkUrl))) return false
  return true
}

export type CategoryProductCounts = {
  stickers: number
  stamps: number
  phoneCases: number
  marketS: number
  bundles: number
  byCategory: Record<string, number>
}

/** SKU count for a category card. Shared by the homepage and Admin Category Management. */
export function countProductsForCategoryCard(category: CategoryCardRef, counts: CategoryProductCounts): number {
  const normalize = (value: string | undefined | null) => (value || '').toLowerCase().replace(/[\s-]/g, '')
  const type = normalize(category.categoryType)
  const title = normalize(category.title)
  const link = normalize(category.linkUrl)

  // A known hub link wins over words in a renamed title.
  if (!type) {
    const hub = normalizeCategoryLinkPath(category.linkUrl).split('/')[1] || ''
    if (hub === 'stickers') return counts.stickers
    if (hub === 'stamp' || hub === 'stamps') return counts.stamps
    if (hub === 'phone-cases') return counts.phoneCases
    if (hub === 'hot-goods') return counts.marketS
    if (hub === 'bundle') return counts.bundles
  }

  if (type === 'stickers' || title.includes('sticker') || link.includes('stickers')) return counts.stickers
  if (type === 'stamps' || title.includes('stamp') || link.includes('stamp')) return counts.stamps
  if (type === 'phonecases' || title.includes('phone') || link.includes('phone')) return counts.phoneCases
  if (
    type === 'hotgoods' ||
    title.includes('markets') ||
    title.includes('hotgoods') ||
    link.includes('hotgoods')
  ) {
    return counts.marketS
  }
  if (type === 'bundle' || title.includes('bundle') || link.includes('bundle')) return counts.bundles
  if (type && counts.byCategory[type] !== undefined) return counts.byCategory[type]
  return counts.byCategory[title] || 0
}

/** Link the homepage card really opens when it ignores the stored Link URL; '' when the stored link is used. */
export function overriddenHomepageCategoryLink(title: string | undefined | null, linkUrl: string | undefined | null): string {
  const stored = (linkUrl || '').trim()
  const fixed =
    title === 'Market S' ? '/hot-goods' : title === 'Stickers' ? '/stickers' : stored === '/products' ? '/stickers' : ''
  return fixed && fixed !== stored ? fixed : ''
}
