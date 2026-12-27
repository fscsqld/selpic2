import type { OrderRecord } from '@/lib/store'
import { normalizeCheckoutEmail } from '@/lib/orders/storefrontCheckoutIdentity'

/**
 * Customer APIs must not return staff-only ledger fields.
 * Admin order routes keep the full payload.
 */
export function toCustomerStorefrontOrder(order: OrderRecord): OrderRecord {
  const {
    adminNotes: _adminNotes,
    auditLog: _auditLog,
    ausPostShippingLabel: _ausPostShippingLabel,
    shippingLabelFromOverride: _shippingLabelFromOverride,
    shippingLabelOrientation: _shippingLabelOrientation,
    declaredShippingWeightKg: _declaredShippingWeightKg,
    marketplaceSource: _marketplaceSource,
    externalOrderKey: _externalOrderKey,
    checkoutEmailClaimedAt: _checkoutEmailClaimedAt,
    ...customerOrder
  } = order

  return {
    ...customerOrder,
    emailConfirmation: stripNotifyError(customerOrder.emailConfirmation),
    shippingNotification: stripNotifyError(customerOrder.shippingNotification),
    fulfillmentCompleteNotification: stripNotifyError(customerOrder.fulfillmentCompleteNotification),
  }
}

export function toCustomerStorefrontOrders(orders: OrderRecord[]): OrderRecord[] {
  return orders.map(toCustomerStorefrontOrder)
}

function stripNotifyError<T extends { errorMessage?: string } | undefined>(value: T): T {
  if (!value || typeof value !== 'object') return value
  const { errorMessage: _errorMessage, ...rest } = value
  return rest as T
}

/**
 * Guests may open an order already saved on this browser (checkout or lookup).
 * Signed-in customers may open only orders that match the session email.
 */
export function customerMayViewLocalOrder(input: {
  isLoggedIn: boolean
  sessionEmail?: string | null
  orderEmail?: string | null
}): boolean {
  if (!input.isLoggedIn) return true
  const sessionEmail = normalizeCheckoutEmail(input.sessionEmail)
  const orderEmail = normalizeCheckoutEmail(input.orderEmail)
  return Boolean(sessionEmail) && sessionEmail === orderEmail
}
