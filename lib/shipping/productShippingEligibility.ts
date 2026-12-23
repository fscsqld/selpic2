import { isMarketSCatalogProduct } from '../marketSSubcategory'
import {
  MARKET_S_UNTRACKED_LETTER_OPTION_ID,
  resolveMarketSUntrackedLetterCheckoutOption,
  type MarketSLetterCmsFields,
  type MarketSUntrackedLetterCheckoutOption,
} from './marketSLetterOption'
import type { ShippingServiceType } from './shippingSnapshot'

export type ProductShippingClass = 'letter' | 'parcel'

export type ProductShippingLike = {
  category?: string
  subcategory?: string
  isHotGoods?: boolean
  shippingClass?: ProductShippingClass
  shippingWeightGrams?: number
  /** Packed thickness per sellable unit (mm). Defaults to 5 mm for Market S singles. */
  shippingThicknessMm?: number
  /** GST-inclusive unit price. High-value Single Item packs may use this for letter vs parcel. */
  price?: number
  /** Used to recognise 1+1 / 3-pack Single Item SKUs even when the sale price is under $20. */
  name?: string
}

export type ShippingOptionEligibilityLike = {
  id?: string
  name?: string
  type?: ShippingServiceType | string
}

export type ShippingCartLine = {
  product: ProductShippingLike
  quantity?: number
}

export type CartShippingRequirement = {
  requiresParcel: boolean
  allowUntrackedMaskLetter: boolean
  totalWeightGrams: number
  maskSingleQuantity: number
  /** 1+1 / 3-pack Single Item SKUs, or any Single Item with unit price ≥ $20. Qty 2+ requires a parcel. */
  highValueMaskSingleQuantity: number
  /** Sticker sheet count (Stickers category qty) — mixed letter cap. */
  stickerSheetQuantity: number
  packedThicknessMm: number
}

const LETTER_MAX_GRAMS = 500
const MASK_LETTER_MAX_QTY = 3
const MASK_LETTER_MAX_PACK_MM = 20
const DEFAULT_MASK_THICKNESS_MM = 5
/**
 * Legacy mixed-letter sticker cap. Mixed carts now follow the Market S letter/parcel
 * rule; stickers add weight and thickness only. Kept for older imports/tests.
 */
export const MIXED_LETTER_MAX_STICKER_SHEETS = 3
/** Conservative pack height per name-label cart unit when mixed with masks. */
const DEFAULT_STICKER_SHEET_THICKNESS_MM = 1

/**
 * Backward-compatible defaults for products created before shipping fields existed.
 * Stickers are treated as letters; physical merchandise is treated as parcels.
 */
export function resolveProductShippingClass(product: ProductShippingLike): ProductShippingClass {
  if (product.shippingClass === 'letter' || product.shippingClass === 'parcel') {
    return product.shippingClass
  }
  return String(product.category || '').trim().toLowerCase() === 'stickers' ? 'letter' : 'parcel'
}

export function resolveProductShippingWeightGrams(product: ProductShippingLike): number {
  const configured = Number(product.shippingWeightGrams)
  if (Number.isFinite(configured) && configured > 0) return Math.round(configured)
  // Market S Single Item sheet packs are typically under ~30 g; 1+1 / 8-packs
  // should be Family Bundle with an explicit shippingWeightGrams (≈60 / ≈280–450).
  if (isMarketSMaskSingle(product)) return 30
  return resolveProductShippingClass(product) === 'letter' ? 20 : 250
}

function subcategoryOf(product: ProductShippingLike): string {
  return String(product.subcategory || '').trim()
}

export function isMarketSMaskSingle(product: ProductShippingLike): boolean {
  return isMarketSCatalogProduct(product) && subcategoryOf(product) === 'Single Item'
}

export function isMarketSFamilyBundle(product: ProductShippingLike): boolean {
  return isMarketSCatalogProduct(product) && subcategoryOf(product) === 'Family Bundle'
}

