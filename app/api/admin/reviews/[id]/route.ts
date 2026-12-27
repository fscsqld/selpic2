import { NextResponse } from 'next/server'
import { SAFE_API_ERROR_MESSAGE, logAndSafeMessage } from '@/lib/api/safeError'
import { requireAdminAnyPermission } from '@/lib/supabase/requireAdminPermission'
import { isProductReviewStatus } from '@/lib/productReviews'
import { updateProductReviewStatus } from '@/lib/server/productReviewsStore'

type Ctx = { params: Promise<{ id: string }> }

/** Admin: publish or hide a customer review. */
export async function PATCH(req: Request, ctx: Ctx) {
  const gate = await requireAdminAnyPermission(['community:moderate', 'products:write'])
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }

  const { id: raw } = await ctx.params
  const id = String(raw || '').trim()
  if (!id) {
    return NextResponse.json({ error: 'Review not found' }, { status: 404 })
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { status?: unknown }
    if (!isProductReviewStatus(body.status) || body.status === 'pending') {
      return NextResponse.json({ error: 'Status must be published or hidden.' }, { status: 400 })
    }

    const review = await updateProductReviewStatus(id, body.status)
    if (!review) {
      return NextResponse.json({ error: 'Review not found' }, { status: 404 })
    }
    return NextResponse.json({ review })
  } catch (e) {
    logAndSafeMessage('admin/reviews PATCH', e)
    return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
  }
}
