import { describe, expect, it } from 'vitest'
import {
  buildTrafficMetrics,
  conversionPct,
  funnelRatePct,
  isInternalTrafficUserAgent,
} from './trafficMetrics'

describe('isInternalTrafficUserAgent', () => {
  it('flags Cursor embedded browsers and ignores normal Chrome', () => {
    expect(
      isInternalTrafficUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Cursor/3.33.38 Chrome/150.0.0.0 Safari/537.36'
      )
    ).toBe(true)
    expect(
      isInternalTrafficUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      )
    ).toBe(false)
  })
})

describe('buildTrafficMetrics', () => {
  const days = ['2026-12-16', '2026-12-17']

  it('counts period visitors as distinct IDs, not the sum of daily UV', () => {
    const result = buildTrafficMetrics(
      [
        { day: '2026-12-16', visitor_id: 'aaaaaaaa', path: '/' },
        { day: '2026-12-17', visitor_id: 'aaaaaaaa', path: '/cart' },
        { day: '2026-12-17', visitor_id: 'bbbbbbbb', path: '/' },
      ],
      days
    )

    expect(result.daily[0].uniqueVisitors).toBe(1)
    expect(result.daily[1].uniqueVisitors).toBe(2)
    expect(result.daily[0].uniqueVisitors + result.daily[1].uniqueVisitors).toBe(3)
    expect(result.period.allVisitors).toBe(2)
    expect(result.period.shopVisitors).toBe(2)
  })

  it('excludes marked IDs and Cursor-flagged IDs from shop visitors and funnel', () => {
    const result = buildTrafficMetrics(
      [
        { day: '2026-12-17', visitor_id: 'ownerbrowser1', path: '/checkout' },
        { day: '2026-12-17', visitor_id: 'cursorbrowser', path: '/cart', is_internal: true },
        { day: '2026-12-16', visitor_id: 'cursorbrowser', path: '/' },
        { day: '2026-12-17', visitor_id: 'shopperaaaa', path: '/hot-goods' },
        { day: '2026-12-17', visitor_id: 'shopperaaaa', path: '/cart' },
        { day: '2026-12-17', visitor_id: 'bouncebbbb', path: '/about' },
      ],
      days,
      ['ownerbrowser1']
    )

    expect(result.period.allVisitors).toBe(4)
    expect(result.period.internalVisitors).toBe(2)
    expect(result.period.shopVisitors).toBe(2)
    expect(result.period.funnel).toEqual({
      visit: 2,
      product: 1,
      cart: 1,
      checkout: 0,
    })
    expect(result.daily.find((d) => d.day === '2026-12-16')?.shopVisitors).toBe(0)
    expect(result.daily.find((d) => d.day === '2026-12-17')?.internalVisitors).toBe(2)
  })

  it('keeps empty days and ignores invalid visitor IDs', () => {
    const result = buildTrafficMetrics(
      [{ day: '2026-12-17', visitor_id: 'bad', path: '/' }],
      days
    )
    expect(result.daily).toHaveLength(2)
    expect(result.period.allVisitors).toBe(0)
    expect(result.daily[1].pageviews).toBe(1)
  })
})

describe('conversion helpers', () => {
  it('uses shop visitors as the conversion denominator', () => {
    expect(conversionPct(1, 4)).toBe(25)
    expect(conversionPct(0, 7)).toBe(0)
    expect(conversionPct(2, 0)).toBe(0)
  })

  it('returns 0 funnel rates when the previous step is empty', () => {
    expect(funnelRatePct(2, 5)).toBe(40)
    expect(funnelRatePct(1, 0)).toBe(0)
  })
})

describe('funnel path helpers', () => {
  it('treats sticker customize, Market S, and checkout as shop-interest paths', async () => {
    const { isProductInterestPath, isCartPath, isCheckoutPath } = await import('./trafficMetrics')
    expect(isProductInterestPath('/stickers/customize')).toBe(true)
    expect(isProductInterestPath('/hot-goods')).toBe(true)
    expect(isProductInterestPath('/about')).toBe(false)
    expect(isCartPath('/cart')).toBe(true)
    expect(isCheckoutPath('/checkout')).toBe(true)
    expect(isCheckoutPath('/success')).toBe(false)
  })
})