export function isStickersShippingProduct(product: ProductShippingLike): boolean {
  return String(product.category || '').trim().toLowerCase() === 'stickers'
}

export function resolveMaskPackThicknessMm(product: ProductShippingLike): number {
  const configured = Number(product.shippingThicknessMm)
  if (Number.isFinite(configured) && configured > 0) return configured
  return DEFAULT_MASK_THICKNESS_MM
}

export const TRACKED_LETTER_OPTION_ID = 'tracked-letter'

/**
 * When a Market S letter-eligible Single Item unit price reaches this, checkout prefers
 * Tracked Letter (~$8.10) over untracked. 1+1 / 3-pack names also prefer tracked even
 * if a sale price sits under this amount. Cheap singles stay on untracked letter even
 * if qty 3 pushes the cart total over $20.
 */
export const MARKET_S_PREFERRED_TRACKED_LETTER_MIN_AUD = 20
/** One high-value Single Item pack may ship as a letter; 2+ of those packs require a parcel. */
export const HIGH_VALUE_MASK_LETTER_MAX_QTY = 1

/**
 * 1+1 Duo / 3-pack names stay tracked-letter packs after a price drop below $20.
 * Do not match ordinary single-sheet names.
 */
export function isMarketSTrackedLetterPackName(name?: string): boolean {
  const value = String(name || '').toLowerCase()
  if (!value) return false
  if (
    value.includes('1+1') ||
    value.includes('1 + 1') ||
    value.includes('duo pack') ||
    /\bbogo\b/.test(value) ||
    /buy\s*1\s*get\s*1/.test(value)
  ) {
    return true
  }
  return /\b3[\s-]*pack\b/.test(value)
}

export function isHighValueMarketSMaskSingle(product: ProductShippingLike): boolean {
  if (!isMarketSMaskSingle(product)) return false
  if (isMarketSTrackedLetterPackName(product.name)) return true
  const unit = Number(product.price)
  return Number.isFinite(unit) && unit >= MARKET_S_PREFERRED_TRACKED_LETTER_MIN_AUD
}

function isCmsLetterOption(option: ShippingOptionEligibilityLike): boolean {
  if (option.id === MARKET_S_UNTRACKED_LETTER_OPTION_ID) return true
  const key = `${option.id || ''} ${option.name || ''}`.toLowerCase()
  return /standard[\s-]*letter|tracked[\s-]*letter/.test(key)
}

export function isTrackedLetterShippingOption(option: ShippingOptionEligibilityLike): boolean {
  const id = String(option.id || '').trim()
  if (id === TRACKED_LETTER_OPTION_ID) return true
  return /tracked[\s-]*letter/i.test(`${id} ${option.name || ''}`)
}

/**
 * True when a letter-eligible Market S line is a higher-value Single Item
 * (1+1 / 3-pack name, or unit ≥ $20).
 * Sticker unit prices are ignored so a cheap mask plus a high-price sticker pack stays untracked.
 * Cart merchandise total is ignored so 3 × $7.50 singles stay on untracked letter.
 */
export function cartPrefersTrackedLetterOverUntracked(
  lines: Array<{
    product?: ProductShippingLike & { price?: number }
    quantity?: number
  }>,
  _itemsSubtotal?: number
): boolean {
  return (lines || []).some((line) => isHighValueMarketSMaskSingle(line?.product || {}))
}

/**
 * Dual-rate for Market S mask singles. Mixed sticker add-ons keep the same Market S
 * letter/parcel class; stickers only add packed weight and thickness.
 * 1–3 Single Item units, packed ≤20 mm / ≤500 g → untracked letter.
 * One high-value Single Item pack (1+1 / 3-pack, or unit ≥ $20) may stay on letter.
 * Qty 2+ of those high-value packs, qty 4+ singles, Family Bundle, other parcel SKUs,
 * stamps/non-sticker letter, or over caps → parcel.
 */
