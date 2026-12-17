import { describe, expect, it } from 'vitest'
import {
  getFreeShippingAddOnOffers,
  getFreeShippingGapState,
  type FreeShippingCatalogProduct,
} from './freeShippingProximity'

const freeOn = { enabled: true, threshold: 70 }
const shippingOptions = [
  { id: 'standard-letter', name: 'Standard Letter', price: 3.7, isActive: true, type: 'delivery' as const },
  { id: 'tracked-letter', name: 'Tracked Letter', price: 8.1, isActive: true, type: 'delivery' as const },
  { id: 'parcel-post', name: 'Parcel Post (Goods)', price: 11.7, isActive: true, type: 'delivery' as const },
  { id: 'express-post', name: 'Express Post', price: 15.2, isActive: true, type: 'delivery' as const },
  {
    id: 'market-s-untracked-letter',
    name: 'Market S Untracked Letter',
    price: 3.7,
    isActive: true,
    type: 'delivery' as const,
  },
]

const mask: FreeShippingCatalogProduct = {
  id: 'mask-hyal',
  name: 'Hyal Collagen Mask',
  price: 7.5,
  category: 'HotGoods',
  subcategory: 'Single Item',
  isHotGoods: true,
  inStock: true,
  stockQuantity: 20,
  shippingClass: 'letter',
  shippingWeightGrams: 40,
}

const sticker: FreeShippingCatalogProduct = {
  id: 'happy-bear',
  name: 'Happy Bear',
  price: 3.4,
  category: 'Stickers',
  subcategory: 'Basic',
  inStock: true,
  stockQuantity: 40,
  shippingClass: 'letter',
  shippingWeightGrams: 20,
}

const threePack: FreeShippingCatalogProduct = {
  id: 'mask-3pack',
  name: 'Collagen Mask 3-Pack',
  price: 21,
  category: 'HotGoods',
  subcategory: 'Single Item',
  isHotGoods: true,
  inStock: true,
  stockQuantity: 10,
  shippingClass: 'letter',
  shippingWeightGrams: 40,
}

const eightPack: FreeShippingCatalogProduct = {
  id: 'mask-8pack',
  name: 'DERMAFIX Perfect Real Performance Cica Collagen Mask (Box of 8)',
  price: 52,
  category: 'HotGoods',
  subcategory: 'Family Bundle',
  isHotGoods: true,
  inStock: true,
  stockQuantity: 5,
  shippingClass: 'parcel',
  shippingWeightGrams: 280,
}

const realDuo: FreeShippingCatalogProduct = {
  id: 'duo-real',
  name: 'DERMAFIX Perfect Real Performance Real Collagen Mask 1+1 Duo Pack',
  price: 21.95,
  category: 'HotGoods',
  subcategory: 'Single Item',
  isHotGoods: true,
  inStock: true,
  stockQuantity: 20,
  shippingClass: 'letter',
  shippingWeightGrams: 60,
}

const vitaDuo: FreeShippingCatalogProduct = {
  ...realDuo,
  id: 'duo-vita',
  name: 'DERMAFIX Perfect Real Performance Vita Collagen Mask 1+1 Duo Pack',
}

const cicaDuo: FreeShippingCatalogProduct = {
  ...realDuo,
  id: 'duo-cica',
  name: 'DERMAFIX Perfect Real Performance Cica Collagen Mask 1+1 Duo Pack',
}

const ironOn: FreeShippingCatalogProduct = {
  id: 'iron-on',
  name: 'Premium Iron-On Fabric Name Labels',
  price: 6.2,
  category: 'Stickers',
  subcategory: 'Premium',
  inStock: true,
  stockQuantity: 100,
  enableStickerPackOptions: true,
  stickerSheetBundles: [
    { id: '1', sheets: 1, price: 6.2, label: '24 labels (1 sheet)' },
    { id: '2', sheets: 2, price: 10.98, label: '48 labels (2 sheets)' },
    { id: '4', sheets: 4, price: 19.89, label: '96 labels (4 sheets)' },
  ],
  shippingClass: 'letter',
  shippingWeightGrams: 20,
}

const oosSticker: FreeShippingCatalogProduct = {
  ...sticker,
  id: 'oos-sticker',
  name: 'Sold Out Sticker',
  stockQuantity: 0,
  inStock: false,
}

const starterKit: FreeShippingCatalogProduct = {
  id: 'starter-kit',
  name: 'DERMAFIX 4-Variety Collagen Mask Discovery Starter Kit (4 Sheets)',
  price: 29.5,
  category: 'HotGoods',
  subcategory: 'Family Bundle',
  isHotGoods: true,
  inStock: true,
  stockQuantity: 15,
  shippingClass: 'parcel',
  shippingWeightGrams: 120,
}

const closedPreorder: FreeShippingCatalogProduct = {
  ...mask,
  id: 'sulwhasoo',
  name: 'Sulwhasoo Cream Mask',
  price: 22.5,
  stockQuantity: 0,
  inStock: false,
  salesMode: 'preorder',
  preorderSupplierConfirmed: true,
  preorderShipsFrom: '2027-01-11',
  preorderClosesAt: '2026-12-11T02:59:00.000Z',
}

