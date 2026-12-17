/**
 * Sales Overview money layers.
 * Merchandise is product-line sales (same basis as Category / Product Analysis).
 * Customer paid is order.total. Shipping and payment fees stay on their own rows.
 * Bank net / marketplace fees are not on the order ledger — do not invent them here.
 */

export const SALES_MONEY_RECONCILE_TOLERANCE = 0.01

export type SalesMoneyItemLike = {
  price?: number | null
  quantity?: number | null
}

export type SalesMoneyOrderLike = {
  status?: string
  total?: number | null
  subtotal?: number | null
  shippingPrice?: number | null
  discount?: number | null
  vipDiscount?: number | null
  promoDiscount?: number | null
  paymentFee?: number | null
  items?: SalesMoneyItemLike[] | null
}

export type SalesMoneyBreakdown = {
  merchandise: number
  discounts: number
  shippingCharged: number
  paymentFeesCharged: number
  customerPaid: number
  reconstructed: number
  difference: number
  reconciles: boolean
  orderCount: number
}

export function salesMoneyAmount(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

export function isCancelledSalesOrder(status: unknown): boolean {
  return String(status || '') === 'cancelled'
}

/** Prefer the stored total discount; fall back to VIP + promo parts when discount is omitted. */
export function salesOrderDiscount(order: SalesMoneyOrderLike): number {
  if (order.discount != null && Number.isFinite(Number(order.discount))) {
    return salesMoneyAmount(order.discount)
  }
  return salesMoneyAmount(order.vipDiscount) + salesMoneyAmount(order.promoDiscount)
}

export function merchandiseFromOrder(order: SalesMoneyOrderLike): number {
  const items = Array.isArray(order.items) ? order.items : []
  if (items.length > 0) {
    return items.reduce(
      (sum, item) => sum + salesMoneyAmount(item?.price) * salesMoneyAmount(item?.quantity),
      0
    )
  }
  return salesMoneyAmount(order.subtotal)
}

export function reconstructCustomerPaid(parts: {
  merchandise: number
  discounts: number
  shippingCharged: number
  paymentFeesCharged: number
}): number {
  return parts.merchandise - parts.discounts + parts.shippingCharged + parts.paymentFeesCharged
}

export function aggregateSalesMoneyBreakdown(
  orders: SalesMoneyOrderLike[] | null | undefined
): SalesMoneyBreakdown {
  let merchandise = 0
  let discounts = 0
  let shippingCharged = 0
  let paymentFeesCharged = 0
  let customerPaid = 0
  let orderCount = 0

  for (const order of orders || []) {
    if (!order || isCancelledSalesOrder(order.status)) continue
    merchandise += merchandiseFromOrder(order)
    discounts += salesOrderDiscount(order)
    shippingCharged += salesMoneyAmount(order.shippingPrice)
    paymentFeesCharged += salesMoneyAmount(order.paymentFee)
    customerPaid += salesMoneyAmount(order.total)
    orderCount += 1
  }

  const reconstructed = reconstructCustomerPaid({
    merchandise,
    discounts,
    shippingCharged,
    paymentFeesCharged,
  })
  const difference = customerPaid - reconstructed

  return {
    merchandise,
    discounts,
    shippingCharged,
    paymentFeesCharged,
    customerPaid,
    reconstructed,
    difference,
    reconciles: Math.abs(difference) <= SALES_MONEY_RECONCILE_TOLERANCE + 1e-9,
    orderCount,
  }
}