export function getCartShippingRequirement(lines: ShippingCartLine[]): CartShippingRequirement {
  let totalWeightGrams = 0
  let maskSingleQuantity = 0
  let highValueMaskSingleQuantity = 0
  let stickerSheetQuantity = 0
  let packedThicknessMm = 0
  let hasFamilyBundle = false
  let hasOtherParcel = false
  let hasNonStickerLetterProduct = false
  let hasMaskSingle = false

  for (const line of lines) {
    const quantity = Math.max(1, Math.floor(Number(line.quantity) || 1))
    const product = line.product || {}
    totalWeightGrams += resolveProductShippingWeightGrams(product) * quantity

    if (isMarketSFamilyBundle(product)) {
      hasFamilyBundle = true
      continue
    }
    if (isMarketSMaskSingle(product)) {
      hasMaskSingle = true
      maskSingleQuantity += quantity
      packedThicknessMm += resolveMaskPackThicknessMm(product) * quantity
      if (isHighValueMarketSMaskSingle(product)) {
        highValueMaskSingleQuantity += quantity
      }
      continue
    }
    if (isStickersShippingProduct(product)) {
      stickerSheetQuantity += quantity
      packedThicknessMm += DEFAULT_STICKER_SHEET_THICKNESS_MM * quantity
      continue
    }
    if (resolveProductShippingClass(product) === 'parcel') {
      hasOtherParcel = true
    } else {
      hasNonStickerLetterProduct = true
    }
  }

  const allowUntrackedMaskLetter =
    hasMaskSingle &&
    !hasFamilyBundle &&
    !hasOtherParcel &&
    !hasNonStickerLetterProduct &&
    maskSingleQuantity >= 1 &&
    maskSingleQuantity <= MASK_LETTER_MAX_QTY &&
    highValueMaskSingleQuantity <= HIGH_VALUE_MASK_LETTER_MAX_QTY &&
    packedThicknessMm <= MASK_LETTER_MAX_PACK_MM &&
    totalWeightGrams <= LETTER_MAX_GRAMS

  const requiresParcel =
    !allowUntrackedMaskLetter &&
    (hasFamilyBundle ||
      hasOtherParcel ||
      hasMaskSingle ||
      hasNonStickerLetterProduct ||
      totalWeightGrams > LETTER_MAX_GRAMS)

  return {
    requiresParcel,
    allowUntrackedMaskLetter,
    totalWeightGrams,
    maskSingleQuantity,
    highValueMaskSingleQuantity,
    stickerSheetQuantity,
    packedThicknessMm,
  }
}

export function isShippingOptionCompatible(
  option: ShippingOptionEligibilityLike,
  requirement: CartShippingRequirement | boolean
): boolean {
  const requiresParcel =
    typeof requirement === 'boolean' ? requirement : requirement.requiresParcel
  const allowUntrackedMaskLetter =
    typeof requirement === 'boolean' ? false : requirement.allowUntrackedMaskLetter

  if (option.type === 'pickup') return true

  if (allowUntrackedMaskLetter) {
    // Market S letter cart: untracked Market S letter + Tracked Letter ($8.10).
    // Hide Standard Letter (sticker duplicate). Keep parcel / express / pickup.
    if (option.id === MARKET_S_UNTRACKED_LETTER_OPTION_ID) return true
    if (isTrackedLetterShippingOption(option)) return true
    if (isCmsLetterOption(option)) return false
    return true
  }

  if (requiresParcel) {
    // Family Bundle / parcel SKUs: no letter rates (including Tracked Letter).
    return !isCmsLetterOption(option)
  }

  return option.id !== MARKET_S_UNTRACKED_LETTER_OPTION_ID
}

