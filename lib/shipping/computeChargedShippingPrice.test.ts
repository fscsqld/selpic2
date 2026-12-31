import { describe, expect, it } from 'vitest'
import {
  chargedShippingContextForCart,
  computeChargedShippingPrice,
  describeVipFreeShippingForCart,
  resolveExpressSurchargeBaselineListPrice,
} from './computeChargedShippingPrice'
import {
  resolveMarketSUntrackedLetterCheckoutOption,
  resolveMarketSUntrackedLetterPricingOption,
  MARKET_S_UNTRACKED_LETTER_PRICE,
} from './marketSLetterOption'

describe('computeChargedShippingPrice', () => {
  const freeOff = { enabled: false, threshold: 70 }
  const freeOn = { enabled: true, threshold: 70 }
  const liveOptions = [
    { id: 'tracked-letter', name: 'Tracked Letter', price: 8.1, isActive: true },
    { id: 'express-post', name: 'Express Post', price: 15.2, isActive: true },
    { id: 'parcel-post', name: 'Parcel Post (Goods)', price: 11.7, isActive: true },
  ]
  const letterCartContext = chargedShippingContextForCart(false, liveOptions)
  const parcelCartContext = chargedShippingContextForCart(true, liveOptions)

  it('charges Market S untracked letter at the AusPost large-letter ≤125g rate when free-ship is off', () => {
    const option = resolveMarketSUntrackedLetterPricingOption(null, true)
    expect(computeChargedShippingPrice(option, 10, freeOff, false)).toBe(MARKET_S_UNTRACKED_LETTER_PRICE)
    expect(
      computeChargedShippingPrice(resolveMarketSUntrackedLetterCheckoutOption(null, true), 10, freeOff, false)
    ).toBe(MARKET_S_UNTRACKED_LETTER_PRICE)
  })

  it('makes Market S letter fully free when the Admin threshold is met', () => {
    const option = resolveMarketSUntrackedLetterPricingOption(null, true)
    expect(computeChargedShippingPrice(option, 80, freeOn, false)).toBe(0)
  })

  it('makes Market S letter fully free at threshold even if the legacy letter-only flag is off', () => {
    const option = resolveMarketSUntrackedLetterPricingOption(null, false)
    expect(computeChargedShippingPrice(option, 80, freeOn, false)).toBe(0)
  })

  it('charges the CMS-edited Market S letter price below the threshold', () => {
    const option = resolveMarketSUntrackedLetterPricingOption(
      { id: 'market-s-untracked-letter', price: 4.2 },
      false
    )
    expect(computeChargedShippingPrice(option, 10, freeOff, false)).toBe(4.2)
    expect(computeChargedShippingPrice(option, 69.99, freeOn, false)).toBe(4.2)
  })

  it('returns 0 for VIP free shipping without a baseline and for alwaysFree options', () => {
    expect(
      computeChargedShippingPrice(resolveMarketSUntrackedLetterPricingOption(null, true), 10, freeOff, true)
    ).toBe(0)
    expect(
      computeChargedShippingPrice(
        { id: 'pickup', name: 'Click & Collect', price: 0, alwaysFree: true },
        10,
        freeOff,
        false
      )
    ).toBe(0)
    expect(
      computeChargedShippingPrice(
        { id: 'promo-delivery', name: 'Promo Delivery', price: 20, alwaysFree: true },
        10,
        freeOff,
        true,
        parcelCartContext
      )
    ).toBe(0)
  })

  it('makes letter, tracked, and parcel options fully free at the threshold', () => {
    expect(
      computeChargedShippingPrice(
        { id: 'standard-letter', name: 'Standard Letter', price: 3.7, freeShippingWhenThresholdMet: true },
        70,
        freeOn,
        false
      )
    ).toBe(0)
    expect(
      computeChargedShippingPrice(
        { id: 'parcel-post', name: 'Parcel Post (Goods)', price: 11.7, discountWhenThresholdMet: 2.4 },
        70,
        freeOn,
        false
      )
    ).toBe(0)
    expect(
      computeChargedShippingPrice(
        { id: 'tracked-letter', name: 'Tracked Letter', price: 8.1, discountWhenThresholdMet: 2.4 },
        74.74,
        freeOn,
        false
      )
    ).toBe(0)
  })

  it('charges only the Express difference when the threshold is met', () => {
    expect(letterCartContext.expressSurchargeBaselinePrice).toBe(8.1)
    expect(parcelCartContext.expressSurchargeBaselinePrice).toBe(11.7)
    expect(
      computeChargedShippingPrice(
        { id: 'express-post', name: 'Express Post', price: 15.2, discountWhenThresholdMet: 2.4 },
        126.74,
        freeOn,
        false,
        parcelCartContext
      )
    ).toBe(3.5)
    expect(
      computeChargedShippingPrice(
        { id: 'express-post', name: 'Express Post', price: 15.2 },
        71.4,
        freeOn,
        false,
        letterCartContext
      )
    ).toBe(7.1)
  })

  it('uses CMS-edited Express and regular tracked list prices for the surcharge', () => {
    const edited = chargedShippingContextForCart(true, [
      { id: 'parcel-post', name: 'Parcel Post (Goods)', price: 12.4, isActive: true },
      { id: 'express-post', name: 'Express Post', price: 16.8, isActive: true },
    ])
    expect(
      computeChargedShippingPrice(
        { id: 'express-post', name: 'Express Post', price: 16.8 },
        80,
        freeOn,
        false,
        edited
      )
    ).toBe(4.4)
  })

  it('does not charge a negative Express surcharge', () => {
    expect(
      computeChargedShippingPrice(
        { id: 'express-post', name: 'Express Post', price: 10 },
        80,
        freeOn,
        false,
        { expressSurchargeBaselinePrice: 11.7 }
      )
    ).toBe(0)
  })

  it('keeps list prices when the threshold is not met', () => {
    expect(
      computeChargedShippingPrice(
        { id: 'parcel-post', name: 'Parcel Post (Goods)', price: 11.7, discountWhenThresholdMet: 2.4 },
        69.99,
        freeOn,
        false
      )
    ).toBe(11.7)
    expect(
      computeChargedShippingPrice(
        { id: 'express-post', name: 'Express Post', price: 15.2 },
        69.99,
        freeOn,
        false,
        parcelCartContext
      )
    ).toBe(15.2)
    expect(
      computeChargedShippingPrice(
        { id: 'standard-letter', name: 'Standard Letter', price: 3.7, freeShippingWhenThresholdMet: true },
        10,
        freeOn,
        false
      )
    ).toBe(3.7)
  })

  it('falls back from Tracked Letter to Parcel Post on letter carts', () => {
    expect(
      resolveExpressSurchargeBaselineListPrice({
        requiresParcel: false,
        options: [
          { id: 'tracked-letter', name: 'Tracked Letter', price: 8.1, isActive: false },
          { id: 'parcel-post', name: 'Parcel Post (Goods)', price: 11.7, isActive: true },
        ],
      })
    ).toBe(11.7)
  })
})

