import 'server-only'

import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import {
  buildGameLevel5CheckoutPromo,
  isGameLevel5PromoCode,
  normalizeGamePromoCode,
  type GamePromoCheckoutRecord,
} from '@/lib/gamePromoCheckout'
import { gamePromoMissingRevokedColumn } from '@/lib/gamePromoAdminList'
import { isGamePromoRevoked } from '@/lib/server/gamePromoActiveQuery'

/**
 * Look up a registered Name Match reward. Fail closed for unknown/unreadable rows
 * so ordinary CMS checkout stays unchanged.
 */
export async function readRegisteredGamePromo(
  codeRaw: string
): Promise<GamePromoCheckoutRecord | null> {
  const code = normalizeGamePromoCode(codeRaw)
  if (!isGameLevel5PromoCode(code) || !isSupabaseConfigured()) return null

  try {
    const admin = getSupabaseAdmin()
    let query = await admin
      .from('game_promo_registrations')
      .select('code,created_at,source,level,revoked_at')
      .ilike('code', code)
      .maybeSingle()

    if (query.error && gamePromoMissingRevokedColumn(query.error.message)) {
      query = await admin
        .from('game_promo_registrations')
        .select('code,created_at,source,level')
        .ilike('code', code)
        .maybeSingle()
    }

    const { data, error } = query
    if (error || !data) {
      if (error) console.warn('[game-promo] registration lookup failed', error.message)
      return null
    }
    if (isGamePromoRevoked(data)) return null

    const issuedAt =
      typeof data.created_at === 'string' && data.created_at
        ? data.created_at
        : new Date().toISOString()
    return buildGameLevel5CheckoutPromo(String(data.code || code), issuedAt)
  } catch (e) {
    console.warn('[game-promo] registration lookup error', e)
    return null
  }
}
