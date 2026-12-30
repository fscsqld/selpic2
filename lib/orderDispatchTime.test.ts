import { describe, expect, it } from 'vitest'
import {
  HELP_SHIPPING_TIME_ANSWER,
  TERMS_DISPATCH_ITEMS,
  TERMS_ORDER_PROCESSING_ITEMS,
  TERMS_ORDER_PROCESSING_LIST,
  businessDaysUntil,
  migrateLegacyTermsDispatchContentItems,
} from './orderDispatchTime'

// Wednesday 30 Dec 2026, midday in Brisbane.
const WED = new Date('2026-12-30T02:00:00.000Z')

const LIVE_LEGACY =
  'All orders are subject to acceptance and availability, We reserve the right to refuse or cancel orders, Order confirmation will be sent via email, Market S items usually prepare for dispatch promptly once paid; custom name stickers may need production time after proof approval; pre-order items ship on or after the date shown on the product'

describe('businessDaysUntil', () => {
  it('skips weekends', () => {
    expect(businessDaysUntil('2026-12-31', WED)).toBe(1)
    expect(businessDaysUntil('2027-01-04', WED)).toBe(3)
    expect(businessDaysUntil('2027-01-06', WED)).toBe(5)
    expect(businessDaysUntil('2027-01-11', WED)).toBe(8)
  })

  it('uses the Brisbane calendar day', () => {
    // 15:00 UTC Wednesday is already Thursday in Brisbane.
    expect(businessDaysUntil('2026-12-31', new Date('2026-12-30T15:00:00.000Z'))).toBe(0)
  })

  it('returns 0 for past dates and null for unreadable ones', () => {
    expect(businessDaysUntil('2026-12-01', WED)).toBe(0)
    expect(businessDaysUntil('soon', WED)).toBeNull()
    expect(businessDaysUntil('2027-02-31', WED)).toBeNull()
    expect(businessDaysUntil(undefined, WED)).toBeNull()
  })
})

describe('dispatch copy', () => {
  it('states the same 1–2 business days on /help and /terms', () => {
    expect(HELP_SHIPPING_TIME_ANSWER).toContain('1–2 business days')
    expect(TERMS_ORDER_PROCESSING_LIST).toContain('1–2 business days')
    expect(TERMS_ORDER_PROCESSING_LIST.split(', ')).toEqual(TERMS_ORDER_PROCESSING_ITEMS)
  })

  it('migrates legacy terms rows, including the duplicate lowercase title', () => {
    const rows = migrateLegacyTermsDispatchContentItems([
      { section: 'terms', title: 'Order Processing List', content: LIVE_LEGACY },
      { section: 'terms', title: 'Order Processing list', content: LIVE_LEGACY },
      { section: 'terms', title: 'Order Processing List', content: 'Custom admin line, Processing time: 1-3 business days' },
    ])
    expect(rows[0].content).toBe(TERMS_ORDER_PROCESSING_LIST)
    expect(rows[1].content).toBe(TERMS_ORDER_PROCESSING_LIST)
    expect(rows[2].content).toBe(['Custom admin line', ...TERMS_DISPATCH_ITEMS].join(', '))
  })

  it('leaves custom edits and other sections alone', () => {
    const rows = [
      { section: 'terms', title: 'Order Processing List', content: 'We dispatch within 3 days' },
      { section: 'terms', title: 'Order Processing List', content: TERMS_ORDER_PROCESSING_LIST },
      { section: 'refund', title: 'Order Processing List', content: LIVE_LEGACY },
    ]
    const out = migrateLegacyTermsDispatchContentItems(rows)
    out.forEach((row, i) => expect(row).toBe(rows[i]))
    expect(migrateLegacyTermsDispatchContentItems(undefined)).toEqual([])
  })
})
