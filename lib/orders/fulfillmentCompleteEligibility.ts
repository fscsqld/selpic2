import type { OrderRecord } from '@/lib/store'
import {
  isOrderClickAndCollect,
  orderRequiresTrackingNumber,
  resolveOrderShippingSnapshot,
} from '@/lib/shipping/shippingSnapshot'
import { shouldSendCustomerOrderEmail } from '@/lib/orders/customerOrderEmailPolicy'

export type FulfillmentCompleteKind = 'collected' | 'delivered'

export function fulfillmentCompleteKindForStatus(
  status: string | null | undefined
): FulfillmentCompleteKind | null {
  if (status === 'collected') return 'collected'
  if (status === 'delivered') return 'delivered'
  return null
}

export function orderCanMarkCollected(
  order: Pick<OrderRecord, 'status'> & Parameters<typeof isOrderClickAndCollect>[0]
): boolean {
  return isOrderClickAndCollect(order) && order.status !== 'cancelled'
}

export function fulfillmentCompleteRetryNeeded(
  order: Pick<OrderRecord, 'status' | 'fulfillmentCompleteNotification' | 'platformSource'>
): boolean {
  if (!shouldSendCustomerOrderEmail(order)) return false
  const kind = fulfillmentCompleteKindForStatus(order.status)
  if (!kind) return false
  return !order.fulfillmentCompleteNotification?.sent
}

function isUntrackedDelivery(
  order: Parameters<typeof resolveOrderShippingSnapshot>[0]
): boolean {
  const snap = resolveOrderShippingSnapshot(order)
  return snap.shippingType === 'delivery' && !snap.shippingTrackingIncluded
}

export function orderCanMarkDelivered(
  order: Pick<OrderRecord, 'status' | 'tracking'> &
    Parameters<typeof orderRequiresTrackingNumber>[0]
): boolean {
  if (isOrderClickAndCollect(order)) return false
  if (order.status !== 'shipped' && order.status !== 'delivered') return false
  if (orderRequiresTrackingNumber(order)) {
    return Boolean((order.tracking?.number || '').trim())
  }
  return isUntrackedDelivery(order)
}

export function fulfillmentCompleteEmailAlreadySent(
  order: Pick<OrderRecord, 'fulfillmentCompleteNotification'>
): boolean {
  return Boolean(order.fulfillmentCompleteNotification?.sent)
}
