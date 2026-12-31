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

/** CMS threshold for server checks. 0 is a real value (every order qualifies). */
export function resolveFreeShippingThreshold(raw: unknown, fallback = 70): number {
  if (typeof raw !== 'number' && !(typeof raw === 'string' && raw.trim() !== '')) return fallback
  const threshold = Number(raw)
  return Number.isFinite(threshold) ? threshold : fallback
}

/** Customer-facing scope of VIP free shipping, for pages without a cart. */
export const VIP_FREE_SHIPPING_SCOPE_COPY =
  'VIP free shipping covers regular tracked delivery for the items in your order: Tracked Letter for letter-sized orders and Parcel Post when a parcel is needed. If you choose a higher-priced service, such as Express Post, you pay only the difference.'

function isFreeShippingThresholdMet(itemsSubtotal: number, freeShipping: FreeShippingSettingsLike): boolean {
  const sub = Number(itemsSubtotal) || 0
  const threshold = Number(freeShipping.threshold)
  return Boolean(freeShipping.enabled && Number.isFinite(threshold) && sub >= threshold)
}

/**
 * Customer-facing scope of VIP free shipping for one cart.
 * Names the same regular tracked service that sets the covered amount.
 */
export function describeVipFreeShippingForCart(input: {
  requiresParcel: boolean
  options: ExpressSurchargeBaselineOption[]
  subtotal?: number
  freeShipping?: FreeShippingSettingsLike
}): string {
  if (input.freeShipping && isFreeShippingThresholdMet(input.subtotal ?? 0, input.freeShipping)) {
    return 'Your order qualifies for free shipping. Regular delivery is free, and you pay only the difference for Express Post.'
  }
  const options = Array.isArray(input.options) ? input.options : []
  const candidates = input.requiresParcel
    ? [PARCEL_POST_OPTION_ID]
    : [TRACKED_LETTER_OPTION_ID, PARCEL_POST_OPTION_ID]
  const coveredId = candidates.find((id) => activeDeliveryListPrice(options, id) != null)
  const covered = coveredId
    ? options.find((option) => String(option.id || '').trim() === coveredId)
    : undefined
  const service = String(covered?.name || '').trim() || 'regular delivery'
  return `Your VIP free shipping covers up to the price of ${service} for this order. If you choose a higher-priced service, you pay only the difference.`
}

/**
 * Charged shipping after threshold / always-free / VIP rules.
 * Shared by cart, checkout, and server validation.
 *
 * When Admin Free Shipping is on and merchandise subtotal meets the threshold,
 * regular delivery options are fully free — including Market S letter, Standard
 * Letter, Tracked Letter, and Parcel Post. Express Post is excluded: the
 * customer pays Express list minus the regular tracked list for that cart.
 *
 * VIP free shipping covers up to that same regular tracked list price
 * (Tracked Letter for letter carts, Parcel Post for parcel carts). Any
 * higher-priced option costs the difference. VIP customers never pay more
 * than the threshold price. Without a known baseline, VIP stays fully free.
 */
export function computeChargedShippingPrice(
  option: ShippingOptionForPricing,
  itemsSubtotal: number,
  freeShipping: FreeShippingSettingsLike,
  vipFreeShipping = false,
  context: ChargedShippingPricingContext = {}
): number {
  if (option.alwaysFree) return 0

  const list = money(Number(option.price) || 0)
  const thresholdMet = isFreeShippingThresholdMet(itemsSubtotal, freeShipping)
  const baselineRaw = Number(context.expressSurchargeBaselinePrice)
  const baseline = Number.isFinite(baselineRaw) && baselineRaw > 0 ? money(baselineRaw) : 0
  const upgradeDifference = money(Math.max(0, list - baseline))

  let charged = list
  if (thresholdMet) {
    charged = isExpressPostShippingOption(option) ? upgradeDifference : 0
  }

  if (vipFreeShipping) {
    return baseline > 0 ? Math.min(charged, upgradeDifference) : 0
  }

  return charged
}
