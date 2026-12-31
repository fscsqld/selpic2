import { describe, expect, it } from 'vitest'

import {
  buildGameLevel5CheckoutPromo,
  isGameLevel5PromoCode,
} from '@/lib/gamePromoCheckout'
import { validatePromoCodeForCheckout } from '@/lib/checkout/promoCheckoutDiscount'

describe('game promo checkout helpers', () => {
  it('accepts only SELPIC-GAME- plus 6 alphanumeric characters', () => {
    expect(isGameLevel5PromoCode('SELPIC-GAME-G1TPHP')).toBe(true)
    expect(isGameLevel5PromoCode('selpic-game-g1tphp')).toBe(true)
    expect(isGameLevel5PromoCode('SELPIC10')).toBe(false)
    expect(isGameLevel5PromoCode('SELPIC-GAME-SHORT')).toBe(false)
  })

  it('builds a 10% / $15 / 6-month reward that checkout can validate', () => {
    const promo = buildGameLevel5CheckoutPromo('SELPIC-GAME-G1TPHP', '2026-12-31T04:53:26.811Z')
    expect(promo).not.toBeNull()
    const result = validatePromoCodeForCheckout(promo!, 34.5, [
      { productId: 's1', category: 'Stickers', price: 34.5 },
    ])
    expect(result.valid).toBe(true)
    if (result.valid) {
      expect(result.promo.discountValue).toBe(10)
      expect(result.promo.maxDiscountAmount).toBe(15)
    }
  })

  it('rejects an expired registered reward', () => {
    const promo = buildGameLevel5CheckoutPromo('SELPIC-GAME-OLD001', '2026-01-01T00:00:00.000Z')
    const result = validatePromoCodeForCheckout(
      promo!,
      20,
      [{ productId: 's1', category: 'Stickers', price: 20 }],
      0,
      new Date('2026-12-31T00:00:00.000Z')
    )
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.error).toBe('Promo code has expired')
  })
})
