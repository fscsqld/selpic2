import { describe, expect, it } from 'vitest'
import { aggregateSalesByPlatform } from './salesByPlatform'

describe('aggregateSalesByPlatform', () => {
  it('splits revenue by platform and ignores cancelled', () => {
    const rows = aggregateSalesByPlatform([
      { platformSource: 'website', total: 100, status: 'paid' },
      { platformSource: 'ebay', total: 50, status: 'processing' },
      { platformSource: 'amazon', total: 25, status: 'shipped' },
      { platformSource: 'ebay', total: 999, status: 'cancelled' },
      { total: 10, status: 'pending' },
    ])
    const byId = Object.fromEntries(rows.map((r) => [r.platform, r]))
    expect(byId.website.revenue).toBe(110)
    expect(byId.website.orders).toBe(2)
    expect(byId.ebay.revenue).toBe(50)
    expect(byId.ebay.orders).toBe(1)
    expect(byId.amazon.revenue).toBe(25)
    expect(byId.etsy.orders).toBe(0)
    expect(byId.website.sharePct + byId.ebay.sharePct + byId.amazon.sharePct).toBeCloseTo(100, 5)
  })

  it('keeps merchandise and shipping charged separate from customer-paid totals', () => {
    const rows = aggregateSalesByPlatform([
      {
        platformSource: 'website',
        status: 'paid',
        items: [{ price: 20, quantity: 2 }],
        shippingPrice: 4.8,
        total: 44.8,
      },
      {
        platformSource: 'etsy',
        status: 'paid',
        items: [{ price: 15, quantity: 1 }],
        shippingPrice: 6,
        total: 21,
      },
      {
        platformSource: 'etsy',
        status: 'cancelled',
        items: [{ price: 99, quantity: 1 }],
        shippingPrice: 9,
        total: 108,
      },
    ])
    const byId = Object.fromEntries(rows.map((r) => [r.platform, r]))
    expect(byId.website.merchandise).toBe(40)
    expect(byId.website.shippingCharged).toBe(4.8)
    expect(byId.website.revenue).toBe(44.8)
    expect(byId.etsy.merchandise).toBe(15)
    expect(byId.etsy.shippingCharged).toBe(6)
    expect(byId.etsy.revenue).toBe(21)
    expect(byId.etsy.orders).toBe(1)
  })
})

