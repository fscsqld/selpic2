import type { OrderRecord } from '@/lib/store'
import { formatPromoDiscountCaption } from '@/lib/checkout/promoCheckoutDiscount'
import { getOrderItemLineMoney } from '@/lib/orderItemLineTotals'
import { getCustomizationSurchargeLabel } from '@/lib/orderCustomizationSurcharge'
import { getTransactionalEmailSiteOrigin } from '@/lib/transactionalEmailBranding'
import {
  formatOrderShippingSummaryLines,
  formatOrderShippingSummaryPlain,
} from '@/lib/shipping/formatOrderShippingSummary'
import {
  formatOrderItemPersonalizationPlain,
  getOrderItemCustomizationDisplayLines,
} from '@/lib/mixedLabelsCartDisplay'
import {
  formatOrderItemPreorderNote,
  MARKET_S_PREORDER_ORDER_EMAIL_NOTICE,
  orderIncludesPreorder,
} from '@/lib/marketSPreorder'
import {
  buildOrderConfirmationThankYouIntro,
  classifyOrderCatalogMix,
} from '@/lib/orderConfirmationCatalogMix'
import { getOrderConfirmationPaymentNoticeForOrder } from '@/lib/orderConfirmationPaymentNotice'
import { resolveOrderCustomerGreetingName } from '@/lib/formatCustomerDisplayName'

/** @deprecated use getTransactionalEmailSiteOrigin */
export const getEmailSiteOrigin = getTransactionalEmailSiteOrigin

export { DEFAULT_PUBLIC_SITE_URL } from '@/lib/transactionalEmailBranding'

export function buildOrderConfirmationEmailSubject(orderId: string): string {
  return `[Selpic] Order Confirmed: ${orderId} | Thank you for your business!`
}

function formatMoney(n: number): string {
  return `$${Number(n).toFixed(2)}`
}

function orderStatusLabel(order: OrderRecord): string {
  switch (order.status) {
    case 'pending':
      return 'Pending Payment'
    case 'paid':
      return 'Paid'
    case 'processing':
      return 'Processing'
    case 'shipped':
      return 'Shipped'
    case 'ready_for_collection':
      return 'Ready for collection'
    case 'collected':
      return 'Collected'
    case 'delivered':
      return 'Delivered'
    case 'cancelled':
      return 'Cancelled'
    case 'approved':
      return 'Approved'
    default:
      return String(order.status || 'Pending Payment')
  }
}

function buildOrderItemsLines(order: OrderRecord): string[] {
  const lines: string[] = []
  order.items.forEach((item, index) => {
    const { baseUnit, surchargeUnit } = getOrderItemLineMoney(item)
    const qty = item.quantity
    const baseTotal = baseUnit * qty
    const optionsTotal = surchargeUnit * qty
    const label = optionsTotal > 0.001 ? getCustomizationSurchargeLabel(item.customizations, { size: item.size }) : ''
    lines.push(`${index + 1}. ${item.name} × ${qty} — ${formatMoney(baseTotal)}`)
    const preorderNote = formatOrderItemPreorderNote(item)
    if (preorderNote) {
      lines.push(`   ${preorderNote}`)
    }
    const personalization = formatOrderItemPersonalizationPlain(item.customizations, 'customer', '   ')
    if (personalization) {
      lines.push(...personalization.split('\n'))
    }
    if (optionsTotal > 0.001) {
      lines.push(`   + ${label} ${formatMoney(optionsTotal)}`)
    }
  })
  return lines
}

function buildPaymentSectionPlain(order: OrderRecord): string {
  const notice = getOrderConfirmationPaymentNoticeForOrder(order.paymentMethod, order.items)
  if (notice.trim()) return notice
  if (order.status === 'pending') {
    return `[Action Required: Payment Verification]\nYour order status is currently 'Pending'. If you have chosen Bank Transfer, please ensure the payment is completed. We will begin processing as soon as your funds are cleared (usually 1–2 business days).`
  }
  return `Your order status is ${orderStatusLabel(order)}. We will process your order shortly.`
}

