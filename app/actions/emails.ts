'use server'

import { headers } from 'next/headers'
import { requireSupabaseAdminUser } from '@/lib/supabase/requireSupabaseAdmin'
import { requireAdminPermission } from '@/lib/supabase/requireAdminPermission'
import { sendEmailViaResendServer, type ResendAttachmentInput } from '@/lib/email/resendServer'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { normalizeLedgerOrder } from '@/lib/orders/stripePaidOrder'
import { buildOrdersTableUpdate } from '@/lib/orders/orderDbColumns'
import type { OrderRecord } from '@/lib/store'
import {
  buildOrderConfirmationEmailHtml,
  buildOrderConfirmationEmailSubject,
} from '@/lib/orderConfirmationEmail'
import {
  buildDepositConfirmedEmailHtml,
  buildDepositConfirmedEmailSubject,
} from '@/lib/depositConfirmedEmail'
import { buildSimpleReceiptEmailHtml, buildSimpleReceiptSubject } from '@/lib/email/simpleReceiptEmail'
import { buildOrderReceiptPdfBase64 } from '@/lib/pdf/serverReceiptPdf'
import { readCmsCheckoutPricingConfig } from '@/lib/server/cmsCheckoutPricingConfig'
import {
  productNameMapFromOrderItems,
  resolvePromoOfferFromCodes,
} from '@/lib/checkout/promoCheckoutDiscount'
import { shouldSendCustomerOrderEmail } from '@/lib/orders/customerOrderEmailPolicy'
import {
  stripeCheckoutConfirmationSent,
  stripeCheckoutEmailAutoSendSkipReason,
  stripeCheckoutEmailsComplete,
  stripeCheckoutReceiptSent,
} from '@/lib/orders/stripeCheckoutEmailState'
import { sendShippingNotificationEmailForOrder } from '@/lib/server/shippingNotificationEmail'
import {
  applyNewPreorderShipsFromToItems,
  buildPreorderDelayEmailHtml,
  buildPreorderDelayEmailSubject,
  getEarliestPreorderShipsFrom,
} from '@/lib/orderPreorderFulfillment'
import { orderIncludesPreorder } from '@/lib/marketSPreorder'

const GUEST_WINDOW_MS = 60 * 60 * 1000
const GUEST_MAX_PER_WINDOW = 30
const guestHits = new Map<string, { count: number; windowStart: number }>()

function guestRateAllowed(ip: string): boolean {
  const now = Date.now()
  const e = guestHits.get(ip)
  if (!e || now - e.windowStart > GUEST_WINDOW_MS) {
    guestHits.set(ip, { count: 1, windowStart: now })
    return true
  }
  if (e.count >= GUEST_MAX_PER_WINDOW) return false
  e.count++
  return true
}

async function clientIp(): Promise<string> {
  const h = await headers()
  const xff = h.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  return 'unknown'
}

async function promoOfferForOrder(order: OrderRecord): Promise<string | null> {
  if (!order.promoCode) return null
  try {
    const cms = await readCmsCheckoutPricingConfig()
    return resolvePromoOfferFromCodes(
      order.promoCode,
      cms.promoCodes,
      productNameMapFromOrderItems(order.items)
    )
  } catch {
    return null
  }
}

function receiptPdfAttachment(order: OrderRecord, promoOffer?: string | null): ResendAttachmentInput | null {
  try {
    const content = buildOrderReceiptPdfBase64(order, promoOffer)
    if (!content) return null
    return {
      filename: `Receipt-${order.id}.pdf`,
      content,
      contentType: 'application/pdf',
    }
  } catch (e) {
    console.error('[receiptPdfAttachment]', e)
    return null
  }
}

