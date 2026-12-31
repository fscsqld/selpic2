import {
  GAME_LEVEL_5_REWARD,
  GAME_PROMO_STORE_DESCRIPTION,
  addMonthsToIsoDate,
} from '@/lib/game-promo-constants'
import type { PromoCodeLike } from '@/lib/checkout/promoCheckoutDiscount'

export const GAME_PROMO_CODE_RE = /^SELPIC-GAME-[A-Z0-9]{6}$/i

export function normalizeGamePromoCode(code: unknown): string {
  return String(code || '').trim().toUpperCase()
}

export function isGameLevel5PromoCode(code: unknown): boolean {
  return GAME_PROMO_CODE_RE.test(normalizeGamePromoCode(code))
}

export type GamePromoCheckoutRecord = PromoCodeLike & {
  id: string
  description: string
  allowVIPStacking: true
  userUsageLimit: number
}

/** Build the checkout promo row for a registered Tetris level-5 code. */
export function buildGameLevel5CheckoutPromo(
  code: string,
  issuedAtIso: string
): GamePromoCheckoutRecord | null {
  const normalized = normalizeGamePromoCode(code)
  if (!isGameLevel5PromoCode(normalized)) return null
  const startDate = issuedAtIso || new Date().toISOString()
  const endDate = addMonthsToIsoDate(startDate, GAME_LEVEL_5_REWARD.validityMonths)
  if (!endDate) return null
  return {
    id: `game-${normalized}`,
    code: normalized,
    description: GAME_PROMO_STORE_DESCRIPTION,
    discountType: 'percentage',
    discountValue: GAME_LEVEL_5_REWARD.discountPercent,
    maxDiscountAmount: GAME_LEVEL_5_REWARD.maxDiscountAmount,
    startDate,
    endDate,
    userUsageLimit: GAME_LEVEL_5_REWARD.userUsageLimit,
    isActive: true,
    allowVIPStacking: true,
  }
}
