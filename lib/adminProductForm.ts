/** Shared admin-form rules so saved product fields match what the storefront uses. */

import { isMarketSCatalogProduct, normalizeMarketSSalesMode } from './marketSPreorder'
import {
  gridForLabelDimensions,
  stickerPresetForAdminForm,
  type StickerLayoutProductInput,
} from './stickerSheetLayout'

type StockLike = {
  inStock?: boolean
  stockQuantity?: number | null
  salesMode?: unknown
  category?: string
  isHotGoods?: boolean
}

export function hasNumericStockQuantity(p: StockLike | null | undefined): boolean {
  return typeof p?.stockQuantity === 'number' && Number.isFinite(p.stockQuantity)
}

/** Same rule catalog sync applies: quantity decides whenever it is numeric. */
export function adminEffectiveInStock(p: StockLike | null | undefined): boolean {
  if (!p) return false
  if (hasNumericStockQuantity(p)) return (p.stockQuantity as number) > 0
  return !!p.inStock
}

/** Market S pre-order / coming soon availability does not follow stock quantity. */
export function stockFollowsSalesMode(p: StockLike | null | undefined): boolean {
  return !!p && isMarketSCatalogProduct(p) && normalizeMarketSSalesMode(p.salesMode) !== 'in_stock'
}

export const ZERO_STOCK_NEW_PRODUCT_WARNING =
  'Stock quantity is 0, so customers will see this product as out of stock. Save anyway?'

export function needsZeroStockWarning(p: StockLike, isNewProduct: boolean): boolean {
  return isNewProduct && hasNumericStockQuantity(p) && (p.stockQuantity as number) <= 0 && !stockFollowsSalesMode(p)
}

/** Returns false when the admin cancels after the zero-stock warning. */
export function confirmZeroStockForNewProduct(p: StockLike, isNewProduct: boolean): boolean {
  if (!needsZeroStockWarning(p, isNewProduct)) return true
  return typeof window === 'undefined' || window.confirm(ZERO_STOCK_NEW_PRODUCT_WARNING)
}

export function bundleStockError(stockQuantity: unknown): string | null {
  const n = Number(stockQuantity)
  if (Number.isFinite(n) && n >= 1) return null
  return 'Stock quantity must be at least 1. Customers cannot buy a bundle with 0 stock.'
}

export function catalogSyncNotice(
  result: { ok: boolean; status?: number },
  successMessage: string
): { type: 'success' | 'error'; message: string } {
  if (result.ok) return { type: 'success', message: successMessage }
  if (result.status === 409) {
    return {
      type: 'error',
      message: 'Not saved to the store: the catalog was updated elsewhere. Reload this page and try again.',
    }
  }
  return {
    type: 'error',
    message: 'Saved on this device only. Server sync failed, so customers do not see this change. Reload and try again.',
  }
}

/** Await catalog sync and map the outcome to an admin notification. */
export async function syncCatalogWithNotice(
  successMessage: string
): Promise<{ type: 'success' | 'error'; message: string }> {
  try {
    const { syncCatalogToServerNow } = await import('@/lib/catalogSyncScheduler')
    return catalogSyncNotice(await syncCatalogToServerNow(3), successMessage)
  } catch {
    return catalogSyncNotice({ ok: false }, successMessage)
  }
}

export const STATIONERY_ESSENTIALS_ADMIN_HINT =
  'Stationery Essentials selected: name-sticker sheet quantity is hidden. Customers add these products straight to the cart; customization and file uploads are not available.'

export function customizationOptionsAdminNote(category?: string): string {
  const base = 'These options, prices and uploads are not shown to customers.'
  if (category === 'Stickers') {
    return `${base} Having at least one option only makes this product selectable as a design inside Set products and preferred for Custom Design orders.`
  }
  return `${base} Having at least one option replaces Add to Cart with a Customize button for this product.`
}

type StickerDims = Pick<
  StickerLayoutProductInput,
  'stickerWidthMm' | 'stickerHeightMm' | 'stickerCols' | 'stickerRows'
>

/** Columns and rows the storefront will use for explicit dimensions. */
export function derivedStickerGrid(
  p: StickerLayoutProductInput
): { stickerCols: number; stickerRows: number } | null {
  const w = Number(p.stickerWidthMm)
  const h = Number(p.stickerHeightMm)
  if (!(w > 0) || !(h > 0)) return null
  const { cols, rows } = gridForLabelDimensions(w, h, p.subcategory)
  return { stickerCols: cols, stickerRows: rows }
}

/**
 * When Size changes on a form without dimension inputs, stale explicit dimensions
 * would override the new size. Replace them with the preset for the new size.
 */
export function stickerDimsForSizeChange(
  p: StickerLayoutProductInput,
  nextSize: string
): Partial<StickerDims> {
  if (p.stickerWidthMm == null && p.stickerHeightMm == null) return {}
  if ((p.size || '') === nextSize) return {}
  if (!nextSize.trim()) {
    return { stickerWidthMm: undefined, stickerHeightMm: undefined, stickerCols: undefined, stickerRows: undefined }
  }
  const { stickerWidthMm, stickerHeightMm, stickerCols, stickerRows } = stickerPresetForAdminForm(
    nextSize,
    p.subcategory || ''
  )
  return { stickerWidthMm, stickerHeightMm, stickerCols, stickerRows }
}
