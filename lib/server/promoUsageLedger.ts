import 'server-only'

import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { countPromoUsageByCode } from '@/lib/checkout/promoCheckoutDiscount'

const PAGE_SIZE = 1000
const MAX_PAGES = 20

type UsageRow = { promoCode?: string | null; status?: string | null }

/**
 * Promo uses across the whole order ledger, keyed by uppercased code.
 * Returns null when the ledger cannot be read completely, so callers can fail open.
 */
export async function readPromoUsageCountsFromLedger(): Promise<Record<string, number> | null> {
  if (!isSupabaseConfigured()) return null
  try {
    const sb = getSupabaseAdmin()
    const rows: UsageRow[] = []
    for (let page = 0; page < MAX_PAGES; page++) {
      const from = page * PAGE_SIZE
      const { data, error } = await sb
        .from('orders')
        .select('promoCode:payload->>promoCode,status:payload->>status')
        .not('payload->>promoCode', 'is', null)
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1)
      if (error || !Array.isArray(data)) return null
      rows.push(...(data as unknown as UsageRow[]))
      if (data.length < PAGE_SIZE) return countPromoUsageByCode(rows)
    }
    return null
  } catch {
    return null
  }
}
