import { describe, expect, it } from 'vitest'
import {
  STRIPE_CHECKOUT_EMAIL_CLAIM_MS,
  stripeCheckoutEmailAutoSendSkipReason,
  stripeCheckoutEmailsComplete,
} from './stripeCheckoutEmailState'

describe('stripeCheckoutEmailsComplete', () => {
  it('is true only when confirmation and receipt are both sent', () => {
    expect(stripeCheckoutEmailsComplete({})).toBe(false)
    expect(
      stripeCheckoutEmailsComplete({
        emailConfirmation: { sent: true },
        receiptEmail: { sent: false },
      })
    ).toBe(false)
    expect(
      stripeCheckoutEmailsComplete({
        emailConfirmation: { sent: true },
        receiptEmail: { sent: true },
      })
    ).toBe(true)
  })
})

describe('stripeCheckoutEmailAutoSendSkipReason', () => {
  it('skips a recovered order that already received both emails', () => {
    expect(
      stripeCheckoutEmailAutoSendSkipReason({
        emailConfirmation: { sent: true },
        receiptEmail: { sent: true },
      })
    ).toBe('complete')
  })

  it('does not skip when only confirmation was sent', () => {
    expect(
      stripeCheckoutEmailAutoSendSkipReason({
        emailConfirmation: { sent: true },
        receiptEmail: { sent: false },
      })
    ).toBeNull()
  })

  it('skips while another automatic sender holds a fresh claim', () => {
    const now = Date.parse('2026-12-27T08:00:00.000Z')
    expect(
      stripeCheckoutEmailAutoSendSkipReason(
        {
          emailConfirmation: { sent: false },
          checkoutEmailClaimedAt: '2026-12-27T07:59:30.000Z',
        },
        now
      )
    ).toBe('claimed')
  })

  it('does not treat a fresh claim as completed mail', () => {
    const now = Date.parse('2026-12-27T08:00:00.000Z')
    expect(
      stripeCheckoutEmailsComplete({
        emailConfirmation: { sent: false },
        checkoutEmailClaimedAt: '2026-12-27T07:59:30.000Z',
      })
    ).toBe(false)
    expect(
      stripeCheckoutEmailAutoSendSkipReason(
        {
          emailConfirmation: { sent: true },
          receiptEmail: { sent: false },
          checkoutEmailClaimedAt: '2026-12-27T07:59:30.000Z',
        },
        now
      )
    ).toBe('claimed')
  })

  it('allows retry after the claim window expires', () => {
    const claimedAt = '2026-12-27T07:59:30.000Z'
    const now = Date.parse(claimedAt) + STRIPE_CHECKOUT_EMAIL_CLAIM_MS
    expect(
      stripeCheckoutEmailAutoSendSkipReason(
        {
          emailConfirmation: { sent: false },
          checkoutEmailClaimedAt: claimedAt,
        },
        now
      )
    ).toBeNull()
  })
})
