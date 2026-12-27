import { NextResponse } from 'next/server'
import { SAFE_API_ERROR_MESSAGE, logAndSafeMessage } from '@/lib/api/safeError'
import { getSupabaseSessionUser } from '@/lib/supabase/requireSupabaseAdmin'
import { allowRateLimit } from '@/lib/server/simpleRateLimit'
import { getRequestClientIp } from '@/lib/server/requestIp'
import { loadLedgerOrder } from '@/lib/server/loadLedgerOrder'
import {
  insertPendingProductReview,
  readOrderProductReviews,
} from '@/lib/server/productReviewsStore'
import {
  defaultReviewDisplayName,
  normalizeReviewEmail,
  orderCanLeaveReview,
  orderContainsProduct,
  parseReviewRating,
  sanitizeReviewComment,
  sanitizeReviewDisplayName,
} from '@/lib/productReviews'
import {
  checkoutRequestOriginAllowed,
  isValidCheckoutEmail,
} from '@/lib/orders/storefrontCheckoutIdentity'

type Ctx = { params: Promise<{ orderId: string }> }

const WINDOW_MS = 10 * 60 * 1000
const MAX_WRITES = 12

async function resolveReviewEmail(req: Request, bodyEmail?: unknown): Promise<string> {
  const sessionUser = await getSupabaseSessionUser()
  if (sessionUser?.email) return normalizeReviewEmail(sessionUser.email)
  if (typeof bodyEmail === 'string') return normalizeReviewEmail(bodyEmail)
  const url = new URL(req.url)
  return normalizeReviewEmail(url.searchParams.get('email'))
}

function emailsMatch(orderEmail: unknown, provided: string): boolean {
  return Boolean(provided) && normalizeReviewEmail(orderEmail) === provided
}

/** Customer: reviews already left for this order. */
export async function GET(req: Request, ctx: Ctx) {
  const { orderId: raw } = await ctx.params
  const orderId = String(raw || '').trim()
  if (!orderId) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 })
  }

  try {
    const email = await resolveReviewEmail(req)
    if (!email || !isValidCheckoutEmail(email)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const order = await loadLedgerOrder(orderId)
    if (!order || !emailsMatch(order.customer?.email, email)) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    const { available, reviews } = await readOrderProductReviews(orderId)
    return NextResponse.json({
      available,
      canReview: orderCanLeaveReview(order),
      reviews: reviews
        .filter((row) => row.customerEmail === email)
        .map((row) => ({
          productId: row.productId,
          rating: row.rating,
          comment: row.comment,
          displayName: row.displayName,
          status: row.status,
        })),
    })
  } catch (e) {
    logAndSafeMessage('orders/reviews GET', e)
    return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
  }
}

/** Customer: submit one pending review for a purchased product. */
export async function POST(req: Request, ctx: Ctx) {
  if (!checkoutRequestOriginAllowed(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const ip = getRequestClientIp(req)
  if (!allowRateLimit(`product-review:${ip}`, MAX_WRITES, WINDOW_MS)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  const { orderId: raw } = await ctx.params
  const orderId = String(raw || '').trim()
  if (!orderId) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 })
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      productId?: string
      rating?: unknown
      comment?: unknown
      displayName?: unknown
      email?: unknown
    }

    const email = await resolveReviewEmail(req, body.email)
    if (!email || !isValidCheckoutEmail(email)) {
      return NextResponse.json({ error: 'Please confirm the checkout email for this order.' }, { status: 401 })
    }

    const order = await loadLedgerOrder(orderId)
    if (!order || !emailsMatch(order.customer?.email, email)) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }
    if (!orderCanLeaveReview(order)) {
      return NextResponse.json(
        { error: 'You can leave a review after this order is collected or delivered.' },
        { status: 409 }
      )
    }

    const productId = String(body.productId || '').trim()
    if (!productId || !orderContainsProduct(order, productId)) {
      return NextResponse.json({ error: 'This product is not on the order.' }, { status: 400 })
    }

    const rating = parseReviewRating(body.rating)
    if (!rating) {
      return NextResponse.json({ error: 'Please choose a star rating from 1 to 5.' }, { status: 400 })
    }

    const displayName =
      sanitizeReviewDisplayName(body.displayName) || defaultReviewDisplayName(order.customer?.name)
    const comment = sanitizeReviewComment(body.comment)

    const inserted = await insertPendingProductReview({
      productId,
      orderId,
      customerEmail: email,
      displayName,
      rating,
      comment,
    })

    if (!inserted.ok && inserted.code === 'unavailable') {
      return NextResponse.json({ error: 'Reviews are temporarily unavailable.' }, { status: 503 })
    }
    if (!inserted.ok && inserted.code === 'duplicate') {
      return NextResponse.json({ error: 'You have already reviewed this product.' }, { status: 409 })
    }
    if (!inserted.ok) {
      return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
    }

    return NextResponse.json({
      ok: true,
      review: {
        productId: inserted.review.productId,
        rating: inserted.review.rating,
        comment: inserted.review.comment,
        displayName: inserted.review.displayName,
        status: inserted.review.status,
      },
    })
  } catch (e) {
    logAndSafeMessage('orders/reviews POST', e)
    return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
  }
}
