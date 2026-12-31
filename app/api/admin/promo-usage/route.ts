import { NextResponse } from 'next/server'
import { requireAdminAnyPermission } from '@/lib/supabase/requireAdminPermission'
import { readPromoUsageCountsFromLedger } from '@/lib/server/promoUsageLedger'

/** Admin: promo code use counts from the order ledger (same source checkout enforces). */
export async function GET() {
  const gate = await requireAdminAnyPermission(['admin:manage', 'content:read', 'content:write', 'orders:read'])
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }
  const counts = await readPromoUsageCountsFromLedger()
  if (!counts) {
    return NextResponse.json({ error: 'Promo usage counts are unavailable.' }, { status: 503 })
  }
  return NextResponse.json({ counts }, { headers: { 'Cache-Control': 'no-store' } })
}
