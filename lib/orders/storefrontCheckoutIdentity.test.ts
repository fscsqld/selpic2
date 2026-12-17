import { describe, expect, it } from 'vitest'
import {
  checkoutRequestOriginAllowed,
  isValidCheckoutEmail,
  normalizeCheckoutEmail,
} from './storefrontCheckoutIdentity'

describe('storefront checkout identity helpers', () => {
  it('accepts a normal checkout email and rejects incomplete values', () => {
    expect(normalizeCheckoutEmail('  Buyer@Example.COM ')).toBe('buyer@example.com')
    expect(isValidCheckoutEmail('buyer@example.com')).toBe(true)
    expect(isValidCheckoutEmail('')).toBe(false)
    expect(isValidCheckoutEmail('not-an-email')).toBe(false)
  })

  it('allows same-host checkout origins and missing Origin', () => {
    const sameHost = new Request('http://localhost:3005/api/orders/checkout-bank', {
      method: 'POST',
      headers: { host: 'localhost:3005', origin: 'http://localhost:3005' },
    })
    const missingOrigin = new Request('http://localhost:3005/api/orders/checkout-bank', {
      method: 'POST',
      headers: { host: 'localhost:3005' },
    })
    expect(checkoutRequestOriginAllowed(sameHost)).toBe(true)
    expect(checkoutRequestOriginAllowed(missingOrigin)).toBe(true)
  })

  it('rejects a cross-site Origin on checkout POST', () => {
    const crossSite = new Request('http://localhost:3005/api/stripe/checkout', {
      method: 'POST',
      headers: { host: 'localhost:3005', origin: 'https://evil.example' },
    })
    expect(checkoutRequestOriginAllowed(crossSite)).toBe(false)
  })
})
