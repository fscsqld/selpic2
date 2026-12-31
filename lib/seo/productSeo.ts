import { isMarketSCatalogProduct } from '@/lib/marketSSubcategory'

const MAX_DESCRIPTION = 160
/** Shorter copy is usually a spec line ("30×15mm | 24 Labels per Sheet") shared by many products. */
const MIN_STANDALONE_DESCRIPTION = 110

type ProductSeoInput = {
  id?: string
  name?: string
  description?: string
  detailDescription?: string
  category?: string
  subcategory?: string
  hasDetailPage?: boolean
  isHotGoods?: boolean
}

function clean(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    : ''
}

function sentence(value: string): string {
  const v = value.replace(/[\s,;:|–—-]+$/, '')
  if (!v) return ''
  return /[.!?…]["'”’)]?$/.test(v) ? v : `${v}.`
}

function truncate(value: string, max = MAX_DESCRIPTION): string {
  if (value.length <= max) return value
  const cut = value.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:|.–—-]+$/, '')}…`
}

/** First real sentences of the detail copy, skipping headings such as "Key Features". */
function detailBody(detail: unknown, short: string): string {
  if (typeof detail !== 'string') return ''
  const lines = detail
    .split(/\r?\n/)
    .map((line) => clean(line).replace(/^([-•*]|\d+[.)])\s*/, ''))
    .filter((line) => line && /[.!?]["'”’)]?(\s|$)/.test(line))
    .filter((line) => !short.toLowerCase().includes(line.replace(/^["“]|["”]$/g, '').toLowerCase()))
  return lines.join(' ')
}

/** Unique, readable meta description built only from the product's own copy. */
export function buildProductMetaDescription(product: ProductSeoInput): string {
  const name = clean(product.name)
  const short = clean(product.description)
  if (short.length >= MIN_STANDALONE_DESCRIPTION) return truncate(short)

  const parts: string[] = []
  if (name && !short.toLowerCase().includes(name.toLowerCase())) parts.push(sentence(name))
  if (short) parts.push(sentence(short))
  const lead = parts.join(' ')
  const body = detailBody(product.detailDescription, short)
  return truncate(clean(`${lead} ${body || 'Shop at Selpic with delivery across Australia.'}`))
}

export type ProductBrowseLink = { href: string; label: string }

/** Crawlable links from a product page back to its hub and to neighbouring products. */
export function buildProductBrowseLinks(
  product: ProductSeoInput | null | undefined,
  catalog: ProductSeoInput[]
): { hub: ProductBrowseLink | null; related: ProductBrowseLink[] } {
  if (!product) return { hub: null, related: [] }
  const marketS = isMarketSCatalogProduct(product)
  const hub = marketS
    ? { href: '/hot-goods', label: 'Market S' }
    : product.category === 'Stickers'
      ? { href: '/stickers', label: 'Stickers' }
      : null

  const siblings = catalog.filter(
    (p) =>
      p.id &&
      clean(p.name) &&
      p.hasDetailPage !== false &&
      p.category === product.category &&
      (marketS || p.subcategory === product.subcategory)
  )
  const index = siblings.findIndex((p) => p.id === product.id)
  const related: ProductBrowseLink[] = []
  // Walk forward from this product so every product receives inbound links.
  for (let step = 1; step <= siblings.length && related.length < 6; step++) {
    const next = siblings[(index + step + siblings.length) % siblings.length]
    if (next.id === product.id) continue
    related.push({ href: `/products/${encodeURIComponent(String(next.id))}`, label: clean(next.name) })
  }
  return { hub, related }
}
