import 'server-only'

import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { normalizeLedgerOrder } from '@/lib/orders/stripePaidOrder'
import type { OrderRecord } from '@/lib/store'

export async function loadLedgerOrder(orderId: string): Promise<OrderRecord | null> {
  const id = String(orderId || '').trim()
  if (!id || !isSupabaseConfigured()) return null
  const sb = getSupabaseAdmin()
  const { data, error } = await sb.from('orders').select('payload').eq('id', id).maybeSingle()
  if (error) throw error
  return data?.payload ? normalizeLedgerOrder(data.payload as OrderRecord) : null
}
