import { getStorefrontAvailablePurchaseQty, isProductOutOfStock } from '../likedProductStock'
import { isMarketSComingSoonProduct, isMarketSPreorderProduct } from '../marketSPreorder'
import { isMarketSCatalogProduct } from '../marketSSubcategory'
import { isMixedLabelsProduct } from '../mixedLabelsProduct'
import {
  buildMixedLabelsBundleCustomizations,
  getMixedLabelsSheetBundles,
  isMixedLabelsCartCustomizations,
} from '../mixedLabelsPricing'
import { sanitizeCartLineCustomizations } from '../cartLinePriceRepair'
import {
  buildStickerSheetBundleCustomizations,
  defaultStickerPackBundle,
  findStickerSheetBundle,
  getStickerSheetBundles,
  isStickerPackCartCustomizations,
  productHasStickerPackOptions,
} from '../stickerSheetBundles'
import {
  chargedShippingContextForCart,
  computeChargedShippingPrice,
  type FreeShippingSettingsLike,
  type ShippingOptionForPricing,
} from './computeChargedShippingPrice'
import {
  cartPrefersTrackedLetterOverUntracked,
  cartQualifiesForFreeTrackedDefault,
  getCartShippingRequirement,
  mergeShippingOptionsForCart,
  preferredDefaultShippingOptionId,
} from './productShippingEligibility'

/** Show add-on SKUs only when the gap is this small or smaller. */
export const FREE_SHIPPING_NEAR_MAX_REMAINING_AUD = 25
/** Cap how many extra units a single suggestion may add. */
export const FREE_SHIPPING_MAX_ADD_QTY = 12
/** Reject SKUs that overshoot the gap by more than this amount. */
export const FREE_SHIPPING_MAX_OVERSHOOT_AUD = 12
export const FREE_SHIPPING_MAX_OFFERS = 3
/** When a Market S cart is this close or closer, recommend stickers instead of another mask SKU. */
export const FREE_SHIPPING_STICKER_GAP_AUD = 5
/** Sticker-only carts start showing Market S add-ons at this merchandise subtotal. */
export const FREE_SHIPPING_STICKER_CART_MARKET_S_MIN_SUBTOTAL_AUD = 50
/** Sticker-only carts recommend Market S SKUs at this unit price or higher. */
export const FREE_SHIPPING_STICKER_CART_MARKET_S_MIN_UNIT_AUD = 20

export type FreeShippingCatalogProduct = {
  id: string
  name: string
  price: number
  image?: string
  category?: string
  subcategory?: string
  isHotGoods?: boolean
  inStock?: boolean
  stockQuantity?: number
  shippingClass?: 'letter' | 'parcel'
  shippingWeightGrams?: number
  shippingThicknessMm?: number
  enableStickerPackOptions?: boolean
  stickerSheetBundles?: Array<{ id: string; sheets: number; price: number; label?: string }>
  mixedLabelsSheetBundles?: Array<{ id: string; sheets: number; price: number; label?: string }>
  customizationMode?: string
  customizationOptions?: unknown[]
  size?: string
  salesMode?: 'in_stock' | 'preorder' | 'coming_soon'
  preorderSupplierConfirmed?: boolean
  preorderShipsFrom?: string
  preorderClosesAt?: string
  preorderMaxQty?: number
  preorderSoldCount?: number
}

export type FreeShippingCartLine = {
  product: FreeShippingCatalogProduct
  quantity: number
  customizations?: Record<string, string>
}

export type FreeShippingGapState = {
  /** Progress / remaining copy should show. */
  showProgress: boolean
  /** Add-on SKUs should show. */
  showOffers: boolean
  threshold: number
  remaining: number
  progress: number
  merchandiseSubtotal: number
}

export type FreeShippingAddOnOffer = {
  product: FreeShippingCatalogProduct
  customizations: Record<string, string>
  quantityToAdd: number
  unitPrice: number
  addCost: number
  newSubtotal: number
  currentChargedShipping: number
  newChargedShipping: number
  currentTotal: number
  newTotal: number
  customerSaves: number
  overshoot: number
  inCart: boolean
}

