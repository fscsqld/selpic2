import { describe, expect, it } from 'vitest'
import {
  cartPrefersTrackedLetterOverUntracked,
  getCartShippingRequirement,
  isShippingOptionCompatible,
  mergeShippingOptionsForCart,
  MIXED_LETTER_MAX_STICKER_SHEETS,
  preferredMarketSLetterOptionId,
  preferredDefaultShippingOptionId,
  cartQualifiesForFreeTrackedDefault,
  TRACKED_LETTER_OPTION_ID,
} from './productShippingEligibility'
import {
  MARKET_S_UNTRACKED_LETTER_OPTION_ID,
  MARKET_S_UNTRACKED_LETTER_PRICE,
} from './marketSLetterOption'

const letter = { id: 'standard-letter', name: 'Standard Letter', type: 'delivery' as const }
const trackedLetter = { id: 'tracked-letter', name: 'Tracked Letter', type: 'delivery' as const }
const parcel = { id: 'parcel-post', name: 'Parcel Post (Goods)', type: 'delivery' as const }
const pickup = { id: 'click-collect-mansfield', name: 'Click & Collect', type: 'pickup' as const }

const maskSingle = {
  category: 'HotGoods',
  subcategory: 'Single Item',
  isHotGoods: true,
  price: 7.5,
  shippingWeightGrams: 40,
}

const highValuePack = {
  category: 'HotGoods',
  subcategory: 'Single Item',
  isHotGoods: true,
  price: 21.95,
}

const familyBundle = {
  category: 'HotGoods',
  subcategory: 'Family Bundle',
  isHotGoods: true,
}

const sticker = { category: 'Stickers', price: 3.4, shippingWeightGrams: 20 }
const stamp = { category: 'Stamps' }
const sunscreen = { category: 'HotGoods', subcategory: 'Sunscreen', isHotGoods: true }

