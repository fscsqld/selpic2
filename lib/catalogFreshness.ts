const CATALOG_UPDATED_AT_KEY = 'selpic-catalog-updated-at'

export function parseCatalogTime(value?: string | null): number {
  if (!value) return 0
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : 0
}

export function maxProductUpdatedAt(
  products: Array<{ updatedAt?: string | null }> | null | undefined
): number {
  if (!Array.isArray(products) || products.length === 0) return 0
  return products.reduce((max, product) => Math.max(max, parseCatalogTime(product?.updatedAt)), 0)
}

export function readLocalCatalogUpdatedAt(): string {
  if (typeof window === 'undefined') return ''
  try {
    return localStorage.getItem(CATALOG_UPDATED_AT_KEY) || ''
  } catch {
    return ''
  }
}

export function writeLocalCatalogUpdatedAt(updatedAt?: string | null): void {
  if (typeof window === 'undefined') return
  const value = typeof updatedAt === 'string' ? updatedAt.trim() : ''
  if (!value) return
  try {
    localStorage.setItem(CATALOG_UPDATED_AT_KEY, value)
  } catch {
    /* ignore quota / private mode */
  }
}

/**
 * Public catalog CDN can lag behind a just-saved admin snapshot.
 * Never apply a remote catalog that is older than the local one.
 */
export function isRemoteCatalogOlderThanLocal(opts: {
  remoteUpdatedAt?: string | null
  localCatalogUpdatedAt?: string | null
  localProducts?: Array<{ updatedAt?: string | null }> | null
  remoteProducts?: Array<{ updatedAt?: string | null }> | null
}): boolean {
  const remoteTime =
    parseCatalogTime(opts.remoteUpdatedAt) || maxProductUpdatedAt(opts.remoteProducts)
  const localTime = Math.max(
    parseCatalogTime(opts.localCatalogUpdatedAt),
    maxProductUpdatedAt(opts.localProducts)
  )
  if (!remoteTime || !localTime) return false
  return remoteTime < localTime
}

export function isCatalogWriteStale(opts: {
  baseUpdatedAt?: string | null
  serverUpdatedAt?: string | null
}): boolean {
  const base = typeof opts.baseUpdatedAt === 'string' ? opts.baseUpdatedAt.trim() : ''
  const server = typeof opts.serverUpdatedAt === 'string' ? opts.serverUpdatedAt.trim() : ''
  if (!base || !server) return false
  return base !== server
}

/** Detects changes that matter when deciding whether to replace cached products. */
export function catalogProductsSignature(
  list: Array<{
    id: string
    updatedAt?: string
    price?: number
    inStock?: boolean
    stockQuantity?: number
    mixedLabelsSheetBundles?: unknown
    customizationMode?: string
    salesMode?: string
    preorderSoldCount?: number
  }>
): string {
  return list
    .map((p) => {
      // Orders bump preorderSoldCount without touching the row's updatedAt.
      const sold = typeof p.preorderSoldCount === 'number' && p.preorderSoldCount > 0 ? Math.floor(p.preorderSoldCount) : 0
      return `${p.id}|${p.updatedAt || ''}|${p.price}|${p.inStock ? 1 : 0}|${p.stockQuantity ?? ''}|${
        p.mixedLabelsSheetBundles ? 1 : 0
      }|${p.customizationMode || ''}|${p.salesMode || ''}|${sold}`
    })
    .sort()
    .join('||')
}