function money(amount: number): number {
  return Number((Number(amount) || 0).toFixed(2))
}

/** Catalog / pack unit price without pulling `@/` storefront helpers into Vitest. */
function addOnUnitPrice(
  product: FreeShippingCatalogProduct,
  customizations?: Record<string, string>
): number {
  if (isMixedLabelsProduct(product) && isMixedLabelsCartCustomizations(customizations)) {
    const fromCart = Number(customizations?.mixedSheetBundlePrice)
    if (Number.isFinite(fromCart) && fromCart >= 0) return money(fromCart)
    const bundles = getMixedLabelsSheetBundles(product)
    const id = String(customizations?.mixedSheetBundleId || '').trim()
    const bundle = (id ? bundles.find((row) => row.id === id) : undefined) || bundles[0]
    if (bundle) return money(bundle.price)
  }
  if (isStickerPackCartCustomizations(customizations) || productHasStickerPackOptions(product)) {
    const fromCart = Number(customizations?.stickerSheetBundlePrice)
    if (Number.isFinite(fromCart) && fromCart >= 0) return money(fromCart)
    const bundles = getStickerSheetBundles(product)
    const bundle = findStickerSheetBundle(bundles, customizations?.stickerSheetBundleId)
    if (bundle) return money(bundle.price)
  }
  const price = Number(product.price)
  return Number.isFinite(price) && price > 0 ? money(price) : 0
}

function isStudioOnlyProduct(product: FreeShippingCatalogProduct): boolean {
  const id = String(product.id || '')
  if (id.startsWith('custom-')) return true
  return String(product.category || '').trim() === 'Custom Design'
}

export function defaultAddOnCustomizations(
  product: FreeShippingCatalogProduct
): Record<string, string> {
  if (productHasStickerPackOptions(product)) {
    const bundle = defaultStickerPackBundle(getStickerSheetBundles(product))
    if (bundle) return buildStickerSheetBundleCustomizations(bundle)
  }
  if (isMixedLabelsProduct(product)) {
    const bundles = getMixedLabelsSheetBundles(product)
    const cheapest = [...bundles].sort((a, b) => a.price - b.price || a.sheets - b.sheets)[0]
    if (cheapest) return buildMixedLabelsBundleCustomizations(cheapest)
  }
  return {}
}

export function getFreeShippingGapState(input: {
  merchandiseSubtotal: number
  freeShippingEnabled: boolean
  freeShippingThreshold: number
  vipFreeShipping?: boolean
  currentChargedShipping?: number
}): FreeShippingGapState {
  const merchandiseSubtotal = money(input.merchandiseSubtotal)
  const threshold = Number(input.freeShippingThreshold)
  const charged = money(input.currentChargedShipping ?? 0)
  const enabled = Boolean(input.freeShippingEnabled) && Number.isFinite(threshold) && threshold > 0
  const remaining = enabled ? money(Math.max(0, threshold - merchandiseSubtotal)) : 0
  const alreadyFree = charged <= 0
  const showProgress =
    enabled && !input.vipFreeShipping && remaining > 0 && !alreadyFree && merchandiseSubtotal > 0
  const closeEnough =
    remaining <= FREE_SHIPPING_NEAR_MAX_REMAINING_AUD || remaining <= charged
  return {
    showProgress,
    showOffers: showProgress && closeEnough,
    threshold: enabled ? money(threshold) : 0,
    remaining,
    progress: enabled && threshold > 0 ? Math.min(1, Math.max(0, merchandiseSubtotal / threshold)) : 0,
    merchandiseSubtotal,
  }
}

function catalogProduct(
  products: FreeShippingCatalogProduct[],
  fallback: FreeShippingCatalogProduct
): FreeShippingCatalogProduct | null {
  return products.find((row) => row.id === fallback.id) || null
}

function shippingLinesForCart(
  cart: FreeShippingCartLine[],
  products: FreeShippingCatalogProduct[]
) {
  return cart.map((item) => {
    const product = catalogProduct(products, item.product) || item.product
    return {
      product: {
        ...product,
        price: addOnUnitPrice(product, item.customizations),
      },
      quantity: item.quantity,
    }
  })
}