async function markConfirmationSentInLedger(orderId: string): Promise<void> {
  if (!isSupabaseConfigured()) return
  try {
    const sb = getSupabaseAdmin()
    const { data, error } = await sb.from('orders').select('payload').eq('id', orderId).maybeSingle()
    if (error || !data?.payload) return
    const current = normalizeLedgerOrder(data.payload as OrderRecord)
    const now = new Date().toISOString()
    const next: OrderRecord = {
      ...current,
      emailConfirmation: {
        sent: true,
        sentAt: now,
        status: 'sent',
        attempts: (current.emailConfirmation?.attempts || 0) + 1,
        lastAttempt: now,
      },
    }
    const { error: upErr } = await sb.from('orders').update(buildOrdersTableUpdate(next)).eq('id', orderId)
    if (upErr) {
      console.warn('[emails] markConfirmationSentInLedger failed:', upErr.message)
    }
  } catch (e) {
    console.warn('[emails] markConfirmationSentInLedger error:', e)
  }
}

async function markReceiptSentInLedger(orderId: string): Promise<void> {
  if (!isSupabaseConfigured()) return
  try {
    const sb = getSupabaseAdmin()
    const { data, error } = await sb.from('orders').select('payload').eq('id', orderId).maybeSingle()
    if (error || !data?.payload) return
    const current = normalizeLedgerOrder(data.payload as OrderRecord)
    const now = new Date().toISOString()
    const next: OrderRecord = {
      ...current,
      receiptEmail: {
        sent: true,
        sentAt: now,
      },
    }
    const { error: upErr } = await sb.from('orders').update(buildOrdersTableUpdate(next)).eq('id', orderId)
    if (upErr) {
      console.warn('[emails] markReceiptSentInLedger failed:', upErr.message)
    }
  } catch (e) {
    console.warn('[emails] markReceiptSentInLedger error:', e)
  }
}

async function loadOrderByStripeSessionId(stripeSessionId: string): Promise<OrderRecord | null> {
  const sb = getSupabaseAdmin()
  const { data, error } = await sb
    .from('orders')
    .select('payload')
    .eq('stripe_checkout_session_id', stripeSessionId)
    .maybeSingle()
  if (error) {
    console.error('[sendStripeCheckoutEmailsAction]', error.message)
    return null
  }
  return data?.payload ? normalizeLedgerOrder(data.payload as OrderRecord) : null
}

async function claimStripeCheckoutEmailSend(order: OrderRecord): Promise<OrderRecord | null> {
  const sb = getSupabaseAdmin()
  const latest = (await loadOrderByStripeSessionId(String(order.stripeCheckoutSessionId || ''))) || order
  if (stripeCheckoutEmailAutoSendSkipReason(latest)) return null

  const claimedAt = new Date().toISOString()
  const claimed: OrderRecord = { ...latest, checkoutEmailClaimedAt: claimedAt }
  let query = sb.from('orders').update(buildOrdersTableUpdate(claimed)).eq('id', latest.id)
  const previousClaim = String(latest.checkoutEmailClaimedAt || '').trim()
  if (previousClaim) {
    query = query.contains('payload', { checkoutEmailClaimedAt: previousClaim })
  } else {
    query = query.filter('payload->>checkoutEmailClaimedAt', 'is', null)
  }
  const { data, error } = await query.select('payload').maybeSingle()
  if (error) {
    console.warn('[emails] checkout email claim failed:', error.message)
    return null
  }
  if (!data?.payload) return null
  const next = normalizeLedgerOrder(data.payload as OrderRecord)
  if (next.checkoutEmailClaimedAt !== claimedAt) return null

  const confirmed = await loadOrderByStripeSessionId(String(latest.stripeCheckoutSessionId || ''))
  if (!confirmed || confirmed.checkoutEmailClaimedAt !== claimedAt) return null
  return confirmed
}

async function waitForStripeCheckoutEmailSettlement(
  stripeSessionId: string
): Promise<'complete' | 'retry' | 'claimed'> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 400))
    const latest = await loadOrderByStripeSessionId(stripeSessionId)
    if (!latest) continue
    const skip = stripeCheckoutEmailAutoSendSkipReason(latest)
    if (skip === 'complete') return 'complete'
    if (!skip) return 'retry'
  }
  const latest = await loadOrderByStripeSessionId(stripeSessionId)
  if (latest && stripeCheckoutEmailsComplete(latest)) return 'complete'
  if (latest && !stripeCheckoutEmailAutoSendSkipReason(latest)) return 'retry'
  return 'claimed'
}

