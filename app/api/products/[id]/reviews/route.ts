import { NextResponse } from 'next/server'
import { SAFE_API_ERROR_MESSAGE, logAndSafeMessage } from '@/lib/api/safeError'
import { normalizeProductLikeId } from '@/lib/productLikes'
import { readPublishedProductReviews } from '@/lib/server/productReviewsStore'

type Ctx = { params: Promise<{ id: string }> }

/** Public: published reviews for one product detail page. */
export async function GET(_req: Request, ctx: Ctx) {
  const { id: raw } = await ctx.params
  const productId = normalizeProductLikeId(raw)
  if (!productId) {
    return NextResponse.json({ error: 'Invalid product id' }, { status: 400 })
  }

  try {
    const { available, summary } = await readPublishedProductReviews(productId)
    return NextResponse.json(
      {
        productId,
        available,
        average: summary.average,
        count: summary.count,
        reviews: summary.reviews,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (e) {
    logAndSafeMessage('products/reviews GET', e)
    return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
  }
}