const openPreorder: FreeShippingCatalogProduct = {
  ...mask,
  id: 'biodance',
  name: 'BIODANCE Mask',
  price: 6.5,
  stockQuantity: 0,
  inStock: false,
  salesMode: 'preorder',
  preorderSupplierConfirmed: true,
  preorderShipsFrom: '2027-01-31',
  preorderClosesAt: '2026-12-31T02:00:00.000Z',
}

describe('getFreeShippingGapState', () => {
  it('shows progress for a far cart but keeps offers off when the gap is larger than $25 and shipping', () => {
    const gap = getFreeShippingGapState({
      merchandiseSubtotal: 18.4,
      freeShippingEnabled: true,
      freeShippingThreshold: 70,
      currentChargedShipping: 3.7,
    })
    expect(gap.showProgress).toBe(true)
    expect(gap.showOffers).toBe(false)
    expect(gap.remaining).toBe(51.6)
  })

  it('shows offers when remaining is within $25', () => {
    const gap = getFreeShippingGapState({
      merchandiseSubtotal: 63,
      freeShippingEnabled: true,
      freeShippingThreshold: 70,
      currentChargedShipping: 11.7,
    })
    expect(gap.showOffers).toBe(true)
    expect(gap.remaining).toBe(7)
  })

  it('hides progress for VIP free shipping and when free shipping is off', () => {
    expect(
      getFreeShippingGapState({
        merchandiseSubtotal: 63,
        freeShippingEnabled: true,
        freeShippingThreshold: 70,
        vipFreeShipping: true,
        currentChargedShipping: 0,
      }).showProgress
    ).toBe(false)
    expect(
      getFreeShippingGapState({
        merchandiseSubtotal: 63,
        freeShippingEnabled: false,
        freeShippingThreshold: 70,
        currentChargedShipping: 11.7,
      }).showProgress
    ).toBe(false)
  })

  it('follows a raised Admin threshold', () => {
    const gap = getFreeShippingGapState({
      merchandiseSubtotal: 63,
      freeShippingEnabled: true,
      freeShippingThreshold: 80,
      currentChargedShipping: 11.7,
    })
    expect(gap.remaining).toBe(17)
    expect(gap.showOffers).toBe(true)
  })
})

