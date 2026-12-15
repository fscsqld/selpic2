import { describe, expect, it } from 'vitest'
import {
  authRowToShopProfileSeed,
  contactFieldsFromAuthMetadata,
  countsTowardVipSummary,
  isAuthVipCustomerCandidate,
  isCompanyAdminEmail,
  isTestCustomerEmail,
  mergeShopProfileContact,
} from './authCustomerRoster'

describe('authCustomerRoster', () => {
  it('classifies company admins and test customers', () => {
    expect(isCompanyAdminEmail('jimmy@selpic.com.au')).toBe(true)
    expect(isCompanyAdminEmail('info@selpic.com.au')).toBe(true)
    expect(isTestCustomerEmail('fscsqld@gmail.com')).toBe(true)
    expect(isTestCustomerEmail('mahalakshmi0108@gmail.com')).toBe(false)
  })

  it('VIP candidates exclude company admins but include real and test customers', () => {
    expect(
      isAuthVipCustomerCandidate({ id: '1', email: 'mahalakshmi0108@gmail.com' })
    ).toBe(true)
    expect(
      isAuthVipCustomerCandidate({ id: '2', email: 'fscsqld@gmail.com' })
    ).toBe(true)
    expect(
      isAuthVipCustomerCandidate({ id: '3', email: 'jimmy@selpic.com.au' })
    ).toBe(false)
  })

  it('summary counts exclude admins and test emails', () => {
    expect(countsTowardVipSummary('christine9763@hotmail.com')).toBe(true)
    expect(countsTowardVipSummary('fscsqld@gmail.com')).toBe(false)
    expect(countsTowardVipSummary('info@selpic.com.au')).toBe(false)
  })

  it('reads phone/address from Auth user_metadata', () => {
    expect(
      contactFieldsFromAuthMetadata({
        phone: ' +61 412 345 678 ',
        address: ' 1 Example St, Brisbane QLD 4000 ',
      })
    ).toEqual({
      phone: '+61 412 345 678',
      address: '1 Example St, Brisbane QLD 4000',
    })
    expect(contactFieldsFromAuthMetadata({})).toEqual({ phone: '', address: '' })
    expect(contactFieldsFromAuthMetadata(null)).toEqual({ phone: '', address: '' })
  })

  it('fills blank shop contact from Auth without wiping existing values', () => {
    expect(
      mergeShopProfileContact(
        { phone: '', address: '' },
        { phone: '+61 400 000 000', address: 'Auth Address' }
      )
    ).toEqual({ phone: '+61 400 000 000', address: 'Auth Address' })
    expect(
      mergeShopProfileContact(
        { phone: '+61 411 111 111', address: 'Profile Address' },
        { phone: '+61 400 000 000', address: 'Auth Address' }
      )
    ).toEqual({ phone: '+61 411 111 111', address: 'Profile Address' })
    expect(
      mergeShopProfileContact(
        { phone: '+61 411 111 111', address: '' },
        { phone: '', address: 'Auth Address' }
      )
    ).toEqual({ phone: '+61 411 111 111', address: 'Auth Address' })
  })

  it('maps Auth roster rows into shop profile seeds with contact', () => {
    expect(
      authRowToShopProfileSeed({
        id: 'uuid-1',
        email: 'Customer@Example.com',
        created_at: '2026-01-01T00:00:00.000Z',
        user_metadata: {
          full_name: 'Casey Customer',
          phone: '+61 422 222 222',
          address: '2 Test Rd, Sydney NSW 2000',
        },
      })
    ).toEqual({
      id: 'uuid-1',
      email: 'customer@example.com',
      name: 'Casey Customer',
      createdAt: '2026-01-01T00:00:00.000Z',
      phone: '+61 422 222 222',
      address: '2 Test Rd, Sydney NSW 2000',
    })
  })
})
