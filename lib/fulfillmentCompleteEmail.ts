import type { OrderRecord } from '@/lib/store'
import { COMPANY_WEBSITE_URL } from '@/lib/companyLegal'
import { resolveOrderCustomerGreetingName } from '@/lib/formatCustomerDisplayName'
import {
  orderRequiresTrackingNumber,
  resolveOrderShippingSnapshot,
} from '@/lib/shipping/shippingSnapshot'
import type { FulfillmentCompleteKind } from '@/lib/orders/fulfillmentCompleteEligibility'

export type FulfillmentCompleteAudience = 'member' | 'guest'

function escHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function buildGuestRegisterUrl(
  email: string,
  siteOrigin = COMPANY_WEBSITE_URL,
  orderId?: string
): string {
  const origin = siteOrigin.replace(/\/$/, '')
  const params = new URLSearchParams()
  const trimmed = email.trim().toLowerCase()
  if (trimmed) params.set('email', trimmed)
  const id = String(orderId || '').trim()
  params.set('next', id ? `/orders/${encodeURIComponent(id)}` : '/orders')
  return `${origin}/register?${params.toString()}`
}

export function buildMemberOrdersUrl(siteOrigin = COMPANY_WEBSITE_URL): string {
  return `${siteOrigin.replace(/\/$/, '')}/orders`
}

export function buildShopAgainUrl(siteOrigin = COMPANY_WEBSITE_URL): string {
  return siteOrigin.replace(/\/$/, '')
}

export function buildOrderReviewUrl(orderId: string, siteOrigin = COMPANY_WEBSITE_URL): string {
  return `${siteOrigin.replace(/\/$/, '')}/orders/${encodeURIComponent(orderId)}`
}

export function buildFulfillmentCompleteEmailSubject(
  orderId: string,
  kind: FulfillmentCompleteKind,
  order?: Pick<OrderRecord, 'shippingOptionId' | 'shippingTrackingIncluded' | 'shippingType' | 'shippingOptionName'>
): string {
  if (kind === 'collected') {
    return `[Selpic] Order Collected: ${orderId} | Thank you for shopping with us`
  }
  if (order && !orderRequiresTrackingNumber(order)) {
    return `[Selpic] Order Complete: ${orderId} | Thank you for shopping with us`
  }
  return `[Selpic] Order Delivered: ${orderId} | Thank you for shopping with us`
}

function orderItemsHtml(order: OrderRecord): string {
  const items = Array.isArray(order.items) ? order.items : []
  if (items.length === 0) return ''
  const rows = items
    .slice(0, 6)
    .map((item) => {
      const name = escHtml(String(item.name || 'Item'))
      const qty = Number(item.quantity) || 1
      const productId = String(item.productId || '').trim()
      const label = productId
        ? `<a href="${escHtml(`${COMPANY_WEBSITE_URL}/products/${encodeURIComponent(productId)}`)}" style="color:#4f46e5;text-decoration:none;">${name}</a>`
        : name
      return `<li>${label} × ${qty}</li>`
    })
    .join('')
  const more =
    items.length > 6 ? `<li>and ${items.length - 6} more item${items.length - 6 === 1 ? '' : 's'}</li>` : ''
  return `
  <p style="margin:0 0 8px;"><strong>Your items</strong></p>
  <ul style="margin:0 0 16px;padding-left:20px;">
    ${rows}${more}
  </ul>`
}

function accountSectionHtml(
  order: OrderRecord,
  audience: FulfillmentCompleteAudience
): string {
  if (audience === 'member') {
    const ordersUrl = escHtml(buildMemberOrdersUrl())
    return `
  <div style="margin:20px 0 0;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
    <p style="margin:0 0 8px;"><strong>Your Selpic account</strong></p>
    <p style="margin:0 0 12px;color:#334155;">This order is in your order history. Sign in anytime to view it or buy again.</p>
    <p style="margin:0;"><a href="${ordersUrl}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600;">View order history</a></p>
  </div>`
  }

  const email = String(order.customer?.email || '').trim()
  const registerUrl = escHtml(buildGuestRegisterUrl(email, COMPANY_WEBSITE_URL, order.id))
  return `
  <div style="margin:20px 0 0;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
    <p style="margin:0 0 8px;"><strong>Keep this order with you</strong></p>
    <p style="margin:0 0 12px;color:#334155;">Create a Selpic account with the same email used for this order. After you sign in, the order appears in Order history and you can leave a short review.</p>
    <p style="margin:0;"><a href="${registerUrl}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600;">Create an account</a></p>
  </div>`
}

