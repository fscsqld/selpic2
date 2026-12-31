import {
  getStickersSubcategoryHref,
  productMatchesStickersSubcategorySlug,
  safeDecodeSlug,
  toStickersSubcategorySlug,
} from './stickersSubcategoryHref'

export type StickersCollectionCmsRow = {
  category?: string
  title?: string
  description?: string
  emoji?: string
  linkUrl?: string
  pageTitle?: string
  pageSubtitle?: string
  isActive?: boolean
}

export type CategoryHubCmsRow = {
  title?: string
  linkUrl?: string
  isActive?: boolean
}

export type ResolvedStickersCollection = {
  slug: string
  title: string
  pageTitle: string
  pageSubtitle: string
  description: string
  emoji: string
  isActive: boolean
  found: boolean
}

const FALLBACK_COLLECTIONS: Record<
  string,
  { title: string; pageTitle: string; pageSubtitle: string; isActive: boolean }
> = {
  basic: {
    title: 'Basic',
    pageTitle: 'Basic Stickers',
    pageSubtitle: 'High quality basic stickers. Made with premium materials for long-lasting use.',
    isActive: true,
  },
  premium: {
    title: 'Premium',
    pageTitle: 'Premium Stickers',
    pageSubtitle: 'Special designs with premium quality materials and unique patterns.',
    isActive: true,
  },
  custom: {
    title: 'Bespoke Labels',
    pageTitle: 'Bespoke Labels',
    pageSubtitle: 'The Ultimate Tailor-Made Sticker Experience.',
    isActive: true,
  },
  stationery: {
    title: 'Stationery Essentials',
    pageTitle: 'Stationery Essentials',
    pageSubtitle: 'Cute and durable holders that keep personalised labels protected.',
    isActive: true,
  },
  'mixed-labels': {
    title: 'Mixed Labels',
    pageTitle: 'Mixed Labels',
    pageSubtitle: 'Limited Edition Mixed labels',
    isActive: true,
  },
  kids: {
    title: 'Kids',
    pageTitle: 'Kids Stickers',
    pageSubtitle: 'Fun and colorful stickers designed especially for children.',
    isActive: false,
  },
  office: {
    title: 'Office',
    pageTitle: 'Office Stickers',
    pageSubtitle: 'Professional stickers perfect for office use and business environments.',
    isActive: false,
  },
  set: {
    title: 'Set',
    pageTitle: 'Set Stickers',
    pageSubtitle:
      'Sticker sets with various sizes and designs. Order multiple items at once to receive discount benefits.',
    isActive: false,
  },
}

function titleFromSlug(slug: string): string {
  const s = safeDecodeSlug(slug || '')
    .trim()
    .replace(/[-_]+/g, ' ')
  if (!s) return 'Sticker Collection'
  return s.replace(/\b\w/g, (c) => c.toUpperCase())
}

function isActiveFlag(value: unknown): boolean {
  return value === true
}

export function normalizeStickersCollectionSlug(slug: string): string {
  const raw = toStickersSubcategorySlug(slug)
  if (raw === 'stationery-essentials') return 'stationery'
  if (raw === 'mixed') return 'mixed-labels'
  return raw
}

export function findStickersCollectionCmsRow(
  slug: string,
  items: StickersCollectionCmsRow[] | null | undefined
): StickersCollectionCmsRow | undefined {
  const requested = normalizeStickersCollectionSlug(slug)
  if (!requested || !Array.isArray(items)) return undefined
  return items.find((item) => {
    if ((item.category || 'stickers') !== 'stickers') return false
    const href = getStickersSubcategoryHref({
      title: String(item.title || ''),
      linkUrl: String(item.linkUrl || ''),
    })
    const hrefSlug = normalizeStickersCollectionSlug(href.split('/').filter(Boolean).pop() || '')
    const titleSlug = normalizeStickersCollectionSlug(String(item.title || ''))
    return hrefSlug === requested || titleSlug === requested
  })
}

