import type { OrderRecord } from '@/lib/store'
import { resolveOrderShippingSnapshot } from '@/lib/shipping/shippingSnapshot'
import { formatPreorderDispatchSummaryLines } from '@/lib/orderPreorderFulfillment'
import { orderIncludesPreorder } from '@/lib/marketSPreorder'
import { STORE_PICKUP_COLLECTION_LINE } from '@/lib/storeBusinessHours'
import { COMPANY_CONTACT } from '@/lib/companyLegal'

/** Customer-facing shipping lines for confirmation / receipt emails. */
export function formatOrderShippingSummaryLines(order: OrderRecord): string[] {
  const snap = resolveOrderShippingSnapshot(order)
  const lines: string[] = [`Service: ${snap.shippingOptionName}`]

  if (snap.shippingType === 'pickup') {
    lines.push('Type: Click & Collect (no shipping / no tracking)')
  } else if (snap.shippingTrackingIncluded) {
    lines.push('Tracking: Included with this option')
  } else {
    lines.push('Tracking: Not included (standard untracked delivery)')
  }

  const preorderDispatch = formatPreorderDispatchSummaryLines(order)
  if (preorderDispatch.length > 0) {
    lines.push(...preorderDispatch)
  }

  if (snap.shippingType === 'pickup') {
    lines.push(`Collection: ${STORE_PICKUP_COLLECTION_LINE}`)
    lines.push(`Pickup address: ${COMPANY_CONTACT.address}`)
  } else if (snap.shippingDeliveryTime && snap.shippingDeliveryTime !== '—') {
    // For pre-order, the CMS window is transit-after-dispatch (already labelled above).
    // Keep a plain "Delivery window" only for non-preorder orders to avoid double-reading as payment-day ETA.
    if (!orderIncludesPreorder(order)) {
      lines.push(`Delivery window: ${snap.shippingDeliveryTime}`)
    }
  }

  lines.push(`Shipping charged: $${Number(snap.shippingPrice || 0).toFixed(2)}`)
  return lines
}

export function formatOrderShippingSummaryPlain(order: OrderRecord): string {
  return formatOrderShippingSummaryLines(order)
    .map((line) => `- ${line}`)
    .join('\n')
}
