import type { SubcategoryItem } from '@/lib/contentStore'
import { getStickersSubcategoryHref, toStickersSubcategorySlug } from '@/lib/stickersSubcategoryHref'

export type SubcategoryParent = 'stickers' | 'stamps' | 'phone-cases' | 'hot-goods'

/**
 * Default link when admin leaves Link URL blank.
 * Only Stickers has real `/stickers/[slug]` pages today — other parents use the hub route
 * until sister subcategory routes ship (see header-search-subcategories-and-backlog E).
 */
export function buildCategorySubcategoryPath(
  category: SubcategoryParent,
  title: string
): string {
  const slug = toStickersSubcategorySlug(title)
  if (category === 'stickers') {
    if (!slug) return '/stickers'
    // Known destinations that must not be title-slugged away from dedicated routes
    const t = (title || '').trim().toLowerCase()
    if (t === 'bespoke labels' || t === 'custom') return '/stickers/custom'
    if (t.includes('stationery')) return '/stickers/stationery'
    if (t.includes('mixed')) return '/stickers/mixed-labels'
    return `/stickers/${slug}`
  }
  if (category === 'stamps') return '/stamp'
  if (category === 'phone-cases') return '/phone-cases'
  if (category === 'hot-goods') return '/hot-goods'
  return ''
}

/** Ensure leading `/`, fix legacy `/stamps` → `/stamp`, canonicalize sticker paths. */
export function normalizeSubcategoryLinkUrl(
  category: SubcategoryParent,
  title: string,
  linkUrl: string
): string {
  let raw = (linkUrl || '').trim()
  if (!raw) {
    return buildCategorySubcategoryPath(category, title)
  }
  if (!raw.startsWith('/')) {
    raw = `/${raw}`
  }
  // Legacy admin builder used plural /stamps — storefront hub is /stamp only
  raw = raw.replace(/^\/stamps(\/|$)/i, '/stamp$1')

  if (category === 'stickers') {
    return getStickersSubcategoryHref({ title, linkUrl: raw })
  }

  // Non-sticker parents: no [slug] routes yet — keep hub if path looks like a missing nested page
  if (category === 'stamps') {
    if (raw === '/stamp' || raw.startsWith('/stamp/')) return '/stamp'
    return raw.startsWith('/') ? raw : '/stamp'
  }
  if (category === 'phone-cases') {
    if (raw === '/phone-cases' || raw.startsWith('/phone-cases/')) return '/phone-cases'
    return raw
  }
  if (category === 'hot-goods') {
    if (raw === '/hot-goods' || raw.startsWith('/hot-goods/')) return '/hot-goods'
    return raw
  }
  return raw
}

/**
 * Persist-time / rehydrate hygiene for CMS subcategory linkUrl rows
 * (e.g. live "Stationery Essentials" → `stickers/Stationery` without leading slash).
 */
export function migrateSubcategoryLinkUrls<T extends SubcategoryItem>(items: T[]): T[] {
  if (!Array.isArray(items)) return items
  return items.map((item) => {
    const category = (item.category || 'stickers') as SubcategoryParent
    const next = normalizeSubcategoryLinkUrl(category, item.title || '', item.linkUrl || '')
    const prev = (item.linkUrl || '').trim()
    if (!next || next === prev) return item
    return {
      ...item,
      linkUrl: next,
      updatedAt: new Date(),
    } as T
  })
}

/** Page title saved when the admin leaves Page Title blank. Only sticker collections get a suffix. */
export function defaultSubcategoryPageTitle(category: SubcategoryParent, title: string): string {
  return category === 'stickers' ? `${title} Stickers` : title
}

/** The storefront shows the image whenever one is stored, so choosing Emoji must drop it. */
export function subcategoryImageForIconType(iconType: 'emoji' | 'image', imageUrl: string | undefined): string {
  return iconType === 'emoji' ? '' : imageUrl || ''
}

/**
 * Explains why an admin-entered link would be rewritten on save. Returns null when it is usable.
 * Blank is allowed: the link is generated from the title.
 */
export function validateSubcategoryLinkUrl(category: SubcategoryParent, linkUrl: string): string | null {
  const raw = (linkUrl || '').trim()
  if (!raw) return null
  if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) {
    return 'External links are not supported here. Use a page on this site.'
  }
  if (category !== 'stickers') return null
  if (/[?#]/.test(raw)) {
    return 'Query strings and anchors (? or #) are not supported. Use /stickers/your-collection.'
  }
  const path = (raw.startsWith('/') ? raw : `/${raw}`).replace(/\/+$/, '')
  if (path === '/stickers') return null
  const match = path.match(/^\/stickers\/([^/]+)$/)
  if (!match || !toStickersSubcategorySlug(match[1])) {
    return 'Sticker subcategories can only link to /stickers or /stickers/your-collection.'
  }
  return null
}

/** Another subcategory already using the link this one would get, if any. */
export function findSubcategoryLinkConflict<T extends { id?: string; title?: string; linkUrl?: string }>(
  category: SubcategoryParent,
  title: string,
  linkUrl: string,
  siblings: readonly T[],
  currentId?: string
): { href: string; title: string } | null {
  if (category !== 'stickers' || (!(title || '').trim() && !(linkUrl || '').trim())) return null
  const href = normalizeSubcategoryLinkUrl(category, title || '', linkUrl || '')
  if (!href || href === '/stickers') return null
  const other = siblings.find(
    (item) =>
      item.id !== currentId &&
      getStickersSubcategoryHref({ title: item.title || '', linkUrl: item.linkUrl || '' }) === href
  )
  return other ? { href, title: other.title || '' } : null
}
