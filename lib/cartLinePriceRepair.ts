import { isMixedLabelsProduct, stripLeakedMixedLabelsCatalogFields } from './mixedLabelsProduct'
import { mixedLabelsBundleCustomizationKeys } from './mixedLabelsPricing'
import { productHasStickerPackOptions, stickerPackCartKeys } from './stickerSheetBundles'

type RepairProduct = {
  id?: string
  category?: string
  subcategory?: string
  customizationMode?: string
  isHotGoods?: boolean
  enableStickerPackOptions?: boolean
  stickerSheetBundles?: Array<{ id: string; sheets: number; price: number; label?: string }>
}

type RepairCartLine<TProduct extends RepairProduct> = {
  product: TProduct
  quantity: number
  customizations?: Record<string, string>
}

const MIXED_KEYS = mixedLabelsBundleCustomizationKeys()
const PACK_KEYS = stickerPackCartKeys()

/** Drop Mixed Labels / pack keys that do not belong on this SKU. */
export function sanitizeCartLineCustomizations(
  product: RepairProduct | null | undefined,
  customizations?: Record<string, string> | null
): Record<string, string> {
  const next = { ...(customizations || {}) }
  if (!product) return next

  if (!isMixedLabelsProduct(product)) {
    delete next[MIXED_KEYS.bundleId]
    delete next[MIXED_KEYS.bundleSheets]
    delete next[MIXED_KEYS.bundlePrice]
    delete next[MIXED_KEYS.bundleLabel]
    if (next.productType === 'mixed-labels') delete next.productType
    if (next.customizationMode === 'fixed-mixed-sheet') delete next.customizationMode
  }

  if (!productHasStickerPackOptions(product)) {
    delete next[PACK_KEYS.bundleId]
    delete next[PACK_KEYS.bundleSheets]
    delete next[PACK_KEYS.bundlePrice]
    delete next[PACK_KEYS.bundleLabel]
  }

  return next
}

function customizationKey(customizations: Record<string, string>): string {
  return JSON.stringify(customizations || {})
}

/**
 * Repair cart lines after leaked Mixed Labels add-on options.
 * Same SKU + same remaining customizations merge into one quantity.
 */
export function repairCartLines<TProduct extends RepairProduct, TLine extends RepairCartLine<TProduct>>(
  cart: TLine[]
): TLine[] {
  if (!Array.isArray(cart) || cart.length === 0) return Array.isArray(cart) ? cart : []
  const merged: TLine[] = []
  for (const item of cart) {
    if (!item?.product) continue
    const product = stripLeakedMixedLabelsCatalogFields(item.product)
    const customizations = sanitizeCartLineCustomizations(product, item.customizations)
    const quantity =
      typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
        ? item.quantity
        : 0
    if (quantity <= 0) continue
    const existing = merged.find(
      (row) =>
        String(row.product?.id || '') === String(item.product.id || '') &&
        customizationKey(row.customizations || {}) === customizationKey(customizations)
    )
    if (existing) {
      existing.quantity += quantity
      existing.product = product
      existing.customizations = customizations
      continue
    }
    merged.push({
      ...item,
      product,
      quantity,
      customizations,
    })
  }
  return merged
}

/** Prefer live catalog identity/price fields so leaked cart snapshots cannot keep Mixed Labels pricing. */
export function repairCartLinesAgainstCatalog<
  TProduct extends RepairProduct,
  TLine extends RepairCartLine<TProduct>,
>(cart: TLine[], catalog: TProduct[]): TLine[] {
  if (!Array.isArray(cart) || cart.length === 0) return Array.isArray(cart) ? cart : []
  const byId = new Map<string, TProduct>()
  for (const product of catalog || []) {
    if (product?.id) byId.set(String(product.id), product)
  }
  const withLive = cart.map((item) => {
    if (!item?.product?.id) return item
    const live = byId.get(String(item.product.id))
    if (!live) return item
    return {
      ...item,
      product: stripLeakedMixedLabelsCatalogFields({ ...item.product, ...live }),
    }
  })
  return repairCartLines(withLive)
}
