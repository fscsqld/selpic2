import { describe, expect, it } from 'vitest'
import {
  CHECKOUT_DISPATCH_NOTE,
  CHECKOUT_MIXED_PREORDER_DISPATCH_NOTE,
  CHECKOUT_PREORDER_DISPATCH_NOTE,
  HELP_SHIPPING_TIME_ANSWER,
  getCheckoutDispatchNote,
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

describe('getCheckoutDispatchNote', () => {
  const letter = { id: 'standard-letter', type: 'delivery' }
  const pickup = { id: 'local-pickup', type: 'pickup' }
  const base = { selected: letter, options: [letter, pickup], expanded: false, preorderLineCount: 0, lineCount: 2 }

  it('states 1–2 business days for delivery', () => {
    expect(getCheckoutDispatchNote(base)).toBe(
      'Dispatched in 1–2 business days after payment. Delivery times are estimates after dispatch.'
    )
    expect(getCheckoutDispatchNote({ ...base, selected: { id: 'custom-courier' } })).toBe(CHECKOUT_DISPATCH_NOTE)
  })

  it('hides for pickup and missing options', () => {
    for (const selected of [pickup, { id: 'click-collect-mansfield' }, { id: 'new-store', type: 'pickup' }, null]) {
      expect(getCheckoutDispatchNote({ ...base, selected })).toBeNull()
    }
    expect(getCheckoutDispatchNote({ ...base, expanded: true, options: [pickup] })).toBeNull()
    expect(getCheckoutDispatchNote({ ...base, expanded: true, options: [] })).toBeNull()
  })

  it('shows in the expanded list even when pickup is selected', () => {
    expect(getCheckoutDispatchNote({ ...base, selected: pickup, expanded: true })).toBe(CHECKOUT_DISPATCH_NOTE)
  })

  it('does not promise 1–2 days for pre-order items', () => {
    expect(getCheckoutDispatchNote({ ...base, preorderLineCount: 2 })).toBe(CHECKOUT_PREORDER_DISPATCH_NOTE)
    expect(CHECKOUT_PREORDER_DISPATCH_NOTE).not.toContain('1–2')
    expect(getCheckoutDispatchNote({ ...base, preorderLineCount: 1 })).toBe(CHECKOUT_MIXED_PREORDER_DISPATCH_NOTE)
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