export function resolveStickersCollection(
  slug: string,
  items: StickersCollectionCmsRow[] | null | undefined
): ResolvedStickersCollection {
  const normalized = normalizeStickersCollectionSlug(slug)
  const fallback = Object.prototype.hasOwnProperty.call(FALLBACK_COLLECTIONS, normalized)
    ? FALLBACK_COLLECTIONS[normalized]
    : undefined
  const row = findStickersCollectionCmsRow(normalized, items)
  const cmsAvailable = Array.isArray(items) && items.length > 0
  const title =
    String(row?.title || '').trim() || fallback?.title || titleFromSlug(normalized)
  const pageTitle =
    String(row?.pageTitle || '').trim() ||
    fallback?.pageTitle ||
    `${title} Stickers`
  const description = String(row?.description || '').trim() || fallback?.pageSubtitle || ''
  const pageSubtitle =
    String(row?.pageSubtitle || '').trim() || fallback?.pageSubtitle || description
  const emoji = String(row?.emoji || '').trim()
  const isActive = cmsAvailable
    ? Boolean(row) && isActiveFlag(row?.isActive)
    : Boolean(fallback?.isActive)

  return {
    slug: normalized,
    title,
    pageTitle,
    pageSubtitle,
    description,
    emoji,
    isActive,
    found: Boolean(row) || Boolean(fallback),
  }
}

const LABEL_WORDS = /sticker|label/i
/** buildPublicMetadata appends " | Selpic"; search results cut titles near 60 characters. */
const MAX_DOCUMENT_TITLE = 55

function titleWords(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2)
    .map((w) => w.replace(/s$/, ''))
}

/**
 * Search title only; the on-page heading keeps the CMS page title.
 * A slogan such as "Carry Your Name with Joy!" gets the collection name in front.
 */
export function stickersCollectionDocumentTitle(collection: ResolvedStickersCollection): string {
  const pageTitle = (collection.pageTitle || '').trim()
  const name = (collection.title || '').trim()
  if (!pageTitle || !name) return pageTitle || name || 'Stickers'
  if (LABEL_WORDS.test(pageTitle)) return pageTitle
  const words = new Set(titleWords(pageTitle))
  if (pageTitle.toLowerCase().includes(name.toLowerCase())) return pageTitle
  if (titleWords(name).some((w) => words.has(w))) return pageTitle
  const combined = `${name} – ${pageTitle}`
  return combined.length <= MAX_DOCUMENT_TITLE ? combined : name
}

function collectionShopPhrase(collection: ResolvedStickersCollection): string {
  if (collection.slug === 'stationery') return `${collection.title} for personalised labels`
  if (LABEL_WORDS.test(collection.title)) return collection.title
  return `${collection.title} stickers and labels`
}

export function stickersCollectionMetaDescription(collection: ResolvedStickersCollection): string {
  const phrase = collectionShopPhrase(collection)
  if (collection.pageSubtitle) {
    const subtitle = collection.pageSubtitle.trim()
    const lead = /[.!?…]["'”’)]?$/.test(subtitle) ? subtitle : `${subtitle.replace(/[\s,;:–—-]+$/, '')}.`
    return `${lead} Shop ${phrase} at Selpic across Australia.`
  }
  return `Shop ${phrase} at Selpic with quality print and personalization options across Australia.`
}

/** Keep inactive collections reachable, but tell crawlers not to index empty hubs. */
export function shouldNoindexStickersCollection(
  slug: string,
  items: StickersCollectionCmsRow[] | null | undefined
): boolean {
  return !resolveStickersCollection(slug, items).isActive
}

/** True only when live CMS and catalog both loaded and neither knows this slug. */
export function isUnknownStickersCollection(
  slug: string,
  items: StickersCollectionCmsRow[] | null | undefined,
  products: Array<{ category?: string; subcategory?: string }> | null | undefined
): boolean {
  if (!Array.isArray(items) || items.length === 0) return false
  if (!Array.isArray(products) || products.length === 0) return false
  if (resolveStickersCollection(slug, items).found) return false
  return !products.some(
    (p) => p.category === 'Stickers' && productMatchesStickersSubcategorySlug(p.subcategory, slug)
  )
}

export function shouldNoindexCategoryHub(
  path: '/stamp' | '/phone-cases',
  items: CategoryHubCmsRow[] | null | undefined
): boolean {
  const rows = Array.isArray(items) ? items : []
  if (rows.length === 0) return true
  const match = rows.find((item) => {
    const href = String(item.linkUrl || '').trim()
    const normalized = href.startsWith('/') ? href.replace(/\/+$/, '') : `/${href.replace(/\/+$/, '')}`
    return normalized === path
  })
  return !match || !isActiveFlag(match.isActive)
}

export function productBelongsToStickersCollection(
  productSubcategory: string | undefined,
  slug: string,
  items?: StickersCollectionCmsRow[] | null
): boolean {
  const row = findStickersCollectionCmsRow(slug, items)
  return productMatchesStickersSubcategorySlug(productSubcategory, slug, row?.title)
}
