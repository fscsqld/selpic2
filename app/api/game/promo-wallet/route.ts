import { NextResponse } from 'next/server'

import { gamePromoMissingRevokedColumn } from '@/lib/gamePromoAdminList'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { getSupabaseSessionUser } from '@/lib/supabase/requireSupabaseAdmin'

export async function GET() {
  const user = await getSupabaseSessionUser()
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: 'SIGN_IN_REQUIRED' }, { status: 401 })
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, codes: [], skipped: 'supabase_not_configured' })
  }

  try {
    const admin = getSupabaseAdmin()
    const run = (withRevokedFilter: boolean) => {
      let builder = admin
        .from('game_promo_registrations')
        .select('code,source,score,level,created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20)
      if (withRevokedFilter) builder = builder.is('revoked_at', null)
      return builder
    }

    let result = await run(true)
    if (result.error && gamePromoMissingRevokedColumn(result.error.message)) {
      result = await run(false)
    }

    const { data, error } = result
    if (error) {
      const msg = error.message || ''
      if (msg.includes('user_id') || msg.includes('does not exist') || msg.includes('schema cache')) {
        return NextResponse.json({
          ok: true,
          codes: [],
          skipped: 'wallet_column_missing',
        })
      }
      console.error('[game/promo-wallet]', error)
      return NextResponse.json({ ok: false, error: 'QUERY_FAILED' }, { status: 500 })
    }

    const codes = (data || [])
      .filter((row) => row && typeof row.code === 'string')
      .map((row) => ({
        code: String(row.code).trim().toUpperCase(),
        source: typeof row.source === 'string' ? row.source : 'game_level_5',
        score: typeof row.score === 'number' ? row.score : undefined,
        level: typeof row.level === 'number' ? row.level : undefined,
        date: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
      }))

    return NextResponse.json({ ok: true, codes })
  } catch (e) {
    console.error('[game/promo-wallet]', e)
    return NextResponse.json({ ok: false, error: 'UNKNOWN' }, { status: 500 })
  }
}
