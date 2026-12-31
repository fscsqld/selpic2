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

/** /stickers/custom was renamed from "Custom" to "Bespoke Labels"; products may carry either. */
const CUSTOM_SUBCATEGORY_ALIASES = ['custom', 'bespoke', 'bespoke-label', 'bespoke-labels']

/** Canonical URL slugs that differ from the catalog subcategory title. */
export function stickersSubcategorySlugAliases(slug: string): string[] {
  const normalized = toStickersSubcategorySlug(slug)
  if (normalized === 'stationery' || normalized === 'stationery-essentials') {
    return ['stationery', 'stationery-essentials']
  }
  if (normalized === 'mixed' || normalized === 'mixed-labels') {
    return ['mixed', 'mixed-labels']
  }
  if (CUSTOM_SUBCATEGORY_ALIASES.includes(normalized)) {
    return [...CUSTOM_SUBCATEGORY_ALIASES]
  }
  return normalized ? [normalized] : []
}

/**
 * Shared matcher for every sticker collection page.
 * Accepts the legacy name in any casing, the route slug, known aliases, and the
 * current CMS title of the row for that route (products store the title they were saved with).
 */
export function productMatchesStickersSubcategorySlug(
  productSubcategory: string | undefined,
  slug: string,
  cmsTitle?: string | null
): boolean {
  const productName = String(productSubcategory || '').trim().toLowerCase()
  const title = String(cmsTitle || '').trim().toLowerCase()
  // Plain comparison also covers titles with no Latin characters, which have an empty slug.
  if (productName && title && productName === title) return true
  const productSlug = toStickersSubcategorySlug(productSubcategory || '')
  if (!productSlug) return false
  if (title && toStickersSubcategorySlug(title) === productSlug) return true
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

/** Current CMS title of the sticker row that links to /stickers/[slug]. */
export function findStickersSubcategoryTitle(
  items: ReadonlyArray<{ category?: string; title?: string; linkUrl?: string }> | null | undefined,
  slug: string
): string {
  if (!Array.isArray(items)) return ''
  const target = `/stickers/${toStickersSubcategorySlug(slug)}`
  const row = items.find(
    (item) =>
      item &&
      (item.category || 'stickers') === 'stickers' &&
      getStickersSubcategoryHref({ title: item.title || '', linkUrl: item.linkUrl || '' }) === target
  )
  return String(row?.title || '').trim()
}
