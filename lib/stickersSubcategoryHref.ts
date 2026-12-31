/**
 * Normalize sticker subcategory CMS linkUrl / title → storefront href.
 * Shared by /stickers cards and Header search (handles missing leading `/`).
 */
/** A stray "%" in a URL or CMS title must not throw. */
export function safeDecodeSlug(value: string): string {
  try {
    return decodeURIComponent(value || '')
  } catch {
    return value || ''
  }
}

export function toStickersSubcategorySlug(value: string): string {
  return safeDecodeSlug(value || '')
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Canonical URL slugs that differ from the catalog subcategory title. */
export function stickersSubcategorySlugAliases(slug: string): string[] {
  const normalized = toStickersSubcategorySlug(slug)
  if (normalized === 'stationery' || normalized === 'stationery-essentials') {
    return ['stationery', 'stationery-essentials']
  }
  if (normalized === 'mixed' || normalized === 'mixed-labels') {
    return ['mixed', 'mixed-labels']
  }
  return normalized ? [normalized] : []
}

export function productMatchesStickersSubcategorySlug(
  productSubcategory: string | undefined,
  slug: string
): boolean {
  const productSlug = toStickersSubcategorySlug(productSubcategory || '')
  if (!productSlug) return false
  const aliases = stickersSubcategorySlugAliases(slug)
  if (aliases.includes(productSlug)) return true
  if (aliases.includes('stationery') && productSlug.includes('stationery')) return true
  if (aliases.includes('mixed-labels') && productSlug.includes('mixed')) return true
  return false
}

export function getStickersSubcategoryHref(item: { title: string; linkUrl: string }): string {
  let raw = (item.linkUrl || '').trim()
  if (raw && !raw.startsWith('/')) {
    raw = `/${raw}`
  }
  if (raw === '/stickers') return '/stickers'
  if (raw.startsWith('/stickers/')) {
    const segment = raw.split('/').filter(Boolean).pop() || ''
    const normalized = toStickersSubcategorySlug(segment)
    if (normalized) return `/stickers/${normalized}`
  }
  const fallback = toStickersSubcategorySlug(item.title)
  return fallback ? `/stickers/${fallback}` : '/stickers'
}
