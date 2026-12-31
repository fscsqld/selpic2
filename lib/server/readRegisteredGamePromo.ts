import 'server-only'

import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import {
  buildGameLevel5CheckoutPromo,
  isGameLevel5PromoCode,
  normalizeGamePromoCode,
  type GamePromoCheckoutRecord,
} from '@/lib/gamePromoCheckout'

/**
 * Look up a registered Tetris reward. Fail closed for unknown/unreadable rows
 * so ordinary CMS checkout stays unchanged.
 */
export async function readRegisteredGamePromo(
  codeRaw: string
): Promise<GamePromoCheckoutRecord | null> {
  const code = normalizeGamePromoCode(codeRaw)
  if (!isGameLevel5PromoCode(code) || !isSupabaseConfigured()) return null

  try {
    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('game_promo_registrations')
      .select('code,created_at,source,level')
      .ilike('code', code)
      .maybeSingle()

    if (error || !data) {
      if (error) console.warn('[game-promo] registration lookup failed', error.message)
      return null
    }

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