describe('VIP free shipping', () => {
  const freeOn = { enabled: true, threshold: 70 }
  const standard = { id: 'standard-letter', name: 'Standard Letter', price: 3.7, isActive: true }
  const tracked = { id: 'tracked-letter', name: 'Tracked Letter', price: 5.6, isActive: true }
  const parcel = { id: 'parcel-post', name: 'Parcel Post (Goods)', price: 11.7, isActive: true }
  const express = { id: 'express-post', name: 'Express Post', price: 15.2, isActive: true }
  const pickup = { id: 'local-pickup', name: 'Click & Collect', price: 0, isActive: true, type: 'pickup' as const }
  const options = [standard, tracked, parcel, express, pickup]
  const letterCart = chargedShippingContextForCart(false, options)
  const parcelCart = chargedShippingContextForCart(true, options)
  const vip = (option: typeof standard | typeof pickup, subtotal: number, context = letterCart) =>
    computeChargedShippingPrice(option, subtotal, freeOn, true, context)

  it('covers up to Tracked Letter on letter carts and charges the difference above it', () => {
    expect(vip(standard, 10)).toBe(0)
    expect(computeChargedShippingPrice(resolveMarketSUntrackedLetterPricingOption(null, true), 10, freeOn, true, letterCart)).toBe(0)
    expect(vip(tracked, 10)).toBe(0)
    expect(vip(parcel, 69.99)).toBe(6.1)
    expect(vip(express, 10)).toBe(9.6)
    expect(vip(pickup, 10)).toBe(0)
  })

  it('covers up to Parcel Post on parcel carts', () => {
    expect(vip(parcel, 10, parcelCart)).toBe(0)
    expect(vip(express, 10, parcelCart)).toBe(3.5)
    expect(vip(pickup, 10, parcelCart)).toBe(0)
  })

  it('uses the lower of the VIP and threshold prices', () => {
    expect(vip(parcel, 70)).toBe(0)
    expect(vip(express, 70)).toBe(9.6)
    expect(vip(express, 100, parcelCart)).toBe(3.5)
    for (const context of [letterCart, parcelCart]) {
      for (const option of options) {
        for (const subtotal of [0, 69.99, 70, 500]) {
          expect(vip(option, subtotal, context)).toBeLessThanOrEqual(
            computeChargedShippingPrice(option, subtotal, freeOn, false, context)
          )
        }
      }
    }
  })

  it('still applies when threshold free shipping is off', () => {
    const freeOff = { enabled: false, threshold: 70 }
    expect(computeChargedShippingPrice(tracked, 200, freeOff, true, letterCart)).toBe(0)
    expect(computeChargedShippingPrice(parcel, 200, freeOff, true, letterCart)).toBe(6.1)
  })

  it('follows CMS price edits and applies to custom options', () => {
    const edited = chargedShippingContextForCart(false, [{ ...tracked, price: 6.05 }, parcel])
    expect(vip({ id: 'custom-courier', name: 'Courier', price: 20, isActive: true }, 10, edited)).toBe(13.95)
  })

  it('falls back to Parcel Post, then to full cover when no regular option exists', () => {
    const noTracked = chargedShippingContextForCart(false, [{ ...tracked, isActive: false }, parcel, express])
    expect(vip(parcel, 10, noTracked)).toBe(0)
    expect(vip(express, 10, noTracked)).toBe(3.5)
    const expressOnly = chargedShippingContextForCart(true, [express])
    expect(vip(express, 10, expressOnly)).toBe(0)
    expect(vip(express, 100, expressOnly)).toBe(0)
  })

  it('names the covered service for the cart', () => {
    expect(describeVipFreeShippingForCart({ requiresParcel: false, options })).toContain('Tracked Letter')
    expect(describeVipFreeShippingForCart({ requiresParcel: true, options })).toContain('Parcel Post (Goods)')
    expect(
      describeVipFreeShippingForCart({ requiresParcel: false, options: [{ ...tracked, isActive: false }, parcel] })
    ).toContain('Parcel Post (Goods)')
    expect(describeVipFreeShippingForCart({ requiresParcel: true, options: [] })).toContain('regular delivery')
    const cart = { requiresParcel: false, options, freeShipping: freeOn }
    expect(describeVipFreeShippingForCart({ ...cart, subtotal: 69.99 })).toContain('Tracked Letter')
    expect(describeVipFreeShippingForCart({ ...cart, subtotal: 70 })).toContain('Regular delivery is free')
  })
})