function buildPaymentSectionHtml(order: OrderRecord): string {
  const notice = getOrderConfirmationPaymentNoticeForOrder(order.paymentMethod, order.items)
  if (notice.trim()) {
    const isBankPending =
      String(order.paymentMethod || '').toLowerCase() === 'bank' &&
      String(order.status || '').toLowerCase() === 'pending'
    const label = isBankPending
      ? '<strong>[Action Required: Payment Verification]</strong><br/>'
      : ''
    return `<p style="margin:0 0 12px;">${label}${escHtml(notice)}</p>`
  }
  return `<p style="margin:0 0 12px;">Your order status is ${escHtml(orderStatusLabel(order))}. We will process your order shortly.</p>`
}

/** Plain-text body (also used as the fallback / preheader-friendly copy). */
export function buildOrderConfirmationEmailPlainText(order: OrderRecord, promoOffer?: string | null): string {
  const customerName = resolveOrderCustomerGreetingName(order.customer)
  const { mix } = classifyOrderCatalogMix(order.items)
  const thankYouIntro = buildOrderConfirmationThankYouIntro(mix)
  const paymentSection = buildPaymentSectionPlain(order)
  const orderDate = new Date(order.createdAtIso).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
  const itemsLines = buildOrderItemsLines(order)
  const itemsBlock = itemsLines.length > 0 ? itemsLines.join('\n') : '(No line items)'
  const preorderNotice = orderIncludesPreorder(order)
    ? `\n[Pre-order]\n${MARKET_S_PREORDER_ORDER_EMAIL_NOTICE}\n`
    : ''

  const financialLines: string[] = [
    `Subtotal (GST incl.): ${formatMoney(order.subtotal)}`,
    `Shipping: ${formatMoney(order.shippingPrice)}`,
  ]
  if (order.discount && order.discount > 0) {
    const discountLabel = order.promoCode
      ? formatPromoDiscountCaption(order.promoCode, promoOffer)
      : 'Discount'
    financialLines.push(`${discountLabel}: -${formatMoney(order.discount)}`)
  }
  if (order.paymentFee && order.paymentFee > 0) {
    financialLines.push(`Payment fee: ${formatMoney(order.paymentFee)}`)
  }
  financialLines.push(`Total Amount: ${formatMoney(order.total)}`)
  const financialBlock = financialLines.map((line) => `- ${line}`).join('\n')
  const shippingSummary = formatOrderShippingSummaryPlain(order)

  return `Dear ${customerName},

${thankYouIntro}
${preorderNotice}
${paymentSection}

---
Order Summary:
- Order ID: ${order.id}
- Order Date: ${orderDate}
- Order Status: ${orderStatusLabel(order)}

Shipping:
${shippingSummary}

Order Items:
${itemsBlock}

Financial Summary:
${financialBlock}
---

If you have any questions, simply reply to this email or contact us at info@selpic.com.au.`
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Main HTML content only; signature & confidentiality are added by emailService (transactional branding). */
export function buildOrderConfirmationEmailHtml(order: OrderRecord, promoOffer?: string | null): string {
  const { mix } = classifyOrderCatalogMix(order.items)
  const thankYouIntro = escHtml(buildOrderConfirmationThankYouIntro(mix))
  const paymentSectionHtml = buildPaymentSectionHtml(order)
  const customerName = escHtml(resolveOrderCustomerGreetingName(order.customer))
  const orderDate = escHtml(
    new Date(order.createdAtIso).toLocaleDateString('en-AU', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    })
  )
  const statusLabel = escHtml(orderStatusLabel(order))

  const itemsHtml = order.items
    .map((item, index) => {
      const { baseUnit, surchargeUnit } = getOrderItemLineMoney(item)
      const qty = item.quantity
      const baseTotal = baseUnit * qty
      const optionsTotal = surchargeUnit * qty
      const label = optionsTotal > 0.001 ? getCustomizationSurchargeLabel(item.customizations, { size: item.size }) : ''
      let block = `<tr><td style="padding:6px 0;border-bottom:1px solid #eee;"><strong>${index + 1}.</strong> ${escHtml(item.name)} <span style="color:#555;">× ${qty}</span> — <strong>${formatMoney(baseTotal)}</strong>`
      const preorderNote = formatOrderItemPreorderNote(item)
      if (preorderNote) {
        block += `<br/><span style="font-size:12px;color:#92400e;">${escHtml(preorderNote)}</span>`
      }
      const persLines = getOrderItemCustomizationDisplayLines(item.customizations, 'customer')
      if (persLines.length) {
        block += `<br/><span style="font-size:12px;color:#666;">${persLines
          .map((l) => `${escHtml(l.label)}: ${escHtml(l.value)}`)
          .join('<br/>')}</span>`
      }
      if (optionsTotal > 0.001) {
        block += `<br/><span style="font-size:12px;color:#666;">+ ${escHtml(label)} ${formatMoney(optionsTotal)}</span>`
      }
      block += '</td></tr>'
      return block
    })
    .join('')

  let financialRows = `
    <tr><td style="padding:4px 0;">Subtotal (GST incl.):</td><td style="padding:4px 0;text-align:right;"><strong>${formatMoney(order.subtotal)}</strong></td></tr>
    <tr><td style="padding:4px 0;">Shipping:</td><td style="padding:4px 0;text-align:right;"><strong>${formatMoney(order.shippingPrice)}</strong></td></tr>`
  if (order.discount && order.discount > 0) {
    const discountLabel = escHtml(
      order.promoCode ? formatPromoDiscountCaption(order.promoCode, promoOffer) : 'Discount'
    )
    financialRows += `<tr><td style="padding:4px 0;">${discountLabel}:</td><td style="padding:4px 0;text-align:right;color:#15803d;">-${formatMoney(order.discount)}</td></tr>`
  }
  if (order.paymentFee && order.paymentFee > 0) {
    financialRows += `<tr><td style="padding:4px 0;">Payment fee:</td><td style="padding:4px 0;text-align:right;"><strong>${formatMoney(order.paymentFee)}</strong></td></tr>`
  }
  financialRows += `<tr><td style="padding:8px 0 0;border-top:1px solid #ddd;"><strong>Total Amount:</strong></td><td style="padding:8px 0 0;border-top:1px solid #ddd;text-align:right;"><strong>${formatMoney(order.total)}</strong></td></tr>`

  const shippingLinesHtml = formatOrderShippingSummaryLines(order)
    .map((line) => `<li>${escHtml(line)}</li>`)
    .join('')

  const preorderNoticeHtml = orderIncludesPreorder(order)
    ? `<p style="margin:0 0 12px;padding:10px 12px;background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;color:#92400e;"><strong>Pre-order</strong><br/>${escHtml(MARKET_S_PREORDER_ORDER_EMAIL_NOTICE)}</p>`
    : ''

  return `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.55;color:#111;max-width:600px;margin:0 auto;padding:16px;">
  <p style="margin:0 0 12px;">Dear ${customerName},</p>
  <p style="margin:0 0 12px;">${thankYouIntro}</p>
  ${preorderNoticeHtml}
  ${paymentSectionHtml}
  <hr style="border:none;border-top:1px solid #ddd;margin:20px 0;" />
  <p style="margin:0 0 8px;"><strong>Order Summary:</strong></p>
  <ul style="margin:0 0 16px;padding-left:20px;">
    <li>Order ID: ${escHtml(order.id)}</li>
    <li>Order Date: ${orderDate}</li>
    <li>Order Status: ${statusLabel}</li>
  </ul>
  <p style="margin:0 0 8px;"><strong>Shipping:</strong></p>
  <ul style="margin:0 0 16px;padding-left:20px;">${shippingLinesHtml}</ul>
  <p style="margin:0 0 8px;"><strong>Order Items:</strong></p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">${itemsHtml}</table>
  <p style="margin:0 0 8px;"><strong>Financial Summary:</strong></p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">${financialRows}</table>
  <hr style="border:none;border-top:1px solid #ddd;margin:20px 0;" />
  <p style="margin:0;">If you have any questions, simply reply to this email or contact us at <a href="mailto:info@selpic.com.au" style="color:#4f46e5;">info@selpic.com.au</a>.</p>
</div>`
}
