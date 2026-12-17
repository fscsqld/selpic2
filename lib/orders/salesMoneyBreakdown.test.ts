import { describe, expect, it } from 'vitest'
import {
  aggregateSalesMoneyBreakdown,
  merchandiseFromOrder,
  salesOrderDiscount,
} from './salesMoneyBreakdown'

describe('aggregateSalesMoneyBreakdown', () => {
  it('keeps merchandise, shipping, and customer paid on separate layers', () => {
    const result = aggregateSalesMoneyBreakdown([
      {
        status: 'paid',
        items: [
          { price: 8.99, quantity: 4 },
          { price: 15.98, quantity: 1 },
        ],
        subtotal: 51.94,
        shippingPrice: 4.8,
        discount: 0,
        paymentFee: 0,
        total: 56.74,
      },
      {
        status: 'cancelled',
        items: [{ price: 99, quantity: 1 }],
        shippingPrice: 10,
        total: 109,
      },
    ])

    expect(result.orderCount).toBe(1)
    expect(result.merchandise).toBeCloseTo(51.94, 5)
    expect(result.shippingCharged).toBe(4.8)
    expect(result.customerPaid).toBe(56.74)
    expect(result.reconciles).toBe(true)
  })

  it('subtracts discounts and adds payment fees when reconstructing customer paid', () => {
    const result = aggregateSalesMoneyBreakdown([
      {
        status: 'processing',
        items: [{ price: 18.4, quantity: 1 }],
        shippingPrice: 3.7,
        discount: 1.84,
        paymentFee: 0.3,
        total: 20.56,
      },
    ])

    expect(result.discounts).toBe(1.84)
    expect(result.paymentFeesCharged).toBe(0.3)
    expect(result.reconstructed).toBeCloseTo(20.56, 5)
    expect(result.reconciles).toBe(true)
  })

  it('falls back to subtotal when an order has no line items', () => {
    expect(
      merchandiseFromOrder({
        status: 'paid',
        items: [],
        subtotal: 12.5,
        shippingPrice: 0,
        total: 12.5,
      })
    ).toBe(12.5)

    const result = aggregateSalesMoneyBreakdown([
      {
        status: 'paid',
        items: [],
        subtotal: 12.5,
        shippingPrice: 0,
        total: 12.5,
      },
    ])
    expect(result.merchandise).toBe(12.5)
    expect(result.shippingCharged).toBe(0)
    expect(result.reconciles).toBe(true)
  })

  it('uses VIP + promo parts when total discount is omitted', () => {
    expect(
      salesOrderDiscount({
        vipDiscount: 1,
        promoDiscount: 0.84,
      })
    ).toBeCloseTo(1.84, 5)

    const result = aggregateSalesMoneyBreakdown([
      {
        status: 'paid',
        items: [{ price: 10, quantity: 1 }],
        shippingPrice: 0,
        vipDiscount: 1,
        promoDiscount: 0.84,
        total: 8.16,
      },
    ])
    expect(result.discounts).toBeCloseTo(1.84, 5)
    expect(result.reconciles).toBe(true)
  })

  it('flags a mismatch larger than one cent and ignores non-numeric money fields', () => {
    const result = aggregateSalesMoneyBreakdown([
      {
        status: 'paid',
        items: [{ price: 10, quantity: 1 }],
        shippingPrice: Number.NaN,
        discount: undefined,
        paymentFee: 'x' as unknown as number,
        total: 20,
      },
    ])
    expect(result.shippingCharged).toBe(0)
    expect(result.paymentFeesCharged).toBe(0)
    expect(result.reconciles).toBe(false)
    expect(result.difference).toBe(10)
  })
})
