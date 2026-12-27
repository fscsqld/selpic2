import { NextResponse } from 'next/server'
import { SAFE_API_ERROR_MESSAGE, logAndSafeMessage } from '@/lib/api/safeError'
import { requireAdminAnyPermission } from '@/lib/supabase/requireAdminPermission'
import { isProductReviewStatus } from '@/lib/productReviews'
import { listAdminProductReviews } from '@/lib/server/productReviewsStore'

/** Admin: list customer reviews for moderation. */
export async function GET(req: Request) {
  const gate = await requireAdminAnyPermission(['community:moderate', 'community:read', 'products:read'])
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }

  const statusRaw = new URL(req.url).searchParams.get('status') || 'pending'
  const status = statusRaw === 'all' || isProductReviewStatus(statusRaw) ? statusRaw : 'pending'

  try {
    const { available, reviews } = await listAdminProductReviews(status)
    return NextResponse.json({ available, reviews })
  } catch (e) {
    logAndSafeMessage('admin/reviews GET', e)
    return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
  }
}
