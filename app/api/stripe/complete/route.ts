import { after, NextResponse } from 'next/server'
import { persistVerifiedStripeSession } from '@/lib/orders/stripePaidOrder'
import { sendStripeCheckoutEmailsAction } from '@/app/actions/emails'
import { toCustomerStorefrontOrder } from '@/lib/orders/customerOrderPayload'
import { SAFE_API_ERROR_MESSAGE, logAndSafeMessage } from '@/lib/api/safeError'

/**
 * Called from /success after returning from Stripe Checkout.
 * Verifies payment with Stripe, persists order to Supabase (idempotent by session id).
 * Customer confirmation/receipt is scheduled in `after()` and also retried from /success;
 * sendStripeCheckoutEmailsAction skips mail that is already marked sent.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { session_id?: string } | null
    const session_id = body?.session_id?.trim()
    if (!session_id) {
      return NextResponse.json({ error: 'Missing session_id' }, { status: 400 })
    }

    const result = await persistVerifiedStripeSession(session_id)
    if (!result.ok) {
      logAndSafeMessage('stripe/complete persist', result.error)
      const status =
        result.status >= 400 && result.status < 600 ? result.status : 500
      return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status })
    }

    after(async () => {
      try {
        const emailResult = await sendStripeCheckoutEmailsAction(session_id)
        if (!emailResult.ok) {
          console.warn('[stripe/complete] customer email failed:', emailResult.error)
        }
      } catch (err) {
        console.warn(
          '[stripe/complete] customer email threw:',
          err instanceof Error ? err.message : err
        )
      }
    })

    return NextResponse.json({ ok: true, order: toCustomerStorefrontOrder(result.order) })
  } catch (e) {
    logAndSafeMessage('stripe/complete', e)
    return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
  }
}