describe('getFreeShippingAddOnOffers', () => {
  it('does not recommend SKUs when the mixed $18.40 cart is far from $70', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [
        { product: sticker, quantity: 1, customizations: {} },
        { product: mask, quantity: 2, customizations: {} },
      ],
      catalog: [sticker, mask, threePack, eightPack],
      merchandiseSubtotal: 18.4,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 3.7,
    })
    expect(offers).toEqual([])
  })

  it('recommends one $7.50 mask to cross $70 from a $63 3-pack cart', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: threePack, quantity: 3, customizations: {} }],
      catalog: [sticker, mask, threePack, eightPack, oosSticker],
      merchandiseSubtotal: 63,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 11.7,
    })
    expect(offers.length).toBeGreaterThan(0)
    expect(offers[0].product.id).toBe('mask-hyal')
    expect(offers[0].quantityToAdd).toBe(1)
    expect(offers[0].newSubtotal).toBe(70.5)
    expect(offers[0].newChargedShipping).toBe(0)
    expect(offers[0].customerSaves).toBeGreaterThan(0)
    expect(offers.some((row) => row.product.id === 'mask-8pack')).toBe(false)
    expect(offers.some((row) => row.product.id === 'oos-sticker')).toBe(false)
  })

  it('still recommends a qty-positive SKU when inStock is omitted', () => {
    const maskWithoutFlag: FreeShippingCatalogProduct = {
      ...mask,
      inStock: undefined,
      stockQuantity: 20,
    }
    const missingBoth: FreeShippingCatalogProduct = {
      ...mask,
      id: 'mask-unknown-stock',
      inStock: undefined,
      stockQuantity: undefined,
    }
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: threePack, quantity: 3, customizations: {} }],
      catalog: [maskWithoutFlag, missingBoth, threePack],
      merchandiseSubtotal: 63,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 11.7,
    })
    expect(offers.some((row) => row.product.id === 'mask-hyal')).toBe(true)
    expect(offers.some((row) => row.product.id === 'mask-unknown-stock')).toBe(false)
  })

  it('does not recommend sold-out or closed pre-order SKUs', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: threePack, quantity: 3, customizations: {} }],
      catalog: [mask, threePack, oosSticker, closedPreorder],
      merchandiseSubtotal: 63,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 11.7,
    })
    expect(offers.some((row) => row.product.id === 'oos-sticker')).toBe(false)
    expect(offers.some((row) => row.product.id === 'sulwhasoo')).toBe(false)
    expect(offers[0].product.id).toBe('mask-hyal')
  })

  it('does not recommend an open Market S pre-order even when it could close the gap', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: threePack, quantity: 3, customizations: {} }],
      catalog: [threePack, openPreorder, mask],
      merchandiseSubtotal: 63,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 11.7,
    })
    expect(offers.some((row) => row.product.id === 'biodance')).toBe(false)
    expect(offers[0].product.id).toBe('mask-hyal')
  })

  it('does not bump quantity of a pre-order SKU already in the cart', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: openPreorder, quantity: 9, customizations: {} }],
      catalog: [openPreorder, mask],
      merchandiseSubtotal: 58.5,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 11.7,
    })
    expect(offers.some((row) => row.product.id === 'biodance')).toBe(false)
    expect(offers.some((row) => row.product.id === 'mask-hyal')).toBe(true)
  })

  it('keeps mask add-on price at catalog $7.50 even if Mixed Labels bundles leaked onto the SKU', () => {
    const leakedMask: FreeShippingCatalogProduct = {
      ...mask,
      mixedLabelsSheetBundles: [
        { id: '1', sheets: 1, price: 2.99, label: '1 sheet' },
        { id: '2', sheets: 2, price: 5.5, label: '2 sheets' },
      ],
    }
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: threePack, quantity: 3, customizations: {} }],
      catalog: [leakedMask, threePack],
      merchandiseSubtotal: 63,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 11.7,
    })
    const maskOffer = offers.find((row) => row.product.id === leakedMask.id)
    expect(maskOffer).toBeTruthy()
    expect(maskOffer?.unitPrice).toBe(7.5)
    expect(maskOffer?.customizations.mixedSheetBundleId).toBeUndefined()
    expect(maskOffer?.newSubtotal).toBe(70.5)
  })

  it('recommends other collagen 1+1 packs after a $52 Cica 8-pack, not stickers', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: eightPack, quantity: 1, customizations: {} }],
      catalog: [eightPack, realDuo, vitaDuo, cicaDuo, mask, ironOn, sticker],
      merchandiseSubtotal: 52,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 11.7,
    })
    expect(offers.map((row) => row.product.id)).toEqual(['duo-real', 'duo-vita', 'duo-cica'])
    expect(offers.every((row) => row.quantityToAdd === 1)).toBe(true)
    expect(offers[0].unitPrice).toBe(21.95)
    expect(offers.some((row) => row.product.id === 'iron-on')).toBe(false)
  })

  it('hides add-on SKUs on a sticker-only cart under $50 and keeps Market S off until then', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: sticker, quantity: 14, customizations: {} }],
      catalog: [sticker, ironOn, mask, threePack, realDuo, vitaDuo, starterKit],
      merchandiseSubtotal: 47.6,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 3.7,
    })
    expect(offers).toEqual([])
  })

  it('recommends Market S $20+ SKUs after a $50 sticker cart, not more stickers', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: sticker, quantity: 15, customizations: {} }],
      catalog: [sticker, ironOn, mask, threePack, realDuo, vitaDuo, starterKit, eightPack, oosSticker, closedPreorder],
      merchandiseSubtotal: 51,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 3.7,
    })
    expect(offers.length).toBeGreaterThan(0)
    expect(offers.every((row) => row.product.category === 'HotGoods')).toBe(true)
    expect(offers.every((row) => row.unitPrice >= 20)).toBe(true)
    expect(offers.every((row) => row.quantityToAdd === 1)).toBe(true)
    expect(offers.some((row) => row.product.id === 'happy-bear')).toBe(false)
    expect(offers.some((row) => row.product.id === 'iron-on')).toBe(false)
    expect(offers.some((row) => row.product.id === 'mask-hyal')).toBe(false)
    expect(offers.some((row) => row.product.id === 'mask-8pack')).toBe(false)
    expect(offers.some((row) => row.product.id === 'sulwhasoo')).toBe(false)
    expect(offers.map((row) => row.product.id)).toEqual(['duo-real', 'duo-vita', 'mask-3pack'])
  })

  it('does not fall back to extra stickers or $7.50 masks on a sticker cart near $70', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: sticker, quantity: 19, customizations: {} }],
      catalog: [sticker, ironOn, mask, threePack, realDuo],
      merchandiseSubtotal: 64.6,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 3.7,
    })
    expect(offers).toEqual([])
  })

  it('still prefers stickers when a Market S cart is under $5 from free shipping', () => {
    const offers = getFreeShippingAddOnOffers({
      cart: [{ product: realDuo, quantity: 3, customizations: {} }],
      catalog: [realDuo, mask, ironOn, sticker],
      merchandiseSubtotal: 65.85,
      freeShipping: freeOn,
      shippingOptions,
      currentChargedShipping: 11.7,
    })
    expect(offers.length).toBeGreaterThan(0)
    expect(offers[0].product.category).toBe('Stickers')
    expect(offers.filter((row) => row.product.category === 'Stickers').length).toBeGreaterThanOrEqual(2)
  })

  it('does not recommend VIP or already-free carts', () => {
    expect(
      getFreeShippingAddOnOffers({
        cart: [{ product: threePack, quantity: 3, customizations: {} }],
        catalog: [mask],
        merchandiseSubtotal: 63,
        freeShipping: freeOn,
        vipFreeShipping: true,
        shippingOptions,
        currentChargedShipping: 0,
      })
    ).toEqual([])
  })
})
