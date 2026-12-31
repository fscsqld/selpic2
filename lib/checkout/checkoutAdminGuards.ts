/** Guards and explanations for the Admin shipping, payment, promo and VIP managers. */

import { isExpressPostShippingOption } from '@/lib/shipping/computeChargedShippingPrice'
import { MARKET_S_UNTRACKED_LETTER_OPTION_ID } from '@/lib/shipping/marketSLetterOption'
import type { PaymentFeeOptionLike } from '@/lib/checkout/paymentFee'

export const MARKET_S_LETTER_ALWAYS_ON_NOTE =
  'Market S untracked letter cannot be turned off. Checkout always offers it for eligible carts, so edit the price instead.'

export const STRIPE_ALWAYS_ON_NOTE =
  'Card payments through Stripe are always available at checkout, so this option cannot be turned off or deleted.'

export const FIXED_PICKUP_COPY_NOTE =
  'Checkout, emails and order documents use fixed pickup details: 7 Harvest St, Mansfield QLD 4122, Mon–Fri 9am–3pm. Pickup location details saved here are for admin reference only and are not shown to customers.'

export function isAlwaysOnShippingOption(id: string | undefined): boolean {
  return id === MARKET_S_UNTRACKED_LETTER_OPTION_ID
}

/** Only one shipping option can be the default. */
export function clearOtherDefaultShippingOptions<T extends { id: string; isDefault?: boolean; updatedAt?: Date }>(
  options: T[],
  defaultId: string
): T[] {
  return options.map((option) =>
    option.id !== defaultId && option.isDefault ? { ...option, isDefault: false, updatedAt: new Date() } : option
  )
}

/** What computeChargedShippingPrice does once the free shipping threshold is met. */
export function describeThresholdShippingRule(option: { id?: string; name?: string }): string {
  return isExpressPostShippingOption(option)
    ? 'When Free Shipping is enabled and the order meets the threshold, the customer pays only the difference between this Express price and the regular tracked option for that cart.'
    : 'When Free Shipping is enabled and the order meets the threshold, this option is free. Every option except Express Post follows this rule.'
}

export function isCheckoutPaymentType(type: string | undefined): boolean {
  return type === 'stripe' || type === 'bank'
}

export const CHECKOUT_PAYMENT_TYPES = [
  { type: 'stripe', label: 'Credit/Debit Card (Stripe)' },
  { type: 'bank', label: 'Bank Transfer' },
] as const

/** Checkout looks payment methods up by type, so each supported type is offered once. */
export function addableCheckoutPaymentTypes(options: Array<{ type?: string }>) {
  return CHECKOUT_PAYMENT_TYPES.filter(({ type }) => !options.some((option) => option.type === type))
}

/** Mirrors checkout: the first active Stripe or bank option by display order is preselected. */
export function preselectedCheckoutPaymentId(
  options: Array<{ id: string; type?: string; isActive?: boolean; order?: number }>
): string | null {
  const available = options
    .filter((option) => option.isActive && isCheckoutPaymentType(option.type))
    .sort((a, b) => (a.order as number) - (b.order as number))
  // Without an active Stripe row, checkout puts its own Stripe option first.
  if (!available.some((option) => option.type === 'stripe')) return null
  return available[0].id
}

/** A percentage fee must not leave an older fixed fee behind. */
export function fixedFeeForSave(option: PaymentFeeOptionLike): number {
  return option.feeType === 'percentage' ? 0 : Number(option.fee) || 0
}

export function paymentOrderLimitMessage(
  option: { minOrderAmount?: number; maxOrderAmount?: number },
  subtotal: number
): string | null {
  if (option.minOrderAmount && subtotal < option.minOrderAmount) return `Minimum order: $${option.minOrderAmount}`
  if (option.maxOrderAmount && subtotal > option.maxOrderAmount) return `Maximum order: $${option.maxOrderAmount}`
  return null
}

const promoKey = (code: unknown) => String(code || '').trim().toUpperCase()

/** Checkout uses the first matching code, so duplicates (even inactive ones) shadow each other. */
export function findDuplicatePromoCode<T extends { id: string; code: string }>(
  promos: T[],
  code: string,
  editingId?: string
): T | undefined {
  const key = promoKey(code)
  if (!key) return undefined
  const current = editingId ? promos.find((promo) => promo.id === editingId) : undefined
  // Legacy duplicates stay editable until their code changes.
  if (current && promoKey(current.code) === key) return undefined
  return promos.find((promo) => promo.id !== editingId && promoKey(promo.code) === key)
}

type VipBenefitRow = { id: string; gradeCode: number; isActive?: boolean }

/** Checkout applies one active benefit per grade. */
export function findConflictingVipBenefit<T extends VipBenefitRow>(
  benefits: T[],
  next: { gradeCode: number; isActive?: boolean },
  editingId?: string
): T | undefined {
  if (!next.isActive) return undefined
  const current = editingId ? benefits.find((benefit) => benefit.id === editingId) : undefined
  // Legacy duplicates stay editable until their grade or status changes.
  if (current?.isActive && current.gradeCode === next.gradeCode) return undefined
  return benefits.find(
    (benefit) => benefit.id !== editingId && benefit.isActive && benefit.gradeCode === next.gradeCode
  )
}

/** An empty maximum means unlimited. */
export function vipMaxAmountForSave(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const amount = Number(value)
  return Number.isFinite(amount) && amount > 0 ? amount : undefined
}
