/**
 * Storefront prices are GST-inclusive (Australia 10%).
 * Included GST is 1/11 of GST-inclusive merchandise after discounts.
 * Shipping and payment fees are excluded. Display only — never added to the total.
 */

export function gstIncludedInInclusiveAmount(amount: number): number {
  const n = Number(amount)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round((n / 11) * 100) / 100
}

/** GST-inclusive goods total after merchandise discounts. */
export function gstInclusiveMerchandiseAmount(
  subtotal: number,
  discount?: number | null
): number {
  const goods = Number(subtotal)
  if (!Number.isFinite(goods) || goods <= 0) return 0
  const off = Number(discount)
  const discountAmount = Number.isFinite(off) && off > 0 ? off : 0
  return Math.max(0, Math.round((goods - discountAmount) * 100) / 100)
}

export function merchandiseDiscountFromOrder(order: {
  discount?: number | null
  vipDiscount?: number | null
  promoDiscount?: number | null
}): number {
  const combined = Number(order.discount)
  if (Number.isFinite(combined) && combined > 0) return combined
  const vip = Number(order.vipDiscount)
  const promo = Number(order.promoDiscount)
  return Math.max(0, (Number.isFinite(vip) ? vip : 0) + (Number.isFinite(promo) ? promo : 0))
}

/** Prefer a stored GST amount when present; otherwise infer from the inclusive merchandise amount. */
export function displayGstIncluded(
  amountInclusive: number,
  storedGst?: number | null
): number {
  if (typeof storedGst === 'number' && Number.isFinite(storedGst) && storedGst > 0) {
    return Math.round(storedGst * 100) / 100
  }
  return gstIncludedInInclusiveAmount(amountInclusive)
}

export function formatGstIncludedAud(
  amountInclusive: number,
  storedGst?: number | null
): string {
  return `$${displayGstIncluded(amountInclusive, storedGst).toFixed(2)}`
}

export function formatGstIncludedOnMerchandise(
  subtotal: number,
  discount?: number | null
): string {
  return formatGstIncludedAud(gstInclusiveMerchandiseAmount(subtotal, discount))
}