/** Preferred option id for Market S letter-eligible carts (default on cart/checkout). */
export function preferredMarketSLetterOptionId(preferTracked: boolean): string {
  return preferTracked ? TRACKED_LETTER_OPTION_ID : MARKET_S_UNTRACKED_LETTER_OPTION_ID
}

export const PARCEL_POST_OPTION_ID = 'parcel-post'
export const STANDARD_LETTER_OPTION_ID = 'standard-letter'

export function cartQualifiesForFreeTrackedDefault(input: {
  merchandiseSubtotal: number
  freeShippingEnabled: boolean
  freeShippingThreshold: number
  vipFreeShipping?: boolean
}): boolean {
  if (input.vipFreeShipping) return true
  const threshold = Number(input.freeShippingThreshold)
  const subtotal = Number(input.merchandiseSubtotal) || 0
  return (
    Boolean(input.freeShippingEnabled) &&
    Number.isFinite(threshold) &&
    subtotal >= threshold
  )
}

/**
 * Default cart/checkout shipping option.
 * Paid carts keep the CMS cheapest compatible default.
 * Free-shipping / VIP free-shipping carts default to the included tracked service
 * (Tracked Letter, or Parcel Post when the cart requires a parcel).
 */
export function preferredDefaultShippingOptionId(input: {
  requirement: CartShippingRequirement
  preferTrackedLetter: boolean
  freeTrackedDefault: boolean
  configuredDefaultId?: string | null
  availableOptionIds: Array<string | undefined | null>
}): string {
  const available = input.availableOptionIds
    .map((id) => String(id || '').trim())
    .filter(Boolean)
  const has = (id: string) => available.includes(id)
  const firstAvailable = (...ids: string[]) => ids.find((id) => has(id)) || available[0] || ''

  if (input.requirement.requiresParcel && !input.requirement.allowUntrackedMaskLetter) {
    return firstAvailable(PARCEL_POST_OPTION_ID, TRACKED_LETTER_OPTION_ID)
  }

  if (input.freeTrackedDefault) {
    return firstAvailable(TRACKED_LETTER_OPTION_ID, PARCEL_POST_OPTION_ID)
  }

  if (input.requirement.allowUntrackedMaskLetter) {
    return firstAvailable(
      preferredMarketSLetterOptionId(input.preferTrackedLetter),
      MARKET_S_UNTRACKED_LETTER_OPTION_ID,
      TRACKED_LETTER_OPTION_ID
    )
  }

  const configured = String(input.configuredDefaultId || '').trim()
  if (configured && has(configured)) return configured
  return firstAvailable(STANDARD_LETTER_OPTION_ID, PARCEL_POST_OPTION_ID)
}

export type MergeShippingOptionsParams = {
  /** From Admin Free Shipping Settings; default true when omitted. */
  marketSLetterFreeWhenThresholdMet?: boolean | null
}

export function mergeShippingOptionsForCart<T extends ShippingOptionEligibilityLike>(
  cmsOptions: T[],
  requirement: CartShippingRequirement,
  params?: MergeShippingOptionsParams
): Array<T | MarketSUntrackedLetterCheckoutOption> {
  const cmsMarketS = cmsOptions.find(
    (option) => String(option.id || '').trim() === MARKET_S_UNTRACKED_LETTER_OPTION_ID
  ) as (T & MarketSLetterCmsFields) | undefined
  const withoutMarketS = cmsOptions.filter(
    (option) => String(option.id || '').trim() !== MARKET_S_UNTRACKED_LETTER_OPTION_ID
  )
  const marketSRow = resolveMarketSUntrackedLetterCheckoutOption(
    cmsMarketS,
    params?.marketSLetterFreeWhenThresholdMet
  )
  const merged = requirement.allowUntrackedMaskLetter
    ? ([marketSRow, ...withoutMarketS] as Array<T | MarketSUntrackedLetterCheckoutOption>)
    : withoutMarketS
  return merged.filter((option) => isShippingOptionCompatible(option, requirement))
}