export function buildFulfillmentCompleteEmailHtml(
  order: OrderRecord,
  kind: FulfillmentCompleteKind,
  audience: FulfillmentCompleteAudience
): string {
  const customerName = escHtml(resolveOrderCustomerGreetingName(order.customer))
  const orderId = escHtml(order.id)
  const snap = resolveOrderShippingSnapshot(order)
  const trackingNumber = escHtml(String(order.tracking?.number || '').trim())
  const serviceName = escHtml(snap.shippingOptionName || 'Delivery')
  const tracked = orderRequiresTrackingNumber(order)
  const shopAgainUrl = escHtml(buildShopAgainUrl())
  const reviewUrl = escHtml(buildOrderReviewUrl(order.id))
  const reviewHtml =
    audience === 'member'
      ? `<p style="margin:0 0 16px;font-size:14px;color:#334155;">If you have a moment, a short review helps other customers. <a href="${reviewUrl}" style="color:#4f46e5;">Leave a review</a>.</p>`
      : `<p style="margin:0 0 16px;font-size:14px;color:#334155;">If you have a moment, a short review helps other customers. Create an account with the same email used for this order, then leave a review from Order history.</p>`

  const headline =
    kind === 'collected'
      ? 'Your order has been collected'
      : tracked
        ? 'Your order has been delivered'
        : 'We hope your order has arrived'
  const intro =
    kind === 'collected'
      ? `Thank you for collecting order <strong>${orderId}</strong> from our Mansfield store. We hope you enjoy your purchase.`
      : tracked
        ? `Thank you for shopping with Selpic. Our records show that order <strong>${orderId}</strong> has been delivered.`
        : `Thank you for shopping with Selpic. Order <strong>${orderId}</strong> was sent by untracked post. If it has not arrived, please reply to this email and we will help.`

  const detailRows =
    kind === 'collected'
      ? `<li>Order ID: ${orderId}</li>
    <li>Fulfilment: Click &amp; Collect (Mansfield)</li>
    <li>Status: Collected</li>`
      : `<li>Order ID: ${orderId}</li>
    <li>Service: ${serviceName}</li>
    ${tracked && trackingNumber ? `<li>Tracking number: ${trackingNumber}</li>` : ''}
    <li>Status: ${tracked ? 'Delivered' : 'Complete'}</li>`

  return `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.55;color:#111;max-width:600px;margin:0 auto;padding:16px;">
  <p style="margin:0 0 12px;">Dear ${customerName},</p>
  <p style="margin:0 0 12px;"><strong>${headline}</strong></p>
  <p style="margin:0 0 12px;">${intro}</p>
  <p style="margin:0 0 12px;">If anything is not as expected, please reply to this email or contact us at <a href="mailto:info@selpic.com.au" style="color:#4f46e5;">info@selpic.com.au</a> and we will help.</p>
  <hr style="border:none;border-top:1px solid #ddd;margin:20px 0;" />
  <p style="margin:0 0 8px;"><strong>Order summary</strong></p>
  <ul style="margin:0 0 16px;padding-left:20px;">
    ${detailRows}
  </ul>
  ${orderItemsHtml(order)}
  <p style="margin:0 0 12px;"><a href="${shopAgainUrl}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600;">Shop again</a></p>
  ${reviewHtml}
  ${accountSectionHtml(order, audience)}
  <p style="margin:20px 0 0;">Thank you again for choosing Selpic. We would be glad to help with your next order.</p>
</div>`
}