function cartQuantityForProduct(cart: FreeShippingCartLine[], productId: string): number {
  return cart.reduce((sum, item) => {
    if (String(item.product?.id || '') !== productId) return sum
    const qty = Number(item.quantity)
    return sum + (Number.isFinite(qty) && qty > 0 ? qty : 0)
  }, 0)
}

function withAddedUnits(
  cart: FreeShippingCartLine[],
  product: FreeShippingCatalogProduct,
  quantityToAdd: number,
  customizations: Record<string, string>
): FreeShippingCartLine[] {
  const next = cart.map((item) => ({
    ...item,
    customizations: { ...(item.customizations || {}) },
  }))
  const key = JSON.stringify(customizations || {})
  const existing = next.find(
    (item) =>
      item.product.id === product.id && JSON.stringify(item.customizations || {}) === key
  )
  if (existing) {
    existing.quantity += quantityToAdd
    existing.product = product
    return next
  }
  next.push({ product, quantity: quantityToAdd, customizations })
  return next
}

function estimateChargedShipping(input: {
  cart: FreeShippingCartLine[]
  products: FreeShippingCatalogProduct[]
  merchandiseSubtotal: number
  freeShipping: FreeShippingSettingsLike
  vipFreeShipping: boolean
  shippingOptions: ShippingOptionForPricing[]
  configuredDefaultId?: string | null
  keepSelectedOptionId?: string | null
}): number {
  const lines = shippingLinesForCart(input.cart, input.products)
  const requirement = getCartShippingRequirement(lines)
  const merged = mergeShippingOptionsForCart(input.shippingOptions, requirement, {
    marketSLetterFreeWhenThresholdMet: input.freeShipping.marketSUntrackedLetterFreeWhenThresholdMet,
  }) as ShippingOptionForPricing[]
  const preferTracked =
    requirement.allowUntrackedMaskLetter &&
    cartPrefersTrackedLetterOverUntracked(lines, input.merchandiseSubtotal)
  const freeTrackedDefault = cartQualifiesForFreeTrackedDefault({
    merchandiseSubtotal: input.merchandiseSubtotal,
    freeShippingEnabled: Boolean(input.freeShipping.enabled),
    freeShippingThreshold: Number(input.freeShipping.threshold),
    vipFreeShipping: input.vipFreeShipping,
  })
  const defaultId = preferredDefaultShippingOptionId({
    requirement,
    preferTrackedLetter: preferTracked,
    freeTrackedDefault,
    configuredDefaultId: input.configuredDefaultId,
    availableOptionIds: merged.map((option) => option.id),
  })
  const keptId = String(input.keepSelectedOptionId || '').trim()
  const kept = keptId ? merged.find((option) => String(option.id || '') === keptId) : undefined
  const option =
    kept ||
    merged.find((row) => String(row.id || '') === defaultId) ||
    merged[0]
  if (!option) return 0
  return computeChargedShippingPrice(
    option,
    input.merchandiseSubtotal,
    input.freeShipping,
    input.vipFreeShipping,
    chargedShippingContextForCart(requirement.requiresParcel, input.shippingOptions)
  )
}

function sellableRemainingQty(
  product: FreeShippingCatalogProduct,
  cart: FreeShippingCartLine[]
): number {
  if (isStudioOnlyProduct(product)) return 0
  const available = getStorefrontAvailablePurchaseQty(product)
  if (!Number.isFinite(available)) return FREE_SHIPPING_MAX_ADD_QTY
  const left = Math.max(0, Math.floor(available) - cartQuantityForProduct(cart, product.id))
  return left
}

function cartHasMarketS(cart: FreeShippingCartLine[]): boolean {
  return cart.some((line) => line?.product && isMarketSCatalogProduct(line.product))
}

function isStickerCatalogProduct(product: FreeShippingCatalogProduct): boolean {
  if (isMarketSCatalogProduct(product)) return false
  return String(product.category || '').trim().toLowerCase() === 'stickers'
}

function cartHasStickers(cart: FreeShippingCartLine[]): boolean {
  return cart.some((line) => line?.product && isStickerCatalogProduct(line.product))
}

