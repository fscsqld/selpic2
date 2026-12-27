import { describe, expect, it } from 'vitest'
import type { OrderRecord } from '@/lib/store'
import {
  buildFulfillmentCompleteEmailHtml,
  buildFulfillmentCompleteEmailSubject,
  buildGuestRegisterUrl,
} from './fulfillmentCompleteEmail'
import {
  fulfillmentCompleteKindForStatus,
  fulfillmentCompleteRetryNeeded,
  orderCanMarkCollected,
  orderCanMarkDelivered,
} from './orders/fulfillmentCompleteEligibility'

function sampleOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: 'ORD-testcomplete',
    createdAtIso: '2026-12-27T00:00:00.000Z',
    status: 'shipped',
    paymentMethod: 'stripe',
    subtotal: 20,
    shippingPrice: 8.1,
    total: 28.1,
    customer: { name: 'Alex Guest', email: 'guest@example.com', phone: '0412345678' },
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
        name: 'Name labels',
        price: 10,
        image: '',
        quantity: 2,
        customizations: {},
      },
    ],
    shippingOptionId: 'tracked-letter',
    shippingTrackingIncluded: true,
    shippingType: 'delivery',
    tracking: {
      number: 'ABC123',
      provider: 'Australia Post',
      status: 'in_transit',
      estimatedDelivery: '2026-12-30T00:00:00.000Z',
      lastUpdate: '2026-12-27T00:00:00.000Z',
      history: [],
    },
    ...overrides,
  } as OrderRecord
}

describe('fulfillment complete eligibility', () => {
  it('allows delivered only for tracked shipped orders with a tracking number', () => {
    expect(orderCanMarkDelivered(sampleOrder())).toBe(true)
    expect(orderCanMarkDelivered(sampleOrder({ status: 'processing' }))).toBe(false)
    expect(
      orderCanMarkDelivered(
        sampleOrder({
          shippingOptionId: 'standard-letter',
          shippingTrackingIncluded: false,
          tracking: undefined,
        })
      )
    ).toBe(true)
    expect(
      orderCanMarkDelivered(
        sampleOrder({
          status: 'processing',
          shippingOptionId: 'standard-letter',
          shippingTrackingIncluded: false,
          tracking: undefined,
        })
      )
    ).toBe(false)
  })

  it('allows collected only for Click & Collect orders', () => {
    expect(
      orderCanMarkCollected(
        sampleOrder({
          status: 'ready_for_collection',
          shippingOptionId: 'local-pickup',
          shippingType: 'pickup',
          shippingTrackingIncluded: false,
        })
      )
    ).toBe(true)
    expect(orderCanMarkCollected(sampleOrder())).toBe(false)
    expect(
      orderCanMarkDelivered(
        sampleOrder({
          shippingOptionId: 'local-pickup',
          shippingType: 'pickup',
          shippingTrackingIncluded: false,
        })
      )
    ).toBe(false)
  })

  it('maps completion statuses only', () => {
    expect(fulfillmentCompleteKindForStatus('collected')).toBe('collected')
    expect(fulfillmentCompleteKindForStatus('delivered')).toBe('delivered')
    expect(fulfillmentCompleteKindForStatus('shipped')).toBeNull()
  })

  it('asks for a retry only when a website order is complete but the email was not sent', () => {
    expect(
      fulfillmentCompleteRetryNeeded(
        sampleOrder({
          status: 'delivered',
          fulfillmentCompleteNotification: { sent: false, status: 'failed' },
        })
      )
    ).toBe(true)
    expect(
      fulfillmentCompleteRetryNeeded(
        sampleOrder({
          status: 'delivered',
          fulfillmentCompleteNotification: { sent: true, status: 'sent' },
        })
      )
    ).toBe(false)
    expect(
      fulfillmentCompleteRetryNeeded(
        sampleOrder({
          status: 'collected',
          platformSource: 'etsy',
          shippingOptionId: 'local-pickup',
          shippingType: 'pickup',
        })
      )
    ).toBe(false)
  })
})

describe('fulfillment complete email copy', () => {
  it('includes a guest register link and omits it for members', () => {
    const order = sampleOrder({ status: 'delivered' })
    const guestHtml = buildFulfillmentCompleteEmailHtml(order, 'delivered', 'guest')
    const memberHtml = buildFulfillmentCompleteEmailHtml(order, 'delivered', 'member')
    expect(guestHtml).toContain('Create an account')
    expect(guestHtml).toContain(
      buildGuestRegisterUrl('guest@example.com', undefined, 'ORD-testcomplete').replace(/&/g, '&amp;')
    )
    expect(memberHtml).toContain('View order history')
    expect(memberHtml).not.toContain('Create an account')
    expect(guestHtml).toContain('same email used for this order')
    expect(guestHtml).toContain('Shop again')
    expect(guestHtml).not.toContain('Leave a review')
    expect(guestHtml).toContain('leave a review from Order history')
    expect(guestHtml).toContain(encodeURIComponent('/orders/ORD-testcomplete'))
    expect(memberHtml).toContain('Leave a review')
    expect(memberHtml).toContain('/orders/ORD-testcomplete')
    expect(guestHtml).toContain('Name labels')
    expect(buildFulfillmentCompleteEmailSubject(order.id, 'collected')).toContain('Order Collected')
    expect(
      buildFulfillmentCompleteEmailSubject(order.id, 'delivered', {
        shippingOptionId: 'standard-letter',
        shippingTrackingIncluded: false,
        shippingType: 'delivery',
        shippingOptionName: 'Standard Letter',
      })
    ).toContain('Order Complete')
  })
})
