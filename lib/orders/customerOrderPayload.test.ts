import { describe, expect, it } from 'vitest'
import type { OrderRecord } from '@/lib/store'
import {
  customerMayViewLocalOrder,
  toCustomerStorefrontOrder,
} from './customerOrderPayload'

function sampleOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: 'ORD-secure',
    createdAtIso: '2026-12-27T00:00:00.000Z',
    status: 'paid',
    paymentMethod: 'bank',
    subtotal: 10,
    shippingPrice: 0,
    total: 10,
    shippingOptionId: 'standard',
    customer: { name: 'Mina Park', email: 'mina@example.com', phone: '0412345678' },
    address: {
      streetAddress: '1 Test St',
      suburb: 'Mansfield',
      state: 'QLD',
      postcode: '4122',
      country: 'Australia',
      asSingleLine: '1 Test St, Mansfield QLD 4122',
    },
    items: [],
    adminNotes: [
      {
        id: 'note-1',
        content: 'Call warehouse',
        createdAt: '2026-12-27T00:00:00.000Z',
        createdBy: 'admin',
      },
    ],
    auditLog: [
      {
        id: 'audit-1',
        timestamp: '2026-12-27T00:00:00.000Z',
        action: 'note_added',
        performedBy: 'admin',
      },
    ],
    shippingLabelFromOverride: {
      name: 'Factory',
      streetAddress: '9 Factory Rd',
      suburb: 'Town',
      state: 'QLD',
      postcode: '4000',
      country: 'Australia',
    },
    emailConfirmation: {
      sent: false,
      status: 'failed',
      attempts: 1,
      lastAttempt: '2026-12-27T00:00:00.000Z',
      errorMessage: 'RESEND_API_KEY missing',
    },
    ...overrides,
  }
}

describe('toCustomerStorefrontOrder', () => {
  it('keeps customer order fields and drops staff notes, audit, and label internals', () => {
    const safe = toCustomerStorefrontOrder(sampleOrder())
    expect(safe.id).toBe('ORD-secure')
    expect(safe.customer.email).toBe('mina@example.com')
    expect(safe.adminNotes).toBeUndefined()
    expect(safe.auditLog).toBeUndefined()
    expect(safe.shippingLabelFromOverride).toBeUndefined()
    expect(safe.emailConfirmation?.status).toBe('failed')
    expect(safe.emailConfirmation?.errorMessage).toBeUndefined()
  })
})

describe('customerMayViewLocalOrder', () => {
  it('lets a guest open an order already stored on this browser', () => {
    expect(
      customerMayViewLocalOrder({
        isLoggedIn: false,
        sessionEmail: '',
        orderEmail: 'mina@example.com',
      })
    ).toBe(true)
  })

  it('lets a signed-in customer open only a matching order email', () => {
    expect(
      customerMayViewLocalOrder({
        isLoggedIn: true,
        sessionEmail: 'Mina@example.com',
        orderEmail: 'mina@example.com',
      })
    ).toBe(true)
    expect(
      customerMayViewLocalOrder({
        isLoggedIn: true,
        sessionEmail: 'other@example.com',
        orderEmail: 'mina@example.com',
      })
    ).toBe(false)
  })
})