async function clearStripeCheckoutEmailClaim(orderId: string): Promise<void> {
  try {
    const sb = getSupabaseAdmin()
    const { data, error } = await sb.from('orders').select('payload').eq('id', orderId).maybeSingle()
    if (error || !data?.payload) return
    const current = normalizeLedgerOrder(data.payload as OrderRecord)
    if (!current.checkoutEmailClaimedAt) return
    const next: OrderRecord = { ...current }
    delete next.checkoutEmailClaimedAt
    const { error: upErr } = await sb.from('orders').update(buildOrdersTableUpdate(next)).eq('id', orderId)
    if (upErr) {
      console.warn('[emails] clear checkout email claim failed:', upErr.message)
    }
  } catch (e) {
    console.warn('[emails] clear checkout email claim error:', e)
  }
}

function parseOrderRecordJson(json: string): OrderRecord | null {
  try {
    const o = JSON.parse(json) as unknown
    if (typeof o !== 'object' || o === null || Array.isArray(o)) return null
    const r = o as Record<string, unknown>
    if (typeof r.id !== 'string' || typeof r.total !== 'number') return null
    const c = r.customer as Record<string, unknown> | undefined
    if (!c || typeof c.email !== 'string' || !String(c.email).includes('@')) return null
    if (!Array.isArray(r.items)) return null
    return o as OrderRecord
  } catch {
    return null
  }
}

async function loadOrderFromSupabaseById(orderId: string): Promise<OrderRecord | null> {
  if (!isSupabaseConfigured()) return null
  const sb = getSupabaseAdmin()
  const { data, error } = await sb.from('orders').select('payload').eq('id', orderId.trim()).maybeSingle()
  if (error || !data?.payload) return null
  return normalizeLedgerOrder(data.payload as OrderRecord)
}

/**
 * Admin UI / messages: send arbitrary transactional content (already branded + tracked on client when applicable).
 */
