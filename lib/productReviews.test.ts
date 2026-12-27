import { describe, expect, it } from 'vitest'
import type { OrderRecord } from '@/lib/store'
import {
  aggregatePublishedReviews,
  defaultReviewDisplayName,
  memberCanWriteOrderReview,
  orderCanLeaveReview,
  orderContainsProduct,
  parseReviewRating,
  sanitizeReviewComment,
  sanitizeReviewDisplayName,
  uniqueOrderProductIds,
} from './productReviews'

function sampleOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: 'ORD-review',
    createdAtIso: '2026-12-27T00:00:00.000Z',
    status: 'delivered',
    paymentMethod: 'stripe',
    subtotal: 10,
    shippingPrice: 0,
    total: 10,
    customer: { name: 'Mina Park', email: 'mina@example.com', phone: '0412345678' },
    address: {
      streetAddress: '1 Test St',
      suburb: 'Mansfield',
      state: 'QLD',
      postcode: '4122',
      country: 'Australia',
      asSingleLine: '1 Test St, Mansfield QLD 4122',
    },
    items: [
      {
        productId: 'sku-1',
        name: 'Labels',
        price: 10,
        image: '',
        quantity: 1,
        customizations: {},
      },
      {
        productId: 'sku-1',
        name: 'Labels',
        price: 10,
        image: '',
        quantity: 1,
        customizations: {},
      },
      {
        productId: 'sku-2',
        name: 'Mask',
        price: 8,
        image: '',
        quantity: 1,
        customizations: {},
      },
    ],
    ...overrides,
  }
}

describe('productReviews helpers', () => {
  it('accepts only whole star ratings from 1 to 5', () => {
    expect(parseReviewRating(5)).toBe(5)
    expect(parseReviewRating('3')).toBe(3)
    expect(parseReviewRating(0)).toBeNull()
    expect(parseReviewRating(4.5)).toBeNull()
  })

  it('keeps review names and comments short and plain', () => {
    expect(sanitizeReviewDisplayName('  Mina <script>  ')).toBe('Mina script')
    expect(sanitizeReviewComment('Nice labels. '.repeat(30)).length).toBeLessThanOrEqual(200)
    expect(defaultReviewDisplayName('Mina Park')).toBe('Mina')
    expect(defaultReviewDisplayName('')).toBe('Selpic customer')
  })

  it('lets only a signed-in customer whose email matches the order write a review', () => {
    expect(memberCanWriteOrderReview('Mina@example.com', 'mina@example.com')).toBe(true)
    expect(memberCanWriteOrderReview('', 'mina@example.com')).toBe(false)
    expect(memberCanWriteOrderReview('other@example.com', 'mina@example.com')).toBe(false)
  })

  it('allows reviews only after website collection or delivery', () => {
    expect(orderCanLeaveReview(sampleOrder({ status: 'delivered' }))).toBe(true)
    expect(orderCanLeaveReview(sampleOrder({ status: 'collected' }))).toBe(true)
    expect(orderCanLeaveReview(sampleOrder({ status: 'shipped' }))).toBe(false)
    expect(orderCanLeaveReview(sampleOrder({ status: 'cancelled' }))).toBe(false)
    expect(orderCanLeaveReview(sampleOrder({ platformSource: 'etsy' }))).toBe(false)
  })

  it('matches purchased product ids and unique SKUs on the order', () => {
    const order = sampleOrder()
    expect(orderContainsProduct(order, 'sku-2')).toBe(true)
    expect(orderContainsProduct(order, 'missing')).toBe(false)
    expect(uniqueOrderProductIds(order)).toEqual(['sku-1', 'sku-2'])
  })

  it('averages published reviews only and ignores pending rows', () => {
    const summary = aggregatePublishedReviews([
      {
        id: '1',
        displayName: 'Mina',
        rating: 5,
        comment: 'Great',
        createdAt: '2026-12-27T02:00:00.000Z',
        status: 'published',
      },
      {
        id: '2',
        displayName: 'Alex',
        rating: 3,
        comment: 'Okay',
        createdAt: '2026-12-27T01:00:00.000Z',
        status: 'published',
      },
      {
        id: '3',
        displayName: 'Hidden',
        rating: 1,
        comment: 'No',
        createdAt: '2026-12-27T03:00:00.000Z',
        status: 'pending',
      },
    ])
    expect(summary.count).toBe(2)
    expect(summary.average).toBe(4)
    expect(summary.reviews.map((row) => row.id)).toEqual(['1', '2'])
  })
})
