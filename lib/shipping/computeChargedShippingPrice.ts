import type { ShippingOptionLike, ShippingServiceType } from '@/lib/shipping/shippingSnapshot'

export type FreeShippingSettingsLike = {
  enabled: boolean
  threshold: number
  /** Default true when omitted — Market S letter free at threshold. */
  marketSUntrackedLetterFreeWhenThresholdMet?: boolean
}

export type ShippingOptionForPricing = ShippingOptionLike & {
  alwaysFree?: boolean
  freeShippingWhenThresholdMet?: boolean
  discountWhenThresholdMet?: number
  isActive?: boolean
  type?: ShippingServiceType
}

export const EXPRESS_POST_OPTION_ID = 'express-post'
export const PARCEL_POST_OPTION_ID = 'parcel-post'
const TRACKED_LETTER_OPTION_ID = 'tracked-letter'
const LEGACY_EXPRESS_POST_OPTION_ID = 'auspost-express'

export type ChargedShippingPricingContext = {
  /**
   * CMS list price of the regular tracked option this cart would receive for free
   * when the Admin threshold is met (Tracked Letter or Parcel Post).
   */
  expressSurchargeBaselinePrice?: number
}

export type ExpressSurchargeBaselineOption = {
  id?: string
  name?: string
  price?: number
  isActive?: boolean
  type?: string
}

function money(amount: number): number {
  return Number((Number(amount) || 0).toFixed(2))
}

export function isExpressPostShippingOption(
  option: Pick<ShippingOptionForPricing, 'id' | 'name'> | ExpressSurchargeBaselineOption
): boolean {
  const id = String(option.id || '')
    .trim()
    .toLowerCase()
  if (id === EXPRESS_POST_OPTION_ID || id === LEGACY_EXPRESS_POST_OPTION_ID) return true
  const name = String(option.name || '')
    .trim()
    .toLowerCase()
  return name === 'express post' || name.startsWith('express post')
}

function activeDeliveryListPrice(
  options: ExpressSurchargeBaselineOption[],
  optionId: string
): number | null {
  const row = options.find((option) => String(option.id || '').trim() === optionId)
  if (!row || row.isActive === false) return null
  const price = Number(row.price)
  return Number.isFinite(price) ? money(price) : null
}

/**
 * Regular tracked list price used as the free-shipping baseline for Express.
 * Parcel-required carts use Parcel Post. Letter-eligible carts use Tracked Letter,
 * then Parcel Post if Tracked Letter is missing.
 */
export function resolveExpressSurchargeBaselineListPrice(input: {
  requiresParcel: boolean
  options: ExpressSurchargeBaselineOption[]
}): number {
  const options = Array.isArray(input.options) ? input.options : []
  if (input.requiresParcel) {
    const parcel = activeDeliveryListPrice(options, PARCEL_POST_OPTION_ID)
    if (parcel != null) return parcel
  } else {
    const trackedLetter = activeDeliveryListPrice(options, TRACKED_LETTER_OPTION_ID)
    if (trackedLetter != null) return trackedLetter
    const parcel = activeDeliveryListPrice(options, PARCEL_POST_OPTION_ID)
    if (parcel != null) return parcel
  }

  const fallback = options
    .filter((option) => option.isActive !== false)
    .filter((option) => option.type !== 'pickup' && option.type !== 'cash-on-delivery')
    .filter((option) => !isExpressPostShippingOption(option))
    .map((option) => Number(option.price))
    .filter((price) => Number.isFinite(price) && price > 0)
  if (fallback.length === 0) return 0
  return money(Math.max(...fallback))
}

export function chargedShippingContextForCart(
  requiresParcel: boolean,
  options: ExpressSurchargeBaselineOption[]
): ChargedShippingPricingContext {
  return {
    expressSurchargeBaselinePrice: resolveExpressSurchargeBaselineListPrice({
      requiresParcel,
      options,
    }),
  }
}

/**
 * Charged shipping after threshold / always-free rules (no VIP).
 * Matches storefront checkout non-VIP branches.
 *
 * When Admin Free Shipping is on and merchandise subtotal meets the threshold,
 * regular delivery options are fully free — including Market S letter, Standard
 * Letter, Tracked Letter, and Parcel Post. Express Post is excluded: the
 * customer pays Express list minus the regular tracked list for that cart.
 * VIP free shipping still zeros every option, including Express.
 */
export function computeChargedShippingPrice(
  option: ShippingOptionForPricing,
  itemsSubtotal: number,
  freeShipping: FreeShippingSettingsLike,
  vipFreeShipping = false,
  context: ChargedShippingPricingContext = {}
): number {
  if (vipFreeShipping) return 0
  if (option.alwaysFree) return 0

  const list = money(Number(option.price) || 0)
  const sub = Number(itemsSubtotal) || 0
  const threshold = Number(freeShipping.threshold)
  const thresholdMet =
    freeShipping.enabled && Number.isFinite(threshold) && sub >= threshold

  if (thresholdMet) {
    if (isExpressPostShippingOption(option)) {
      const baselineRaw = Number(context.expressSurchargeBaselinePrice)
      const baseline = Number.isFinite(baselineRaw) && baselineRaw > 0 ? money(baselineRaw) : 0
      return money(Math.max(0, list - baseline))
    }
    return 0
  }

  return list
}
