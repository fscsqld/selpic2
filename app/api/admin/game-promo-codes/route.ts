import { NextResponse } from 'next/server'

import { isGameLevel5PromoCode, normalizeGamePromoCode } from '@/lib/gamePromoCheckout'
import {
  gamePromoMissingRevokedColumn,
  normalizeGamePromoAdminQuery,
} from '@/lib/gamePromoAdminList'
import { readPromoUsageCountsFromLedger } from '@/lib/server/promoUsageLedger'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import {
  adminPermissionDeniedOkEnvelope,
  requireAdminAnyPermission,
  requireAdminPermission,
} from '@/lib/supabase/requireAdminPermission'

const SQL_HINT = 'Run docs/game-promo-codes-supabase.sql in the Supabase SQL editor.'

type GamePromoDbRow = {
  id?: string
  code?: string
  source?: string
  score?: number | null
  level?: number | null
  client_ip?: string | null
  created_at?: string
  user_id?: string | null
  revoked_at?: string | null
}

function missingTable(message: string): boolean {
  return message.includes('does not exist') || message.includes('schema cache')
}

export async function GET(req: Request) {
  const gate = await requireAdminAnyPermission(['content:read', 'analytics:read'])
  const denied = adminPermissionDeniedOkEnvelope(gate)
  if (denied) return denied

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
  }

  const url = new URL(req.url)
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') || 200)))
  const query = normalizeGamePromoAdminQuery(url.searchParams.get('q'))

  try {
    const admin = getSupabaseAdmin()
    const run = async (withRevokedFilter: boolean) => {
      let builder = admin
        .from('game_promo_registrations')
        .select(
          withRevokedFilter
            ? 'id,code,source,score,level,client_ip,created_at,user_id,revoked_at'
            : 'id,code,source,score,level,client_ip,created_at,user_id'
        )
        .order('created_at', { ascending: false })
        .limit(limit)
      if (withRevokedFilter) builder = builder.is('revoked_at', null)
      if (query) builder = builder.ilike('code', `%${query}%`)
      return builder
    }

    let result = await run(true)
    if (result.error && gamePromoMissingRevokedColumn(result.error.message)) {
      result = await run(false)
    }

    if (result.error) {
      const msg = result.error.message || ''
      if (missingTable(msg)) {
        return NextResponse.json({ ok: false, error: 'TABLE_MISSING', details: SQL_HINT }, { status: 503 })
      }
      return NextResponse.json(
        { ok: false, error: 'SUPABASE_QUERY_FAILED', details: msg },
        { status: 500 }
      )
    }

    const usage = await readPromoUsageCountsFromLedger()
    const rows = ((result.data || []) as GamePromoDbRow[]).map((row) => {
      const code = String(row.code || '').trim().toUpperCase()
      const usageCount = usage ? Number(usage[code] || 0) : 0
      return {
        id: row.id,
        code,
        source: row.source,
        score: row.score ?? null,
        level: row.level ?? null,
        created_at: row.created_at,
        signedIn: Boolean(row.user_id),
        usageCount,
        usageKnown: Boolean(usage),
      }
    })

    return NextResponse.json({ ok: true, rows, usageKnown: Boolean(usage) })
  } catch (e) {
    console.error('[admin/game-promo-codes]', e)
    return NextResponse.json({ ok: false, error: 'UNKNOWN' }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  const gate = await requireAdminPermission('content:write')
  const denied = adminPermissionDeniedOkEnvelope(gate)
  if (denied) return denied

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'INVALID_JSON' }, { status: 400 })
  }

  const code = normalizeGamePromoCode(
    typeof body === 'object' && body !== null && 'code' in body ? (body as { code?: unknown }).code : ''
  )
  if (!isGameLevel5PromoCode(code)) {
    return NextResponse.json({ ok: false, error: 'INVALID_CODE' }, { status: 400 })
  }

  try {
    const usage = await readPromoUsageCountsFromLedger()
    if (!usage) {
      return NextResponse.json(
        { ok: false, error: 'USAGE_UNAVAILABLE', details: 'Could not confirm whether this code was used on an order.' },
        { status: 503 }
      )
    }
    if ((usage[code] || 0) > 0) {
      return NextResponse.json(
        { ok: false, error: 'CODE_ALREADY_USED', details: 'Used reward codes cannot be deleted.' },
        { status: 409 }
      )
    }

    const admin = getSupabaseAdmin()
    let existing = await admin
      .from('game_promo_registrations')
      .select('id,code,revoked_at')
      .ilike('code', code)
      .maybeSingle()

    if (existing.error && gamePromoMissingRevokedColumn(existing.error.message)) {
      return NextResponse.json(
        { ok: false, error: 'REVOKE_COLUMN_MISSING', details: SQL_HINT },
        { status: 503 }
      )
    }
    if (existing.error) {
      const msg = existing.error.message || ''
      if (missingTable(msg)) {
        return NextResponse.json({ ok: false, error: 'TABLE_MISSING', details: SQL_HINT }, { status: 503 })
      }
      return NextResponse.json(
        { ok: false, error: 'SUPABASE_QUERY_FAILED', details: msg },
        { status: 500 }
      )
    }
    if (!existing.data?.id) {
      return NextResponse.json({ ok: false, error: 'NOT_FOUND' }, { status: 404 })
    }
    if (existing.data.revoked_at) {
      return NextResponse.json({ ok: true, alreadyRevoked: true, code })
    }

    const revokedAt = new Date().toISOString()
    const updated = await admin
      .from('game_promo_registrations')
      .update({ revoked_at: revokedAt })
      .eq('id', existing.data.id)
      .is('revoked_at', null)
      .select('id,code')
      .maybeSingle()

    if (updated.error) {
      return NextResponse.json(
        { ok: false, error: 'SUPABASE_UPDATE_FAILED', details: updated.error.message },
        { status: 500 }
      )
    }

    return NextResponse.json({ ok: true, code, revokedAt })
  } catch (e) {
    console.error('[admin/game-promo-codes] delete', e)
    return NextResponse.json({ ok: false, error: 'UNKNOWN' }, { status: 500 })
  }
}