describe('Market S shipping dual-rate', () => {
  it('allows untracked letter for 1–3 mask singles packed at or under 20 mm', () => {
    const req = getCartShippingRequirement([{ product: maskSingle, quantity: 3 }])
    expect(req.allowUntrackedMaskLetter).toBe(true)
    expect(req.requiresParcel).toBe(false)
    expect(req.maskSingleQuantity).toBe(3)
    expect(req.stickerSheetQuantity).toBe(0)
    expect(req.packedThicknessMm).toBe(15)

    const options = mergeShippingOptionsForCart([letter, trackedLetter, parcel, pickup], req)
    expect(options.map((option) => option.id)).toEqual([
      MARKET_S_UNTRACKED_LETTER_OPTION_ID,
      'tracked-letter',
      'parcel-post',
      'click-collect-mansfield',
    ])
    const synthetic = options[0] as {
      alwaysFree?: boolean
      freeShippingWhenThresholdMet?: boolean
      price: number
    }
    expect(synthetic.alwaysFree).toBe(false)
    expect(synthetic.freeShippingWhenThresholdMet).toBe(true)
    expect(synthetic.price).toBe(MARKET_S_UNTRACKED_LETTER_PRICE)
    expect(isShippingOptionCompatible(letter, req)).toBe(false)
    expect(isShippingOptionCompatible(trackedLetter, req)).toBe(true)
  })

  it('hides Tracked Letter when Family Bundle forces parcel', () => {
    const req = getCartShippingRequirement([{ product: familyBundle, quantity: 1 }])
    expect(req.requiresParcel).toBe(true)
    expect(isShippingOptionCompatible(trackedLetter, req)).toBe(false)
    expect(isShippingOptionCompatible(parcel, req)).toBe(true)
  })

  it('prefers Tracked Letter default when a Single Item unit price is ≥ $20 (e.g. 1+1)', () => {
    expect(
      cartPrefersTrackedLetterOverUntracked([{ product: { ...highValuePack, price: 22 }, quantity: 1 }])
    ).toBe(true)
    expect(
      cartPrefersTrackedLetterOverUntracked([{ product: { ...maskSingle, price: 8 }, quantity: 1 }])
    ).toBe(false)
    expect(
      cartPrefersTrackedLetterOverUntracked([
        {
          product: {
            ...maskSingle,
            name: 'DERMAFIX Perfect Real Performance Real Collagen Mask 1+1 Duo Pack',
            price: 19.99,
          },
          quantity: 1,
        },
      ])
    ).toBe(true)
    expect(
      cartPrefersTrackedLetterOverUntracked([
        {
          product: {
            ...maskSingle,
            name: 'DERMAFIX Perfect Real Performance Real Collagen Mask',
            price: 19.99,
          },
          quantity: 1,
        },
      ])
    ).toBe(false)
    expect(
      cartPrefersTrackedLetterOverUntracked([
        { product: maskSingle, quantity: 1 },
        { product: { ...sticker, price: 22.99 }, quantity: 1 },
      ])
    ).toBe(false)
    expect(preferredMarketSLetterOptionId(true)).toBe(TRACKED_LETTER_OPTION_ID)
    expect(preferredMarketSLetterOptionId(false)).toBe(MARKET_S_UNTRACKED_LETTER_OPTION_ID)
  })

  it('keeps one high-value 1+1 / 3-pack on letter and forces parcel from qty 2', () => {
    const one = getCartShippingRequirement([{ product: highValuePack, quantity: 1 }])
    expect(one.allowUntrackedMaskLetter).toBe(true)
    expect(one.requiresParcel).toBe(false)
    expect(one.highValueMaskSingleQuantity).toBe(1)
    expect(isShippingOptionCompatible(trackedLetter, one)).toBe(true)
    expect(
      preferredDefaultShippingOptionId({
        requirement: one,
        preferTrackedLetter: true,
        freeTrackedDefault: false,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: [
          MARKET_S_UNTRACKED_LETTER_OPTION_ID,
          'tracked-letter',
          'parcel-post',
        ],
      })
    ).toBe(TRACKED_LETTER_OPTION_ID)

    const two = getCartShippingRequirement([{ product: highValuePack, quantity: 2 }])
    expect(two.allowUntrackedMaskLetter).toBe(false)
    expect(two.requiresParcel).toBe(true)
    expect(two.highValueMaskSingleQuantity).toBe(2)
    expect(isShippingOptionCompatible(trackedLetter, two)).toBe(false)
    expect(isShippingOptionCompatible(parcel, two)).toBe(true)
    expect(
      preferredDefaultShippingOptionId({
        requirement: two,
        preferTrackedLetter: true,
        freeTrackedDefault: false,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: ['express-post', 'parcel-post'],
      })
    ).toBe('parcel-post')

    const mixedHighValue = getCartShippingRequirement([
      { product: { ...highValuePack, price: 21 }, quantity: 1 },
      { product: highValuePack, quantity: 1 },
    ])
    expect(mixedHighValue.requiresParcel).toBe(true)
    expect(mixedHighValue.highValueMaskSingleQuantity).toBe(2)

    const oneHighPlusCheap = getCartShippingRequirement([
      { product: highValuePack, quantity: 1 },
      { product: maskSingle, quantity: 1 },
    ])
    expect(oneHighPlusCheap.allowUntrackedMaskLetter).toBe(true)
    expect(oneHighPlusCheap.highValueMaskSingleQuantity).toBe(1)
  })

  it('keeps 1+1 / 3-pack on tracked letter after a sale price drops under $20', () => {
    const saleDuo = {
      ...maskSingle,
      name: 'DERMAFIX Perfect Real Performance Real Collagen Mask 1+1 Duo Pack',
      price: 19.99,
    }
    const saleThreePack = {
      ...maskSingle,
      name: 'DERMAFIX Perfect Real Performance Collagen Mask 3-Pack Discovery Set',
      price: 19.5,
    }
    const oneDuo = getCartShippingRequirement([{ product: saleDuo, quantity: 1 }])
    expect(oneDuo.allowUntrackedMaskLetter).toBe(true)
    expect(oneDuo.highValueMaskSingleQuantity).toBe(1)
    expect(
      preferredDefaultShippingOptionId({
        requirement: oneDuo,
        preferTrackedLetter: cartPrefersTrackedLetterOverUntracked([
          { product: saleDuo, quantity: 1 },
        ]),
        freeTrackedDefault: false,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: [
          MARKET_S_UNTRACKED_LETTER_OPTION_ID,
          'tracked-letter',
          'parcel-post',
        ],
      })
    ).toBe(TRACKED_LETTER_OPTION_ID)

    const twoDuo = getCartShippingRequirement([{ product: saleDuo, quantity: 2 }])
    expect(twoDuo.allowUntrackedMaskLetter).toBe(false)
    expect(twoDuo.requiresParcel).toBe(true)
    expect(twoDuo.highValueMaskSingleQuantity).toBe(2)

    const oneThreePack = getCartShippingRequirement([{ product: saleThreePack, quantity: 1 }])
    expect(oneThreePack.highValueMaskSingleQuantity).toBe(1)
    expect(
      cartPrefersTrackedLetterOverUntracked([{ product: saleThreePack, quantity: 1 }])
    ).toBe(true)

    const unnamedSale = getCartShippingRequirement([
      { product: { ...maskSingle, price: 19.99 }, quantity: 2 },
    ])
    expect(unnamedSale.allowUntrackedMaskLetter).toBe(true)
    expect(unnamedSale.highValueMaskSingleQuantity).toBe(0)
  })

  it('keeps cheap mask singles on untracked letter even when qty 3 exceeds $20', () => {
    expect(
      cartPrefersTrackedLetterOverUntracked(
        [{ product: { ...maskSingle, price: 7.5 }, quantity: 3 }],
        22.5
      )
    ).toBe(false)
    expect(
      cartPrefersTrackedLetterOverUntracked(
        [
          { product: { ...maskSingle, price: 7.5 }, quantity: 2 },
          { product: { ...highValuePack, price: 21.95 }, quantity: 1 },
        ],
        36.95
      )
    ).toBe(true)
    const cheapThree = getCartShippingRequirement([{ product: maskSingle, quantity: 3 }])
    expect(cheapThree.allowUntrackedMaskLetter).toBe(true)
    expect(
      preferredDefaultShippingOptionId({
        requirement: cheapThree,
        preferTrackedLetter: false,
        freeTrackedDefault: false,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: [
          MARKET_S_UNTRACKED_LETTER_OPTION_ID,
          'tracked-letter',
          'parcel-post',
        ],
      })
    ).toBe(MARKET_S_UNTRACKED_LETTER_OPTION_ID)
  })

  it('defaults free-shipping letter carts to Tracked Letter and parcel carts to Parcel Post', () => {
    const stickerReq = getCartShippingRequirement([{ product: sticker, quantity: 21 }])
    const marketSReq = getCartShippingRequirement([{ product: maskSingle, quantity: 3 }])
    const parcelReq = getCartShippingRequirement([{ product: familyBundle, quantity: 2 }])
    const letterIds = ['standard-letter', 'tracked-letter', 'express-post', 'parcel-post']
    const marketSIds = [
      MARKET_S_UNTRACKED_LETTER_OPTION_ID,
      'tracked-letter',
      'express-post',
      'parcel-post',
    ]
    const parcelIds = ['express-post', 'parcel-post']

    expect(
      cartQualifiesForFreeTrackedDefault({
        merchandiseSubtotal: 71.4,
        freeShippingEnabled: true,
        freeShippingThreshold: 70,
      })
    ).toBe(true)
    expect(
      preferredDefaultShippingOptionId({
        requirement: stickerReq,
        preferTrackedLetter: false,
        freeTrackedDefault: true,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: letterIds,
      })
    ).toBe(TRACKED_LETTER_OPTION_ID)
    expect(
      preferredDefaultShippingOptionId({
        requirement: marketSReq,
        preferTrackedLetter: false,
        freeTrackedDefault: true,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: marketSIds,
      })
    ).toBe(TRACKED_LETTER_OPTION_ID)
    expect(
      preferredDefaultShippingOptionId({
        requirement: parcelReq,
        preferTrackedLetter: false,
        freeTrackedDefault: true,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: parcelIds,
      })
    ).toBe('parcel-post')
  })

  it('keeps paid-cart defaults on Standard Letter or untracked Market S letter', () => {
    const stickerReq = getCartShippingRequirement([{ product: sticker, quantity: 2 }])
    const marketSReq = getCartShippingRequirement([{ product: maskSingle, quantity: 2 }])
    expect(
      preferredDefaultShippingOptionId({
        requirement: stickerReq,
        preferTrackedLetter: false,
        freeTrackedDefault: false,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: ['standard-letter', 'tracked-letter', 'parcel-post'],
      })
    ).toBe('standard-letter')
    expect(
      preferredDefaultShippingOptionId({
        requirement: marketSReq,
        preferTrackedLetter: false,
        freeTrackedDefault: false,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: [
          MARKET_S_UNTRACKED_LETTER_OPTION_ID,
          'tracked-letter',
          'parcel-post',
        ],
      })
    ).toBe(MARKET_S_UNTRACKED_LETTER_OPTION_ID)
    expect(
      preferredDefaultShippingOptionId({
        requirement: marketSReq,
        preferTrackedLetter: true,
        freeTrackedDefault: false,
        configuredDefaultId: 'standard-letter',
        availableOptionIds: [
          MARKET_S_UNTRACKED_LETTER_OPTION_ID,
          'tracked-letter',
          'parcel-post',
        ],
      })
    ).toBe(TRACKED_LETTER_OPTION_ID)
  })

  it('keeps the Market S letter when extra sticker cart units are added', () => {
    const three = getCartShippingRequirement([
      { product: maskSingle, quantity: 1 },
      { product: sticker, quantity: MIXED_LETTER_MAX_STICKER_SHEETS },
    ])
    expect(three.allowUntrackedMaskLetter).toBe(true)
    expect(three.requiresParcel).toBe(false)
    expect(three.stickerSheetQuantity).toBe(3)
    expect(three.packedThicknessMm).toBe(5 + 3)

    const four = getCartShippingRequirement([
      { product: maskSingle, quantity: 1 },
      { product: sticker, quantity: MIXED_LETTER_MAX_STICKER_SHEETS + 1 },
    ])
    expect(four.allowUntrackedMaskLetter).toBe(true)
    expect(four.requiresParcel).toBe(false)
    expect(four.stickerSheetQuantity).toBe(4)
    expect(four.totalWeightGrams).toBe(40 + 80)
    expect(isShippingOptionCompatible(trackedLetter, four)).toBe(true)
  })

  it('still forces parcel for a mixed cart that exceeds letter thickness or weight', () => {
    const thick = getCartShippingRequirement([
      { product: maskSingle, quantity: 3 },
      { product: sticker, quantity: 6 },
    ])
    expect(thick.packedThicknessMm).toBe(15 + 6)
    expect(thick.allowUntrackedMaskLetter).toBe(false)
    expect(thick.requiresParcel).toBe(true)

    const heavy = getCartShippingRequirement([
      { product: maskSingle, quantity: 1 },
      { product: sticker, quantity: 24 },
    ])
    expect(heavy.totalWeightGrams).toBe(40 + 480)
    expect(heavy.allowUntrackedMaskLetter).toBe(false)
    expect(heavy.requiresParcel).toBe(true)
  })

  it('forces parcel for stamps + Market S (non-sticker letter goods)', () => {
    const req = getCartShippingRequirement([
      { product: maskSingle, quantity: 1 },
      { product: stamp, quantity: 1 },
    ])
    expect(req.allowUntrackedMaskLetter).toBe(false)
    expect(req.requiresParcel).toBe(true)
  })

  it('forces parcel for 4+ singles, Family Bundle, and thick packs', () => {
    expect(getCartShippingRequirement([{ product: maskSingle, quantity: 4 }]).requiresParcel).toBe(
      true
    )
    expect(
      getCartShippingRequirement([{ product: familyBundle, quantity: 1 }]).requiresParcel
    ).toBe(true)
    expect(
      getCartShippingRequirement([
        {
          product: { ...maskSingle, shippingThicknessMm: 8 },
          quantity: 3,
        },
      ]).requiresParcel
    ).toBe(true)
    expect(
      getCartShippingRequirement([
        { product: { ...maskSingle, shippingWeightGrams: 200 }, quantity: 3 },
      ]).requiresParcel
    ).toBe(true)
    expect(
      getCartShippingRequirement([{ product: sunscreen, quantity: 1 }]).requiresParcel
    ).toBe(true)
  })

  it('keeps sticker-only carts on CMS letter and hides the Market S synthetic rate', () => {
    const req = getCartShippingRequirement([{ product: sticker, quantity: 2 }])
    expect(req.allowUntrackedMaskLetter).toBe(false)
    expect(req.requiresParcel).toBe(false)
    const options = mergeShippingOptionsForCart([letter, parcel, pickup], req)
    expect(options.map((option) => option.id)).toEqual([
      'standard-letter',
      'parcel-post',
      'click-collect-mansfield',
    ])
  })

  it('uses Admin CMS price for Market S letter when the CMS row is present', () => {
    const req = getCartShippingRequirement([{ product: maskSingle, quantity: 1 }])
    const cmsRow = {
      id: MARKET_S_UNTRACKED_LETTER_OPTION_ID,
      name: 'Untracked letter (Market S singles)',
      price: 4.2,
      type: 'delivery' as const,
    }
    const options = mergeShippingOptionsForCart([cmsRow, parcel, pickup], req, {
      marketSLetterFreeWhenThresholdMet: true,
    })
    expect(options[0]?.id).toBe(MARKET_S_UNTRACKED_LETTER_OPTION_ID)
    expect((options[0] as { price: number }).price).toBe(4.2)
  })

  it('honours Admin toggle for Market S letter free-at-threshold on the synthetic row', () => {
    const req = getCartShippingRequirement([{ product: maskSingle, quantity: 1 }])
    const on = mergeShippingOptionsForCart([parcel, pickup], req, {
      marketSLetterFreeWhenThresholdMet: true,
    })
    const off = mergeShippingOptionsForCart([parcel, pickup], req, {
      marketSLetterFreeWhenThresholdMet: false,
    })
    expect((on[0] as { freeShippingWhenThresholdMet?: boolean }).freeShippingWhenThresholdMet).toBe(
      true
    )
    expect(
      (off[0] as { freeShippingWhenThresholdMet?: boolean }).freeShippingWhenThresholdMet
    ).toBe(false)
  })

  it('always keeps Click & Collect available', () => {
    for (const lines of [
      [{ product: sticker, quantity: 1 }],
      [{ product: maskSingle, quantity: 2 }],
      [{ product: familyBundle, quantity: 1 }],
      [
        { product: maskSingle, quantity: 1 },
        { product: sticker, quantity: 2 },
      ],
    ]) {
      const req = getCartShippingRequirement(lines)
      const options = mergeShippingOptionsForCart([letter, parcel, pickup], req)
      expect(options.some((o) => o.id === 'click-collect-mansfield')).toBe(true)
    }
  })
})
