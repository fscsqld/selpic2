import { NextResponse } from 'next/server'
import type { OrderRecord } from '@/lib/store'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { SAFE_API_ERROR_MESSAGE, logAndSafeMessage } from '@/lib/api/safeError'
import { buildOrdersTableUpdate } from '@/lib/orders/orderDbColumns'
import { sanitizeStorefrontBankOrderDraft, type BankOrderDraft } from '@/lib/orders/sanitizeStorefrontBankOrderDraft'
import { resolveStorefrontCheckoutIdentity } from '@/lib/orders/requireStorefrontCheckoutSession'
import { notifyAdminsOfNewOrder } from '@/lib/server/adminInboundNotify'
import { incrementMarketSPreorderSoldFromOrder } from '@/lib/orders/incrementMarketSPreorderSold'
import { toCustomerStorefrontOrder } from '@/lib/orders/customerOrderPayload'

/**
 * Storefront bank-transfer checkout: catalog/total validation.
 * Signed-in members bind the session email. Guests use a validated form email.
 * Insert uses service_role after sanitize.
 */
export async function POST(req: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Order database not configured.' }, { status: 503 })
  }

  try {
    const body = await req.json().catch(() => ({}))
    const orderDraft = body?.orderDraft as BankOrderDraft | undefined
    if (!orderDraft || typeof orderDraft !== 'object') {
      return NextResponse.json({ error: 'Invalid order draft.' }, { status: 400 })
    }

    const sessionGate = await resolveStorefrontCheckoutIdentity(req, orderDraft.customer?.email)
    if (!sessionGate.ok) {
      return NextResponse.json({ error: sessionGate.error }, { status: sessionGate.status })
    }

    // Members: bind session email. Guests: bind the validated form email.
    const orderDraftBound: BankOrderDraft = {
      ...orderDraft,
      customer: {
        ...(orderDraft.customer || { name: '', phone: '' }),
        email: sessionGate.email,
      },
    }

    let sanitizedDraft: BankOrderDraft
    try {
      sanitizedDraft = await sanitizeStorefrontBankOrderDraft(orderDraftBound, sessionGate.email, {
        applyVip: sessionGate.applyVip,
      })
    } catch (validationError) {
      const message = validationError instanceof Error ? validationError.message : 'Invalid order.'
      return NextResponse.json({ error: message }, { status: 400 })
    }
    const id = `ORD-${Date.now().toString(36)}`
    const order: OrderRecord = {
      id,
      createdAtIso: new Date().toISOString(),
      ...sanitizedDraft,
      status: 'pending',
      paymentMethod: 'bank',
      paymentMethodName: sanitizedDraft.paymentMethodName || 'Bank Transfer',
      platformSource: 'website',
    }

    const sb = getSupabaseAdmin()
    const { error } = await sb.from('orders').insert({
      id: order.id,
      ...buildOrdersTableUpdate(order),
    })
    if (error) {
      throw new Error(error.message)
    }

    // Cap tracking — never roll back the order if catalog bump fails.
    try {
      await incrementMarketSPreorderSoldFromOrder(order)
    } catch (err) {
      console.warn(
        '[checkout-bank] preorder sold bump threw:',
        err instanceof Error ? err.message : err
      )
    }

    // Await Resend before responding — same as Contact/Bespoke.
    // `void notify` was dropped after the handler returned on serverless (ORD-mui1en1q).
    let adminNotifyOk = false
    let adminNotifyError: string | undefined
    try {
      const notifyResult = await notifyAdminsOfNewOrder(order)
      adminNotifyOk = Boolean(notifyResult?.ok)
      if (!notifyResult?.ok) {
        adminNotifyError = notifyResult?.logMessage || 'Admin notify failed'
        console.warn('[checkout-bank] admin notify failed:', adminNotifyError)
      }
    } catch (err) {
      adminNotifyError = err instanceof Error ? err.message : 'Admin notify failed'
      console.warn('[checkout-bank] admin notify threw:', adminNotifyError)
    }

    return NextResponse.json({
      success: true,
      order: toCustomerStorefrontOrder(order),
      adminNotifyOk,
      ...(adminNotifyError ? { adminNotifyError } : {}),
    })
  } catch (e) {
    logAndSafeMessage('orders/checkout-bank POST', e)
    return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
  }
}
