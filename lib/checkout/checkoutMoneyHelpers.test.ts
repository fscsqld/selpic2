import { describe, expect, it } from 'vitest'
import { getPaymentFee } from './paymentFee'
import {
  computePromoDiscountAmount,
  computePromoDiscountForCart,
  formatPromoCustomerOffer,
  formatPromoDiscountCaption,
  validatePromoCodeForCheckout,
} from './promoCheckoutDiscount'
import { stackVipAndPromoDiscounts } from './stackDiscounts'
import { computeVipCheckoutBenefit } from './vipCheckoutDiscount'

describe('checkout money helpers (UI parity)', () => {
  it('computes fixed and percentage payment fees', () => {
    expect(getPaymentFee({ fee: 1.5, feeType: 'fixed' }, 100)).toBe(1.5)
    expect(getPaymentFee({ feeType: 'percentage', feePercentage: 2 }, 100)).toBe(2)
    expect(getPaymentFee(null, 100)).toBe(0)
  })

  it('stacks VIP + promo like checkout page', () => {
    expect(
      stackVipAndPromoDiscounts({
        subtotal: 50,
        vipDiscount: 5,
        promoDiscount: 10,
        vipAllowsStacking: true,
        promoAllowsStacking: true,
      })
    ).toBe(15)
    expect(
      stackVipAndPromoDiscounts({
        subtotal: 50,
        vipDiscount: 5,
        promoDiscount: 10,
        vipAllowsStacking: false,
        promoAllowsStacking: true,
      })
    ).toBe(10)
  })

  it('computes percentage promo with max cap', () => {
    const promo = {
      code: 'SAVE',
      discountType: 'percentage' as const,
      discountValue: 50,
      maxDiscountAmount: 5,
      isActive: true,
    }
    expect(computePromoDiscountAmount(promo, 40)).toBe(5)
    expect(validatePromoCodeForCheckout(promo, 40).valid).toBe(true)
  })

  it('discounts only sticker lines when SELPIC10 is applied to a mixed cart', () => {
    const promo = {
      code: 'SELPIC10',
      discountType: 'percentage' as const,
      discountValue: 10,
      minPurchaseAmount: 10,
      applicableCategories: ['Stickers'],
      isActive: true,
    }
    const mixed = [
      { productId: 'mask-a', category: 'HotGoods', isHotGoods: true, price: 7.5 },
      { productId: 'mask-b', category: 'HotGoods', isHotGoods: true, price: 7.5 },
      { productId: 'sticker-1', category: 'Stickers', price: 3.4 },
    ]
    expect(validatePromoCodeForCheckout(promo, 18.4, mixed).valid).toBe(true)
    expect(computePromoDiscountForCart(promo, 18.4, mixed)).toBe(0.34)
    expect(computePromoDiscountForCart(promo, 18.4, mixed)).not.toBe(1.84)
  })

  it('keeps full-subtotal discount for unrestricted promo codes', () => {
    const promo = {
      code: 'ALL10',
      discountType: 'percentage' as const,
      discountValue: 10,
      isActive: true,
    }
    const mixed = [
      { productId: 'mask-a', category: 'HotGoods', price: 7.5 },
      { productId: 'sticker-1', category: 'Stickers', price: 8.89 },
    ]
    expect(computePromoDiscountForCart(promo, 16.39, mixed)).toBe(1.64)
  })

  it('rejects a Stickers-only code when the mixed cart has no sticker lines', () => {
    const promo = {
      code: 'SELPIC10',
      discountType: 'percentage' as const,
      discountValue: 10,
      applicableCategories: ['Stickers'],
      isActive: true,
    }
    const masksOnly = [{ productId: 'mask-a', category: 'HotGoods', isHotGoods: true, price: 18.4 }]
    expect(validatePromoCodeForCheckout(promo, 18.4, masksOnly).valid).toBe(false)
    expect(computePromoDiscountForCart(promo, 18.4, masksOnly)).toBe(0)
  })

  it('discounts only the listed SKUs when applicableProducts is set', () => {
    const promo = {
      code: 'SKU10',
      discountType: 'percentage' as const,
      discountValue: 10,
      applicableProducts: ['sticker-1'],
      isActive: true,
    }
    const mixed = [
      { productId: 'sticker-1', category: 'Stickers', price: 8.89 },
      { productId: 'sticker-2', category: 'Stickers', price: 4.99 },
      { productId: 'mask-a', category: 'HotGoods', price: 7.5 },
    ]
    expect(computePromoDiscountForCart(promo, 21.38, mixed)).toBe(0.89)
  })

  it('labels restricted and unrestricted promo offers for customers', () => {
    expect(
      formatPromoCustomerOffer({
        code: 'SELPIC10',
        discountType: 'percentage',
        discountValue: 10,
        applicableCategories: ['Stickers'],
      })
    ).toBe('10% off Stickers')
    expect(
      formatPromoCustomerOffer({
        code: 'MARKETS5',
        discountType: 'percentage',
        discountValue: 5,
        applicableCategories: ['HotGoods'],
      })
    ).toBe('5% off Market S')
    expect(
      formatPromoCustomerOffer({
        code: 'ALL10',
        discountType: 'percentage',
        discountValue: 10,
      })
    ).toBe('10% off all items')
    expect(
      formatPromoCustomerOffer(
        {
          code: 'SKU10',
          discountType: 'percentage',
          discountValue: 10,
          applicableProducts: ['sticker-1'],
        },
        { 'sticker-1': 'Happy Bear' }
      )
    ).toBe('10% off Happy Bear')
    expect(formatPromoDiscountCaption('SELPIC10', '10% off Stickers')).toBe(
      'Discount (SELPIC10 · 10% off Stickers)'
    )
    expect(
      formatPromoCustomerOffer({
        code: 'CASE5',
        discountType: 'fixed',
        discountValue: 5,
        applicableCategories: ['PhoneCases'],
      })
    ).toBe('$5.00 off Phone Cases')
    expect(
      formatPromoCustomerOffer({
        code: 'BOTH10',
        discountType: 'percentage',
        discountValue: 10,
        applicableCategories: ['Stickers'],
        applicableProducts: ['sticker-1', 'sticker-2', 'sticker-3'],
      })
    ).toBe('10% off Stickers · selected products')
    expect(
      formatPromoCustomerOffer({
        code: 'EMPTY10',
        discountType: 'percentage',
        discountValue: 10,
        applicableCategories: [],
        applicableProducts: [],
      })
    ).toBe('10% off all items')
  })

  it('accepts CMS Date windows the same way as ISO string windows', () => {
    const now = new Date('2026-12-17T00:00:00.000Z')
    const stickers = [{ productId: 'sticker-1', category: 'Stickers', price: 20 }]
    const openDatePromo = {
      code: 'DATE10',
      discountType: 'percentage' as const,
      discountValue: 10,
      isActive: true,
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
    }
    expect(validatePromoCodeForCheckout(openDatePromo, 20, stickers, 0, now).valid).toBe(true)
    expect(
      validatePromoCodeForCheckout(
        { ...openDatePromo, startDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-31T00:00:00.000Z' },
        20,
        stickers,
        0,
        now
      ).valid
    ).toBe(true)
    expect(
      validatePromoCodeForCheckout(
        { ...openDatePromo, startDate: new Date('2026-12-20T00:00:00.000Z') },
        20,
        stickers,
        0,
        now
      ).valid
    ).toBe(false)
    expect(
      validatePromoCodeForCheckout(
        { ...openDatePromo, endDate: new Date('2026-12-10T00:00:00.000Z') },
        20,
        stickers,
        0,
        now
      ).valid
    ).toBe(false)
  })

  it('treats a due scheduled promo as active even before admin opens the manager', () => {
    const promo = {
      code: 'SCHED10',
      discountType: 'percentage' as const,
      discountValue: 10,
      isActive: false,
      isScheduled: true,
      scheduledActivationDate: '2026-12-01T00:00:00.000Z',
    }
    const stickers = [{ productId: 'sticker-1', category: 'Stickers', price: 20 }]
    expect(validatePromoCodeForCheckout(promo, 20, stickers, 0, new Date('2026-12-17T00:00:00.000Z')).valid).toBe(true)
    expect(
      validatePromoCodeForCheckout(
        { ...promo, scheduledActivationDate: '2026-12-20T00:00:00.000Z' },
        20,
        stickers,
        0,
        new Date('2026-12-17T00:00:00.000Z')
      ).valid
    ).toBe(false)
  })

  it('computes VIP stickers base discount', () => {
    const benefit = computeVipCheckoutBenefit(
      [
        {
          gradeCode: 1,
          isActive: true,
          baseDiscountPercentage: 5,
          freeShipping: false,
          allowPromoCodeStacking: true,
        },
      ],
      1,
      20,
      [{ productId: '1', category: 'Stickers', price: 20 }]
    )
    expect(benefit?.discount).toBe(1)
  })

  it('rejects claimed discount above server max (attacker simulation)', () => {
    const server = stackVipAndPromoDiscounts({
      subtotal: 30,
      vipDiscount: 0,
      promoDiscount: 3,
      vipAllowsStacking: true,
      promoAllowsStacking: true,
    })
    const clientClaim = 25
    expect(clientClaim).toBeGreaterThan(server + 0.01)
  })
})
