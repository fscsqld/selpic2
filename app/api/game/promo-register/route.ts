import { NextResponse } from 'next/server'

import { gamePromoMissingRevokedColumn } from '@/lib/gamePromoAdminList'
import { isGamePromoRevoked } from '@/lib/server/gamePromoActiveQuery'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { getSupabaseSessionUser } from '@/lib/supabase/requireSupabaseAdmin'

const CODE_RE = /^SELPIC-GAME-[A-Z0-9]{6}$/i

const RATE_WINDOW_MS = 60 * 60 * 1000 // 1 hour
const RATE_MAX = 40

type RateEntry = { count: number; windowStart: number }
const rateByIp = new Map<string, RateEntry>()

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return '0.0.0.0'
}

function allowRate(ip: string): boolean {
  const now = Date.now()
  const e = rateByIp.get(ip)
  if (!e) {
    rateByIp.set(ip, { count: 1, windowStart: now })
    return true
  }
  if (now - e.windowStart > RATE_WINDOW_MS) {
    rateByIp.set(ip, { count: 1, windowStart: now })
    return true
  }
  if (e.count >= RATE_MAX) return false
  e.count += 1
  return true
}

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req)
    if (!allowRate(ip)) {
      return NextResponse.json({ ok: false, error: 'RATE_LIMIT' }, { status: 429 })
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ ok: false, error: 'INVALID_JSON' }, { status: 400 })
    }

    const codeRaw = typeof body === 'object' && body !== null && 'code' in body ? String((body as { code?: unknown }).code || '') : ''
    const code = codeRaw.trim().toUpperCase()
    if (!CODE_RE.test(code)) {
      return NextResponse.json({ ok: false, error: 'INVALID_CODE' }, { status: 400 })
    }

    const source =
      typeof body === 'object' && body !== null && 'source' in body
        ? String((body as { source?: unknown }).source || 'game_level_5').slice(0, 64)
        : 'game_level_5'
    const score =
      typeof body === 'object' && body !== null && typeof (body as { score?: unknown }).score === 'number'
        ? Math.round((body as { score: number }).score)
        : null
    const level =
      typeof body === 'object' && body !== null && typeof (body as { level?: unknown }).level === 'number'
        ? Math.round((body as { level: number }).level)
        : null

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: true, skipped: 'supabase_not_configured' })
    }

    const admin = getSupabaseAdmin()
    const sessionUser = await getSupabaseSessionUser()
    const sessionUserId = sessionUser?.id || null
    const rewardSource = source || 'game_level_5'

    let existingCodeQuery = await admin
      .from('game_promo_registrations')
      .select('code,revoked_at,user_id')
      .ilike('code', code)
      .maybeSingle()
    if (existingCodeQuery.error && gamePromoMissingRevokedColumn(existingCodeQuery.error.message)) {
      existingCodeQuery = await admin
        .from('game_promo_registrations')
        .select('code,user_id')
        .ilike('code', code)
        .maybeSingle()
    }
    if (existingCodeQuery.data?.code && isGamePromoRevoked(existingCodeQuery.data)) {
      return NextResponse.json({ ok: false, error: 'REVOKED' }, { status: 410 })
    }

    if (sessionUserId) {
      let existingForUserQuery = admin
        .from('game_promo_registrations')
        .select('code,source')
        .eq('user_id', sessionUserId)
        .eq('source', 'game_level_5')
        .is('revoked_at', null)
        .limit(1)
        .maybeSingle()
      let existingForUser = await existingForUserQuery
      if (existingForUser.error && gamePromoMissingRevokedColumn(existingForUser.error.message)) {
        existingForUser = await admin
          .from('game_promo_registrations')
          .select('code,source')
          .eq('user_id', sessionUserId)
          .eq('source', 'game_level_5')
          .limit(1)
          .maybeSingle()
      }

      if (!existingForUser.error && existingForUser.data?.code) {
        return NextResponse.json({
          ok: true,
          duplicate: true,
          code: String(existingForUser.data.code).trim().toUpperCase(),
        })
      }
    }

    const insertRow: Record<string, unknown> = {
      code,
      source: rewardSource,
      score: score ?? null,
      level: level ?? null,
      client_ip: ip.slice(0, 64),
    }
    if (sessionUserId) insertRow.user_id = sessionUserId

    const { error } = await admin.from('game_promo_registrations').insert(insertRow)

    if (error) {
      const msg = error.message || ''
      if (msg.includes('user_id') && sessionUserId) {
        const retry = await admin.from('game_promo_registrations').insert({
          code,
          source: rewardSource,
          score: score ?? null,
          level: level ?? null,
          client_ip: ip.slice(0, 64),
        })
        if (!retry.error) return NextResponse.json({ ok: true })
        const retryMsg = retry.error.message || ''
        if (retryMsg.includes('duplicate') || retryMsg.includes('unique') || retry.error.code === '23505') {
          return NextResponse.json({ ok: true, duplicate: true, code })
        }
      }
      if (msg.includes('duplicate') || msg.includes('unique') || error.code === '23505') {
        let duplicateRow = await admin
          .from('game_promo_registrations')
          .select('code,revoked_at')
          .ilike('code', code)
          .maybeSingle()
        if (duplicateRow.error && gamePromoMissingRevokedColumn(duplicateRow.error.message)) {
          duplicateRow = await admin
            .from('game_promo_registrations')
            .select('code')
            .ilike('code', code)
            .maybeSingle()
        }
        if (duplicateRow.data?.code && isGamePromoRevoked(duplicateRow.data)) {
          return NextResponse.json({ ok: false, error: 'REVOKED' }, { status: 410 })
        }
        if (sessionUserId) {
          let ownedQuery = await admin
            .from('game_promo_registrations')
            .select('code')
            .eq('user_id', sessionUserId)
            .eq('source', 'game_level_5')
            .is('revoked_at', null)
            .limit(1)
            .maybeSingle()
          if (ownedQuery.error && gamePromoMissingRevokedColumn(ownedQuery.error.message)) {
            ownedQuery = await admin
              .from('game_promo_registrations')
              .select('code')
              .eq('user_id', sessionUserId)
              .eq('source', 'game_level_5')
              .limit(1)
              .maybeSingle()
          }
          if (ownedQuery.data?.code) {
            return NextResponse.json({
              ok: true,
              duplicate: true,
              code: String(ownedQuery.data.code).trim().toUpperCase(),
            })
          }
          const attach = await admin
            .from('game_promo_registrations')
            .update({ user_id: sessionUserId })
            .eq('code', code)
            .is('user_id', null)
            .is('revoked_at', null)
          if (attach.error && gamePromoMissingRevokedColumn(attach.error.message)) {
            await admin
              .from('game_promo_registrations')
              .update({ user_id: sessionUserId })
              .eq('code', code)
              .is('user_id', null)
          }
        }
        return NextResponse.json({ ok: true, duplicate: true, code })
      }
      if (msg.includes('does not exist') || msg.includes('schema cache')) {
        return NextResponse.json(
          {
            ok: false,
            error: 'TABLE_MISSING',
            details: 'Run docs/game-promo-codes-supabase.sql in the Supabase SQL editor.',
          },
          { status: 503 }
        )
      }
      console.error('[game/promo-register]', error)
      return NextResponse.json({ ok: false, error: 'INSERT_FAILED', details: msg }, { status: 500 })
    }

    return NextResponse.json({ ok: true, code })
  } catch (e) {
    console.error('[game/promo-register]', e)
    return NextResponse.json({ ok: false, error: 'UNKNOWN' }, { status: 500 })
  }
}