export async function sendAdminComposeEmailAction(input: {
  to: string | string[]
  subject: string
  html: string
  attachments?: ResendAttachmentInput[]
  skipBranding?: boolean
  skipTracking?: boolean
  contactMessageId?: string
  bespokeRequestId?: string
  contentText?: string
  templateUsed?: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireSupabaseAdminUser()
  if (!admin) return { ok: false, error: 'UNAUTHORIZED' }

  if (input.contactMessageId?.trim()) {
    const gate = await requireAdminPermission('messages:write')
    if (!gate.ok) return { ok: false, error: gate.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN' }
  }
  if (input.bespokeRequestId?.trim()) {
    const gate = await requireAdminPermission('bespoke:write')
    if (!gate.ok) return { ok: false, error: gate.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN' }
  }

  const r = await sendEmailViaResendServer({
    to: input.to,
    subject: input.subject,
    html: input.html,
    attachments: input.attachments,
    skipBranding: input.skipBranding === true,
    skipTracking: input.skipTracking === true,
  })
  if (!r.ok) {
    console.error('[sendAdminComposeEmailAction]', r.logMessage)
    return { ok: false, error: 'SEND_FAILED' }
  }

  const toFirst = Array.isArray(input.to) ? (input.to[0] || '') : input.to
  const emailLogBase = {
    to_email: String(toFirst || '').trim(),
    subject: String(input.subject || '').trim(),
    content_text: typeof input.contentText === 'string' ? input.contentText : null,
    html: String(input.html || ''),
    sent_by: admin.id,
    status: 'sent',
    template_used: typeof input.templateUsed === 'string' ? input.templateUsed : null,
  }

  // Persist reply content for Customer Messages dashboard.
  if (isSupabaseConfigured() && input.contactMessageId?.trim()) {
    try {
      const sb = getSupabaseAdmin()
      const { error: logErr } = await sb.from('contact_message_emails').insert({
        contact_message_id: input.contactMessageId.trim(),
        ...emailLogBase,
      })
      if (logErr) {
        console.warn('[sendAdminComposeEmailAction] failed to log contact email:', logErr.message)
      }
    } catch (e) {
      console.warn('[sendAdminComposeEmailAction] contact log exception:', e)
    }
  }

  // Persist reply content for Bespoke Label Requests dashboard.
  if (isSupabaseConfigured() && input.bespokeRequestId?.trim()) {
    try {
      const sb = getSupabaseAdmin()
      const { error: logErr } = await sb.from('bespoke_request_emails').insert({
        bespoke_request_id: input.bespokeRequestId.trim(),
        ...emailLogBase,
      })
      if (logErr) {
        console.warn('[sendAdminComposeEmailAction] failed to log bespoke email:', logErr.message)
      }
    } catch (e) {
      console.warn('[sendAdminComposeEmailAction] bespoke log exception:', e)
    }
  }

  return { ok: true }
}

/** Newsletter / campaign sends from admin (server verifies admin once per batch). */
export async function sendNewsletterBulkAction(
  items: Array<{ to: string; subject: string; html: string }>
): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireSupabaseAdminUser()
  if (!admin) return { ok: false, error: 'UNAUTHORIZED' }
  if (!Array.isArray(items) || items.length === 0) return { ok: false, error: 'INVALID' }
  if (items.length > 2000) return { ok: false, error: 'TOO_MANY' }

  for (const it of items) {
    if (!it?.to || !it.subject || !it.html) continue
    const r = await sendEmailViaResendServer({ to: it.to, subject: it.subject, html: it.html })
    if (!r.ok) console.error('[sendNewsletterBulkAction]', it.to, r.logMessage)
  }
  return { ok: true }
}

/**
 * After Stripe Checkout: order row exists in Supabase. No admin session required.
 * Safe to call from webhook, /api/stripe/complete, and /success — already-sent mail is skipped.
 * Admin resend still uses sendAdminOrderEmailAction and is not skipped here.
 */
export async function sendStripeCheckoutEmailsAction(
  stripeSessionId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sid = stripeSessionId?.trim()
  if (!sid) return { ok: false, error: 'INVALID_SESSION' }
  if (!isSupabaseConfigured()) return { ok: false, error: 'NO_DATABASE' }

  const order = await loadOrderByStripeSessionId(sid)
  if (!order?.customer?.email) {
    console.error('[sendStripeCheckoutEmailsAction] order missing after complete')
    return { ok: false, error: 'ORDER_NOT_FOUND' }
  }
  if (!shouldSendCustomerOrderEmail(order)) {
    return { ok: true }
  }

  const skip = stripeCheckoutEmailAutoSendSkipReason(order)
  if (skip === 'complete') return { ok: true }
  if (skip === 'claimed') {
    const settled = await waitForStripeCheckoutEmailSettlement(sid)
    if (settled === 'complete') return { ok: true }
    if (settled === 'claimed') return { ok: false, error: 'CLAIM_PENDING' }
  }

  const claimed = await claimStripeCheckoutEmailSend(order)
  if (!claimed) {
    const latest = await loadOrderByStripeSessionId(sid)
    const latestSkip = latest ? stripeCheckoutEmailAutoSendSkipReason(latest) : null
    if (latestSkip === 'complete') return { ok: true }
    if (latestSkip === 'claimed') {
      const settled = await waitForStripeCheckoutEmailSettlement(sid)
      if (settled === 'complete') return { ok: true }
      return { ok: false, error: 'CLAIM_PENDING' }
    }
    return { ok: false, error: 'CLAIM_FAILED' }
  }

  const to = claimed.customer.email.trim()
  const promoOffer = await promoOfferForOrder(claimed)

  try {
    if (!stripeCheckoutConfirmationSent(claimed)) {
      const subj = buildOrderConfirmationEmailSubject(claimed.id)
      const html = buildOrderConfirmationEmailHtml(claimed, promoOffer)
      const c1 = await sendEmailViaResendServer({ to, subject: subj, html })
      if (!c1.ok) {
        console.error('[sendStripeCheckoutEmailsAction] confirmation', c1.logMessage)
        await clearStripeCheckoutEmailClaim(claimed.id)
        return { ok: false, error: 'SEND_FAILED' }
      }
      await markConfirmationSentInLedger(claimed.id)
    }

    if (!stripeCheckoutReceiptSent(claimed)) {
      const rHtml = buildSimpleReceiptEmailHtml(claimed)
      const rSub = buildSimpleReceiptSubject(claimed.id)
      const pdf = receiptPdfAttachment(claimed, promoOffer)
      const c2 = await sendEmailViaResendServer({
        to,
        subject: rSub,
        html: rHtml,
        ...(pdf ? { attachments: [pdf] } : {}),
      })
      if (!c2.ok) {
        console.error('[sendStripeCheckoutEmailsAction] receipt', c2.logMessage)
        /* non-fatal */
      } else {
        await markReceiptSentInLedger(claimed.id)
      }
    }
  } catch (e) {
    await clearStripeCheckoutEmailClaim(claimed.id)
    throw e
  }

  await clearStripeCheckoutEmailClaim(claimed.id)
  return { ok: true }
}

/**
 * Legacy / non-ledger checkout: rate-limited guest sends (no admin cookie).
 */
export async function sendGuestCheckoutEmailsAction(
  orderJson: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ip = await clientIp()
  if (!guestRateAllowed(ip)) {
    console.warn('[sendGuestCheckoutEmailsAction] rate limited', ip)
    return { ok: false, error: 'RATE_LIMIT' }
  }

  const parsed = parseOrderRecordJson(orderJson)
  if (!parsed?.id) return { ok: false, error: 'INVALID_ORDER' }

  const order = await loadOrderFromSupabaseById(parsed.id)
  if (!order?.customer?.email) return { ok: false, error: 'INVALID_ORDER' }
  const claimedEmail = String(parsed.customer?.email || '').trim().toLowerCase()
  const ledgerEmail = String(order.customer.email || '').trim().toLowerCase()
  if (!claimedEmail || claimedEmail !== ledgerEmail) return { ok: false, error: 'INVALID_ORDER' }
  if (!shouldSendCustomerOrderEmail(order)) return { ok: false, error: 'SKIPPED' }

  const to = order.customer.email.trim()
  const promoOffer = await promoOfferForOrder(order)
  const subj = buildOrderConfirmationEmailSubject(order.id)
  const html = buildOrderConfirmationEmailHtml(order, promoOffer)

  const c1 = await sendEmailViaResendServer({ to, subject: subj, html })
  if (!c1.ok) {
    console.error('[sendGuestCheckoutEmailsAction] confirmation', c1.logMessage)
    return { ok: false, error: 'SEND_FAILED' }
  }
  await markConfirmationSentInLedger(order.id)

  if (order.paymentMethod !== 'bank') {
    const rHtml = buildSimpleReceiptEmailHtml(order)
    const rSub = buildSimpleReceiptSubject(order.id)
    const pdf = receiptPdfAttachment(order, promoOffer)
    const c2 = await sendEmailViaResendServer({
      to,
      subject: rSub,
      html: rHtml,
      ...(pdf ? { attachments: [pdf] } : {}),
    })
    if (!c2.ok) {
      console.error('[sendGuestCheckoutEmailsAction] receipt', c2.logMessage)
    } else {
      await markReceiptSentInLedger(order.id)
    }
  }

  return { ok: true }
}

/**
 * Customer session: receipt email with HTML + PDF (same data as Stripe/guest server sends).
 * Rate-limited; used when the browser cannot run the admin html2pdf pipeline.
 */
export async function sendCustomerReceiptEmailAction(
  orderJson: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ip = await clientIp()
  if (!guestRateAllowed(ip)) {
    console.warn('[sendCustomerReceiptEmailAction] rate limited', ip)
    return { ok: false, error: 'RATE_LIMIT' }
  }

  const order = parseOrderRecordJson(orderJson)
  if (!order?.customer?.email) return { ok: false, error: 'INVALID_ORDER' }
  if (order.paymentMethod === 'bank') {
    return { ok: false, error: 'BANK_USE_ADMIN' }
  }

  const to = order.customer.email.trim()
  const promoOffer = await promoOfferForOrder(order)
  const pdf = receiptPdfAttachment(order, promoOffer)
  const r = await sendEmailViaResendServer({
    to,
    subject: buildSimpleReceiptSubject(order.id),
    html: buildSimpleReceiptEmailHtml(order),
    ...(pdf ? { attachments: [pdf] } : {}),
  })
  if (!r.ok) {
    console.error('[sendCustomerReceiptEmailAction]', r.logMessage)
    return { ok: false, error: 'SEND_FAILED' }
  }
  await markReceiptSentInLedger(order.id)
  return { ok: true }
}

/** Admin resend confirmation/receipt, or bank deposit-confirmed, for an order id. */
export async function sendAdminOrderEmailAction(input: {
  orderId: string
  kind: 'confirmation' | 'receipt' | 'both' | 'deposit_confirmed'
  /** When ledger row is missing/stale, use the admin UI order payload (same as shipping notify). */
  orderJson?: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireSupabaseAdminUser()
  if (!admin) return { ok: false, error: 'UNAUTHORIZED' }

  const orderFromInput = input.orderJson ? parseOrderRecordJson(input.orderJson) : null
  const order =
    orderFromInput && orderFromInput.id === input.orderId
      ? orderFromInput
      : await loadOrderFromSupabaseById(input.orderId)
  if (!order?.customer?.email) {
    console.error('[sendAdminOrderEmailAction] order not in ledger', input.orderId)
    return { ok: false, error: 'NOT_FOUND' }
  }

  if (!shouldSendCustomerOrderEmail(order)) {
    console.log('[sendAdminOrderEmailAction] skipped marketplace channel', order.id, order.platformSource)
    return { ok: false, error: 'MARKETPLACE_CHANNEL' }
  }

  const to = order.customer.email.trim()

  const promoOffer = await promoOfferForOrder(order)

  if (input.kind === 'deposit_confirmed') {
    const r = await sendEmailViaResendServer({
      to,
      subject: buildDepositConfirmedEmailSubject(order.id),
      html: buildDepositConfirmedEmailHtml(order, promoOffer),
    })
    if (!r.ok) {
      console.error('[sendAdminOrderEmailAction] deposit_confirmed', r.logMessage)
      return { ok: false, error: 'SEND_FAILED' }
    }
    return { ok: true }
  }

  if (input.kind === 'confirmation' || input.kind === 'both') {
    const r = await sendEmailViaResendServer({
      to,
      subject: buildOrderConfirmationEmailSubject(order.id),
      html: buildOrderConfirmationEmailHtml(order, promoOffer),
    })
    if (!r.ok) {
      console.error('[sendAdminOrderEmailAction] confirmation', r.logMessage)
      return { ok: false, error: 'SEND_FAILED' }
    }
    await markConfirmationSentInLedger(order.id)
  }

  if (input.kind === 'receipt' || input.kind === 'both') {
    const pdf = receiptPdfAttachment(order, promoOffer)
    const r = await sendEmailViaResendServer({
      to,
      subject: buildSimpleReceiptSubject(order.id),
      html: buildSimpleReceiptEmailHtml(order),
      ...(pdf ? { attachments: [pdf] } : {}),
    })
    if (!r.ok) {
      console.error('[sendAdminOrderEmailAction] receipt', r.logMessage)
      return { ok: false, error: 'SEND_FAILED' }
    }
    await markReceiptSentInLedger(order.id)
  }

  return { ok: true }
}

export async function sendAdminShippingNotificationEmailAction(input: {
  orderId: string
  orderJson?: string
  recipientEmail?: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireSupabaseAdminUser()
  if (!admin) return { ok: false, error: 'UNAUTHORIZED' }

  const orderFromInput = input.orderJson ? parseOrderRecordJson(input.orderJson) : null
  const order = orderFromInput && orderFromInput.id === input.orderId
    ? orderFromInput
    : await loadOrderFromSupabaseById(input.orderId)
  if (!order?.customer?.email) return { ok: false, error: 'NOT_FOUND' }
  if (!shouldSendCustomerOrderEmail(order)) {
    return { ok: false, error: 'MARKETPLACE_CHANNEL' }
  }
  const result = await sendShippingNotificationEmailForOrder(order, input.recipientEmail)
  return result.ok ? { ok: true } : result
}

/**
 * Market S pre-order delay: update frozen ships-from on pre-order lines, email customer, persist ledger.
 * Fail closed if order has no pre-order lines. Does not change payment or status.
 */
export async function sendAdminPreorderDelayEmailAction(input: {
  orderId: string
  newShipsFrom: string
  adminNote?: string
  orderJson?: string
}): Promise<{ ok: true; order: OrderRecord } | { ok: false; error: string }> {
  const perm = await requireAdminPermission('orders:write')
  if (!perm.ok) {
    return { ok: false, error: perm.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN' }
  }

  const orderFromInput = input.orderJson ? parseOrderRecordJson(input.orderJson) : null
  const order =
    orderFromInput && orderFromInput.id === input.orderId
      ? orderFromInput
      : await loadOrderFromSupabaseById(input.orderId)
  if (!order?.customer?.email) return { ok: false, error: 'NOT_FOUND' }
  if (!shouldSendCustomerOrderEmail(order)) {
    return { ok: false, error: 'MARKETPLACE_CHANNEL' }
  }
  if (!orderIncludesPreorder(order)) {
    return { ok: false, error: 'NOT_PREORDER' }
  }

  const day = String(input.newShipsFrom || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { ok: false, error: 'INVALID_DATE' }
  }

  const previousShipsFrom = getEarliestPreorderShipsFrom(order.items)
  let nextItems
  try {
    nextItems = applyNewPreorderShipsFromToItems(order.items, day)
  } catch {
    return { ok: false, error: 'INVALID_DATE' }
  }

  const now = new Date().toISOString()
  const updated: OrderRecord = {
    ...order,
    items: nextItems,
    hasPreorderItems: true,
    preorderDelayNotification: {
      sent: false,
      sentAt: order.preorderDelayNotification?.sentAt,
      attempts: (order.preorderDelayNotification?.attempts || 0) + 1,
      previousShipsFrom,
      newShipsFrom: day,
    },
  }

  const html = buildPreorderDelayEmailHtml({
    order: updated,
    previousShipsFrom,
    newShipsFrom: day,
    adminNote: input.adminNote,
  })
  const r = await sendEmailViaResendServer({
    to: order.customer.email.trim(),
    subject: buildPreorderDelayEmailSubject(order.id),
    html,
  })
  if (!r.ok) {
    console.error('[sendAdminPreorderDelayEmailAction]', r.logMessage)
    return { ok: false, error: 'SEND_FAILED' }
  }

  const saved: OrderRecord = {
    ...updated,
    preorderDelayNotification: {
      sent: true,
      sentAt: now,
      attempts: updated.preorderDelayNotification?.attempts || 1,
      previousShipsFrom,
      newShipsFrom: day,
    },
  }

  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin()
      const { error: upErr } = await sb
        .from('orders')
        .update(buildOrdersTableUpdate(saved))
        .eq('id', order.id)
      if (upErr) {
        console.warn('[sendAdminPreorderDelayEmailAction] ledger persist failed:', upErr.message)
      }
    } catch (e) {
      console.warn('[sendAdminPreorderDelayEmailAction] ledger persist error:', e)
    }
  }

  return { ok: true, order: saved }
}
