import 'server-only'

import { TRAFFIC_VISITOR_RE } from '@/lib/analytics/trafficMetrics'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'

export type InternalVisitorRecord = {
  visitorId: string
  note: string
  createdAt: string
  createdBy: string
}

function missingRelation(message: string): boolean {
  const msg = message.toLowerCase()
  return msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find')
}

export async function listInternalVisitorIds(): Promise<{
  ids: Set<string>
  records: InternalVisitorRecord[]
  tableReady: boolean
}> {
  if (!isSupabaseConfigured()) {
    return { ids: new Set(), records: [], tableReady: false }
  }

  const admin = getSupabaseAdmin()
  const { data, error } = await admin
    .from('traffic_internal_visitors')
    .select('visitor_id,note,created_at,created_by')
    .order('created_at', { ascending: false })
    .limit(500)

  if (error) {
    if (missingRelation(error.message || '')) {
      return { ids: new Set(), records: [], tableReady: false }
    }
    throw new Error(error.message || 'INTERNAL_LIST_FAILED')
  }

  const records: InternalVisitorRecord[] = []
  const ids = new Set<string>()
  for (const row of data || []) {
    const visitorId = typeof row.visitor_id === 'string' ? row.visitor_id.trim() : ''
    if (!TRAFFIC_VISITOR_RE.test(visitorId)) continue
    ids.add(visitorId)
    records.push({
      visitorId,
      note: typeof row.note === 'string' ? row.note : '',
      createdAt: typeof row.created_at === 'string' ? row.created_at : '',
      createdBy: typeof row.created_by === 'string' ? row.created_by : '',
    })
  }
  return { ids, records, tableReady: true }
}

export async function isMarkedInternalVisitor(visitorId: string): Promise<boolean> {
  if (!TRAFFIC_VISITOR_RE.test(visitorId) || !isSupabaseConfigured()) return false
  const admin = getSupabaseAdmin()
  const { data, error } = await admin
    .from('traffic_internal_visitors')
    .select('visitor_id')
    .eq('visitor_id', visitorId)
    .maybeSingle()
  if (error) {
    if (missingRelation(error.message || '')) return false
    console.error('[traffic] internal visitor lookup', error)
    return false
  }
  return Boolean(data?.visitor_id)
}

export async function markInternalVisitor(input: {
  visitorId: string
  note?: string
  createdBy?: string
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const visitorId = input.visitorId.trim()
  if (!TRAFFIC_VISITOR_RE.test(visitorId)) {
    return { ok: false, error: 'INVALID_VISITOR', status: 400 }
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'SUPABASE_NOT_CONFIGURED', status: 503 }
  }

  const admin = getSupabaseAdmin()
  const { error } = await admin.from('traffic_internal_visitors').upsert(
    {
      visitor_id: visitorId,
      note: (input.note || '').trim().slice(0, 200) || null,
      created_by: (input.createdBy || '').trim().slice(0, 120) || null,
    },
    { onConflict: 'visitor_id' }
  )

  if (error) {
    if (missingRelation(error.message || '')) {
      return {
        ok: false,
        error: 'TABLE_MISSING',
        status: 503,
      }
    }
    return { ok: false, error: 'SAVE_FAILED', status: 500 }
  }
  return { ok: true }
}

export async function unmarkInternalVisitor(
  visitorId: string
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const id = visitorId.trim()
  if (!TRAFFIC_VISITOR_RE.test(id)) {
    return { ok: false, error: 'INVALID_VISITOR', status: 400 }
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'SUPABASE_NOT_CONFIGURED', status: 503 }
  }

  const admin = getSupabaseAdmin()
  const { error } = await admin.from('traffic_internal_visitors').delete().eq('visitor_id', id)
  if (error) {
    if (missingRelation(error.message || '')) {
      return { ok: false, error: 'TABLE_MISSING', status: 503 }
    }
    return { ok: false, error: 'DELETE_FAILED', status: 500 }
  }
  return { ok: true }
}
