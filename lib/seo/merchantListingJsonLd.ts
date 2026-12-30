import { getPublicSiteUrl } from '../publicSiteUrl'
import { shippingOptions as fallbackShippingOptions } from '../shippingOptions'
import {
  getCartShippingRequirement,
  isShippingOptionCompatible,
  type ProductShippingLike,
} from '../shipping/productShippingEligibility'
import { isMarketSPreorderOpen, type MarketSPreorderFields } from '../marketSPreorder'
import {
  ORDER_HANDLING_MAX_BUSINESS_DAYS,
  ORDER_HANDLING_MIN_BUSINESS_DAYS,
  businessDaysUntil,
} from '../orderDispatchTime'

export const MERCHANT_RETURN_POLICY_FRAGMENT = 'return-policy'

export type MerchantShippingOptionLike = {
  id?: string
  name?: string
  price?: number
  deliveryTime?: string
  type?: string
  isActive?: boolean
}

export type MerchantShippingProduct = ProductShippingLike &
  Omit<MarketSPreorderFields, 'category' | 'isHotGoods'>

type MerchantDayRange = {
  '@type': 'QuantitativeValue'
  minValue: number
  maxValue: number
  unitCode: 'DAY'
}

export type MerchantOfferShippingDetails = {
  '@type': 'OfferShippingDetails'
  shippingRate: {
    '@type': 'MonetaryAmount'
    value: number
    currency: 'AUD'
  }
  shippingDestination: {
    '@type': 'DefinedRegion'
    addressCountry: 'AU'
  }
  deliveryTime: {
    '@type': 'ShippingDeliveryTime'
    handlingTime?: MerchantDayRange
    transitTime: MerchantDayRange
  }
}

const FALLBACK_TRANSIT_DAYS: Record<string, { minValue: number; maxValue: number }> = {
  'standard-letter': { minValue: 2, maxValue: 8 },
  'market-s-untracked-letter': { minValue: 2, maxValue: 8 },
  'tracked-letter': { minValue: 2, maxValue: 8 },
  'express-post': { minValue: 1, maxValue: 3 },
  'parcel-post': { minValue: 3, maxValue: 10 },
}

export function merchantReturnPolicyId(siteUrl = getPublicSiteUrl()): string {
  return `${String(siteUrl || getPublicSiteUrl()).replace(/\/$/, '')}/refund#${MERCHANT_RETURN_POLICY_FRAGMENT}`
}

export function merchantReturnPolicyUrl(siteUrl = getPublicSiteUrl()): string {
  return `${String(siteUrl || getPublicSiteUrl()).replace(/\/$/, '')}/refund`
}

/** Organization Option B: point Google at the live refund policy page. */
export function buildOrganizationMerchantReturnPolicy(siteUrl = getPublicSiteUrl()) {
  return {
    '@type': 'MerchantReturnPolicy' as const,
    '@id': merchantReturnPolicyId(siteUrl),
    applicableCountry: 'AU',
    merchantReturnLink: merchantReturnPolicyUrl(siteUrl),
  }
}

export function buildOfferMerchantReturnPolicyRef(siteUrl = getPublicSiteUrl()) {
  return { '@id': merchantReturnPolicyId(siteUrl) }
}

export function parseDeliveryTransitDays(
  deliveryTime: string | undefined,
  optionId?: string
): { minValue: number; maxValue: number } {
  const raw = String(deliveryTime || '')
  const range = raw.match(/(\d+)\s*[–-]\s*(\d+)/)
  if (range) {
    const minValue = Number(range[1])
    const maxValue = Number(range[2])
    if (Number.isFinite(minValue) && Number.isFinite(maxValue) && minValue >= 0 && maxValue >= minValue) {
      return { minValue, maxValue }
    }
  }
  const single = raw.match(/(\d+)/)
  if (single) {
    const value = Number(single[1])
    if (Number.isFinite(value) && value >= 0) return { minValue: value, maxValue: value }
  }
  return FALLBACK_TRANSIT_DAYS[String(optionId || '')] || { minValue: 2, maxValue: 10 }
}

function dayRange(minValue: number, maxValue: number): MerchantDayRange {
  return { '@type': 'QuantitativeValue', minValue, maxValue, unitCode: 'DAY' }
}

/**
 * Business days from order to dispatch. Open pre-orders add the wait until their ships-from date.
 * Returns null for an open pre-order with an unreadable date, so we never promise 1–2 days for it.
 */
export function resolveHandlingDays(
  product: MerchantShippingProduct,
  now: Date = new Date()
): { minValue: number; maxValue: number } | null {
  const preorder = product as MarketSPreorderFields
  let wait = 0
  if (isMarketSPreorderOpen(preorder, now)) {
    const days = businessDaysUntil(preorder.preorderShipsFrom, now)
    if (days === null) return null
    wait = days
  }
  return {
    minValue: wait + ORDER_HANDLING_MIN_BUSINESS_DAYS,
    maxValue: wait + ORDER_HANDLING_MAX_BUSINESS_DAYS,
  }
}

function roundAud(value: number): number {
  return Math.round(value * 100) / 100
}

function normalizeShippingOptions(
  options: MerchantShippingOptionLike[] | null | undefined
): MerchantShippingOptionLike[] {
  const source = Array.isArray(options) && options.length > 0 ? options : fallbackShippingOptions
  return source.filter((option) => option && String(option.id || '').trim())
}

function optionType(option: MerchantShippingOptionLike): string {
  if (option.type) return String(option.type)
  return String(option.id || '') === 'local-pickup' ? 'pickup' : 'delivery'
}

/**
 * Qty-1 PDP/hub shipping details for a single SKU.
 * Uses checkout eligibility so Family Bundle stays parcel and Market S singles keep letter rates.
 * Does not advertise $70 free-shipping or Click & Collect as the product shipping rate.
 */
export function buildOfferShippingDetails(
  product: MerchantShippingProduct,
  shippingOptions?: MerchantShippingOptionLike[] | null,
  now: Date = new Date()
): MerchantOfferShippingDetails[] {
  const requirement = getCartShippingRequirement([{ product, quantity: 1 }])
  const handling = resolveHandlingDays(product, now)
  const details: MerchantOfferShippingDetails[] = []

  for (const option of normalizeShippingOptions(shippingOptions)) {
    if (option.isActive === false) continue
    const type = optionType(option)
    if (type !== 'delivery') continue
    if (
      !isShippingOptionCompatible(
        { id: option.id, name: option.name, type },
        requirement
      )
    ) {
      continue
    }
    const price = Number(option.price)
    if (!Number.isFinite(price) || price < 0) continue
    const transit = parseDeliveryTransitDays(option.deliveryTime, option.id)
    details.push({
      '@type': 'OfferShippingDetails',
      shippingRate: {
        '@type': 'MonetaryAmount',
        value: roundAud(price),
        currency: 'AUD',
      },
      shippingDestination: {
        '@type': 'DefinedRegion',
        addressCountry: 'AU',
      },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        ...(handling ? { handlingTime: dayRange(handling.minValue, handling.maxValue) } : {}),
        transitTime: dayRange(transit.minValue, transit.maxValue),
      },
    })
  }

  return details
}

export function buildMerchantOfferFields(
  product: MerchantShippingProduct,
  shippingOptions?: MerchantShippingOptionLike[] | null,
  siteUrl = getPublicSiteUrl()
) {
  const shippingDetails = buildOfferShippingDetails(product, shippingOptions)
  return {
    hasMerchantReturnPolicy: buildOfferMerchantReturnPolicyRef(siteUrl),
    ...(shippingDetails.length > 0 ? { shippingDetails } : {}),
  }
}