/** Sticker shoppers already pick the labels they need; recommend Market S instead. */
function isStickerLedCart(cart: FreeShippingCartLine[]): boolean {
  return cartHasStickers(cart) && !cartHasMarketS(cart)
}

function collagenVariant(name?: string): string | null {
  const value = String(name || '').toLowerCase()
  if (value.includes('cica')) return 'cica'
  if (value.includes('vita')) return 'vita'
  if (value.includes('hyal')) return 'hyal'
  if (value.includes('real')) return 'real'
  return null
}

function isMarketSDuoPack(product: FreeShippingCatalogProduct): boolean {
  const name = String(product.name || '').toLowerCase()
  return name.includes('1+1') || name.includes('duo pack')
}

function cartCollagenVariants(cart: FreeShippingCartLine[]): Set<string> {
  const variants = new Set<string>()
  for (const line of cart) {
    const variant = collagenVariant(line?.product?.name)
    if (variant) variants.add(variant)
  }
  return variants
}

function compareFreeShippingOffers(
  a: FreeShippingAddOnOffer,
  b: FreeShippingAddOnOffer,
  input: { preferMarketS: boolean; preferStickers: boolean; cartVariants: Set<string> }
): number {
  const aMarketS = isMarketSCatalogProduct(a.product)
  const bMarketS = isMarketSCatalogProduct(b.product)
  if (input.preferStickers && aMarketS !== bMarketS) return aMarketS ? 1 : -1
  if (input.preferMarketS && aMarketS !== bMarketS) return aMarketS ? -1 : 1

  if (input.preferMarketS && aMarketS && bMarketS) {
    const aOne = a.quantityToAdd === 1
    const bOne = b.quantityToAdd === 1
    if (aOne !== bOne) return aOne ? -1 : 1
    const aDuo = isMarketSDuoPack(a.product)
    const bDuo = isMarketSDuoPack(b.product)
    if (aDuo !== bDuo) return aDuo ? -1 : 1
    const aOther = (() => {
      const variant = collagenVariant(a.product.name)
      return Boolean(variant && input.cartVariants.size > 0 && !input.cartVariants.has(variant))
    })()
    const bOther = (() => {
      const variant = collagenVariant(b.product.name)
      return Boolean(variant && input.cartVariants.size > 0 && !input.cartVariants.has(variant))
    })()
    if (aOther !== bOther) return aOther ? -1 : 1
  }

  if (a.addCost !== b.addCost) return a.addCost - b.addCost
  if (a.inCart !== b.inCart) return a.inCart ? -1 : 1
  if (a.overshoot !== b.overshoot) return a.overshoot - b.overshoot
  return a.product.name.localeCompare(b.product.name)
}

function isCandidateProduct(product: FreeShippingCatalogProduct): boolean {
  if (!product?.id || !product.name) return false
  if (isStudioOnlyProduct(product)) return false
  // Pre-order / coming-soon SKUs cannot ship with in-stock items in one parcel.
  if (isMarketSPreorderProduct(product) || isMarketSComingSoonProduct(product)) return false
  if (isProductOutOfStock(product)) return false
  const price = Number(product.price)
  return Number.isFinite(price) && price > 0
}

