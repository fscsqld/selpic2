/**
 * Promo checkout discount — mirrors checkout page apply + contentStore validate basics.
 * Category / product restricted codes discount eligible merchandise lines only.
 */

import { resolveWindowEnd, resolveWindowStart } from '@/lib/checkout/brisbaneDateWindow'

export type PromoCodeLike = {
  code: string
  isActive?: boolean
  isScheduled?: boolean
  scheduledActivationDate?: string | Date
  /** CMS hydrates Date objects; server CMS JSON often keeps ISO strings. */
  startDate?: string | Date
  endDate?: string | Date
  usageLimit?: number
  usageCount?: number
  userUsageLimit?: number
  minPurchaseAmount?: number
  maxDiscountAmount?: number
  discountType: 'percentage' | 'fixed' | string
  discountValue: number
  applicableCategories?: string[]
  applicableProducts?: string[]
  allowVIPStacking?: boolean
}

export type PromoCartLine = {
  productId: string
  category?: string
  /** Line total (unit × qty), not unit price. */
  price?: number
  isHotGoods?: boolean
}

export function promoIsCurrentlyActive(promo: PromoCodeLike, now = new Date()): boolean {
  if (promo.isActive !== false) return true
  if (!promo.isScheduled || !promo.scheduledActivationDate) return false
  const due = new Date(promo.scheduledActivationDate)
  return !Number.isNaN(due.getTime()) && due <= now
}

export function findPromoByCode(promos: PromoCodeLike[], codeString: string): PromoCodeLike | undefined {
  const needle = codeString.trim().toUpperCase()
  if (!needle) return undefined
  return promos.find((p) => String(p.code || '').toUpperCase() === needle)
}

export function normalizePromoUsageKey(code: unknown): string {
  return String(code || '').trim().toUpperCase()
}

/** Uses per promo code across non-cancelled ledger orders. */
export function countPromoUsageByCode(
  orders: Array<{ promoCode?: string | null; status?: string | null } | null | undefined>
): Record<string, number> {
  // Keys are uppercased, so they cannot collide with Object.prototype members.
  const counts: Record<string, number> = {}
  for (const order of orders) {
    const key = normalizePromoUsageKey(order?.promoCode)
    if (!key || order?.status === 'cancelled') continue
    counts[key] = (counts[key] || 0) + 1
  }
  return counts
}

/** The stored counter is rarely updated, so the ledger count wins when it is higher. */
export function effectivePromoUsageCount(
  promo: Pick<PromoCodeLike, 'code' | 'usageCount'>,
  ledgerCounts: Record<string, number> | null | undefined
): number {
  const stored = Number(promo.usageCount) || 0
  const key = normalizePromoUsageKey(promo.code)
  const ledger =
    ledgerCounts && Object.prototype.hasOwnProperty.call(ledgerCounts, key) ? Number(ledgerCounts[key]) || 0 : 0
  return Math.max(stored, ledger)
}

export function normalizePromoCategory(raw?: string, isHotGoods?: boolean): string {
  if (isHotGoods) return 'HotGoods'
  const lower = (raw || '').toLowerCase().trim()
  if (!lower) return ''
  if (lower.includes('market s') || lower.includes('market-s') || lower === 'markets') return 'HotGoods'
  if (
    lower.includes('phone case') ||
    lower.includes('phone-case') ||
    lower.includes('phonecase') ||
    lower.includes('phone cases')
  ) {
    return 'PhoneCases'
  }
  if (lower.includes('sticker')) return 'Stickers'
  if (lower.includes('stamp')) return 'Stamps'
  if (
    lower.includes('hotgoods') ||
    lower.includes('hot goods') ||
    lower.includes('hot-goods') ||
    lower === 'hot'
  ) {
    return 'HotGoods'
  }
  return raw || ''
}

function nonemptyList(values?: string[]): string[] {
  return (values || []).map((v) => String(v || '').trim()).filter(Boolean)
}

export function promoHasLineRestrictions(promo: PromoCodeLike): boolean {
  return nonemptyList(promo.applicableCategories).length > 0 || nonemptyList(promo.applicableProducts).length > 0
}

export function isPromoLineEligible(promo: PromoCodeLike, line: PromoCartLine): boolean {
  const categories = nonemptyList(promo.applicableCategories)
  const products = nonemptyList(promo.applicableProducts)
  if (categories.length === 0 && products.length === 0) return true

  const lineCategory = normalizePromoCategory(line.category, line.isHotGoods)
  const categoryOk =
    categories.length === 0 ||
    categories.some((cat) => {
      const wanted = normalizePromoCategory(cat) || cat
      return wanted === lineCategory || cat === line.category
    })
  const productOk = products.length === 0 || products.includes(String(line.productId || ''))
  return categoryOk && productOk
}

export function getPromoEligibleSubtotal(
  promo: PromoCodeLike,
  subtotal: number,
  cartItems?: PromoCartLine[]
): number {
  if (!promoHasLineRestrictions(promo)) {
    return Number((Number(subtotal) || 0).toFixed(2))
  }
  if (!cartItems || cartItems.length === 0) {
    return 0
  }
  const eligible = cartItems.reduce((sum, line) => {
    if (!isPromoLineEligible(promo, line)) return sum
    const lineTotal = Number(line.price)
    return sum + (Number.isFinite(lineTotal) ? Math.max(0, lineTotal) : 0)
  }, 0)
  return Number(eligible.toFixed(2))
}

export function validatePromoCodeForCheckout(
  promo: PromoCodeLike | undefined,
  subtotal: number,
  cartItems?: PromoCartLine[],
  userUsageCount = 0,
  now = new Date()
): { valid: true; promo: PromoCodeLike } | { valid: false; error: string } {
  if (!promo) return { valid: false, error: 'Promo code not found' }
  if (!promoIsCurrentlyActive(promo, now)) return { valid: false, error: 'Promo code is not active' }
  if (promo.startDate && resolveWindowStart(promo.startDate) > now) {
    return { valid: false, error: 'Promo code has not started yet' }
  }
  if (promo.endDate && resolveWindowEnd(promo.endDate) < now) {
    return { valid: false, error: 'Promo code has expired' }
  }
  if (promo.usageLimit != null && (promo.usageCount || 0) >= promo.usageLimit) {
    return { valid: false, error: 'Promo code usage limit reached' }
  }
  if (promo.userUsageLimit != null && userUsageCount >= promo.userUsageLimit) {
    return {
      valid: false,
      error: `You have already used this promo code ${promo.userUsageLimit} time(s). Maximum usage limit reached.`,
    }
  }
  if (promo.minPurchaseAmount && subtotal < promo.minPurchaseAmount) {
    return { valid: false, error: `Minimum purchase amount of $${promo.minPurchaseAmount} required` }
  }
  if (promoHasLineRestrictions(promo) && cartItems) {
    const hasEligible = cartItems.some((line) => isPromoLineEligible(promo, line))
    if (!hasEligible) {
      return { valid: false, error: 'Promo code does not apply to items in your cart' }
    }
  }
  return { valid: true, promo }
}

/** Discount from an already chosen base amount (eligible lines or full merch). */
export function computePromoDiscountAmount(promo: PromoCodeLike, discountBase: number): number {
  const base = Math.max(0, Number(discountBase) || 0)
  let discount = 0
  if (promo.discountType === 'percentage') {
    discount = (base * promo.discountValue) / 100
    if (promo.maxDiscountAmount) {
      discount = Math.min(discount, promo.maxDiscountAmount)
    }
  } else {
    discount = promo.discountValue
  }
  discount = Math.min(discount, base)
  return Number(discount.toFixed(2))
}

/** Checkout / server entry: restrict to eligible lines, then apply % or fixed. */
export function computePromoDiscountForCart(
  promo: PromoCodeLike,
  subtotal: number,
  cartItems?: PromoCartLine[]
): number {
  const eligible = getPromoEligibleSubtotal(promo, subtotal, cartItems)
  if (promoHasLineRestrictions(promo) && eligible <= 0) return 0
  return computePromoDiscountAmount(promo, eligible)
}

export function customerFacingPromoCategoryName(category: string): string {
  const normalized = normalizePromoCategory(category) || category
  if (normalized === 'HotGoods') return 'Market S'
  if (normalized === 'PhoneCases') return 'Phone Cases'
  return normalized
}

function formatPromoAmountOff(promo: PromoCodeLike): string {
  if (promo.discountType === 'percentage') {
    return `${Number(promo.discountValue)}% off`
  }
  return `$${Number(promo.discountValue).toFixed(2)} off`
}

function formatPromoProductScope(
  productIds: string[],
  productNameById?: Record<string, string>
): string {
  const names = productIds
    .map((id) => String(productNameById?.[id] || '').trim())
    .filter(Boolean)
  if (names.length === productIds.length && names.length > 0 && names.length <= 2) {
    return names.join(', ')
  }
  return productIds.length === 1 ? '1 selected product' : 'selected products'
}

/** Customer-facing offer: "10% off Stickers", "$5.00 off Market S", "10% off all items". */
export function formatPromoCustomerOffer(
  promo: PromoCodeLike | null | undefined,
  productNameById?: Record<string, string>
): string | null {
  if (!promo) return null
  const amount = formatPromoAmountOff(promo)
  if (!promoHasLineRestrictions(promo)) {
    return `${amount} all items`
  }
  const categories = nonemptyList(promo.applicableCategories).map(customerFacingPromoCategoryName)
  const products = nonemptyList(promo.applicableProducts)
  const parts: string[] = []
  if (categories.length > 0) parts.push(categories.join(', '))
  if (products.length > 0) parts.push(formatPromoProductScope(products, productNameById))
  if (parts.length === 0) return `${amount} all items`
  return `${amount} ${parts.join(' · ')}`
}

export function formatPromoDiscountCaption(code: string, offer?: string | null): string {
  const trimmedCode = String(code || '').trim()
  if (!trimmedCode) return offer ? `Discount (${offer})` : 'Discount'
  if (offer) return `Discount (${trimmedCode} · ${offer})`
  return `Discount (${trimmedCode})`
}

export function formatPromoCodeDiscountCaption(code: string, offer?: string | null): string {
  const trimmedCode = String(code || '').trim()
  if (!trimmedCode) return offer ? `Promo Code Discount (${offer})` : 'Promo Code Discount'
  if (offer) return `Promo Code Discount (${trimmedCode} · ${offer})`
  return `Promo Code Discount (${trimmedCode})`
}

export function productNameMapFromOrderItems(
  items?: Array<{ productId?: string; name?: string }>
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const item of items || []) {
    const id = String(item.productId || '').trim()
    const name = String(item.name || '').trim()
    if (id && name) map[id] = name
  }
  return map
}

export function resolvePromoOfferFromCodes(
  promoCode: string | undefined,
  promoCodes: PromoCodeLike[],
  productNameById?: Record<string, string>
): string | null {
  const code = String(promoCode || '').trim()
  if (!code) return null
  return formatPromoCustomerOffer(findPromoByCode(promoCodes, code), productNameById)
}