export function getFreeShippingAddOnOffers(input: {
  cart: FreeShippingCartLine[]
  catalog: FreeShippingCatalogProduct[]
  merchandiseSubtotal: number
  freeShipping: FreeShippingSettingsLike
  vipFreeShipping?: boolean
  shippingOptions: ShippingOptionForPricing[]
  configuredDefaultId?: string | null
  currentChargedShipping: number
  keepSelectedOptionId?: string | null
}): FreeShippingAddOnOffer[] {
  const vipFreeShipping = Boolean(input.vipFreeShipping)
  const gap = getFreeShippingGapState({
    merchandiseSubtotal: input.merchandiseSubtotal,
    freeShippingEnabled: Boolean(input.freeShipping.enabled),
    freeShippingThreshold: Number(input.freeShipping.threshold),
    vipFreeShipping,
    currentChargedShipping: input.currentChargedShipping,
  })
  if (!gap.showOffers) return []

  const stickerLed = isStickerLedCart(input.cart)
  if (stickerLed && gap.merchandiseSubtotal < FREE_SHIPPING_STICKER_CART_MARKET_S_MIN_SUBTOTAL_AUD) {
    return []
  }

  const currentTotal = money(gap.merchandiseSubtotal + money(input.currentChargedShipping))
  const seen = new Set<string>()
  const offers: FreeShippingAddOnOffer[] = []

  const consider = (
    product: FreeShippingCatalogProduct,
    customizations: Record<string, string>,
    inCart: boolean
  ) => {
    const live = catalogProduct(input.catalog, product)
    if (!live || !isCandidateProduct(live)) return
    if (stickerLed && !isMarketSCatalogProduct(live)) return
    const safeCustomizations = sanitizeCartLineCustomizations(live, customizations)
    const unitPrice = money(addOnUnitPrice(live, safeCustomizations))
    if (unitPrice <= 0) return
    if (stickerLed && unitPrice < FREE_SHIPPING_STICKER_CART_MARKET_S_MIN_UNIT_AUD) return
    const remainingQty = sellableRemainingQty(live, input.cart)
    if (remainingQty <= 0) return
    const needed = Math.ceil((gap.remaining - 0.0001) / unitPrice)
    if (!Number.isFinite(needed) || needed <= 0) return
    if (needed > remainingQty || needed > FREE_SHIPPING_MAX_ADD_QTY) return
    const addCost = money(unitPrice * needed)
    const overshoot = money(addCost - gap.remaining)
    if (overshoot > FREE_SHIPPING_MAX_OVERSHOOT_AUD) return
    const key = `${live.id}|${JSON.stringify(safeCustomizations)}|${needed}`
    if (seen.has(key)) return
    seen.add(key)

    const nextCart = withAddedUnits(input.cart, live, needed, safeCustomizations)
    const newSubtotal = money(gap.merchandiseSubtotal + addCost)
    if (newSubtotal < gap.threshold) return
    const newChargedShipping = money(
      estimateChargedShipping({
        cart: nextCart,
        products: input.catalog,
        merchandiseSubtotal: newSubtotal,
        freeShipping: input.freeShipping,
        vipFreeShipping,
        shippingOptions: input.shippingOptions,
        configuredDefaultId: input.configuredDefaultId,
        keepSelectedOptionId: input.keepSelectedOptionId,
      })
    )
    const newTotal = money(newSubtotal + newChargedShipping)
    offers.push({
      product: live,
      customizations: safeCustomizations,
      quantityToAdd: needed,
      unitPrice,
      addCost,
      newSubtotal,
      currentChargedShipping: money(input.currentChargedShipping),
      newChargedShipping,
      currentTotal,
      newTotal,
      customerSaves: money(Math.max(0, currentTotal - newTotal)),
      overshoot,
      inCart,
    })
  }

  for (const line of input.cart) {
    if (!line?.product?.id) continue
    const live = catalogProduct(input.catalog, line.product)
    if (!live) continue
    consider(live, sanitizeCartLineCustomizations(live, line.customizations), true)
  }

  for (const product of input.catalog) {
    consider(product, defaultAddOnCustomizations(product), cartQuantityForProduct(input.cart, product.id) > 0)
  }

  const preferMarketS =
    stickerLed || (cartHasMarketS(input.cart) && gap.remaining >= FREE_SHIPPING_STICKER_GAP_AUD)
  const preferStickers = cartHasMarketS(input.cart) && gap.remaining < FREE_SHIPPING_STICKER_GAP_AUD
  const cartVariants = cartCollagenVariants(input.cart)
  offers.sort((a, b) =>
    compareFreeShippingOffers(a, b, { preferMarketS, preferStickers, cartVariants })
  )

  const picked: FreeShippingAddOnOffer[] = []
  const usedProducts = new Set<string>()
  for (const offer of offers) {
    if (usedProducts.has(offer.product.id)) continue
    usedProducts.add(offer.product.id)
    picked.push(offer)
    if (picked.length >= FREE_SHIPPING_MAX_OFFERS) break
  }
  return picked
}
