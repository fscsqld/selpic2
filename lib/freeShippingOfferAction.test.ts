import { describe, expect, it } from 'vitest'
import { getFreeShippingOfferAction } from './freeShippingOfferAction'

const ballerina = {
  id: 'ballerina',
  category: 'Stickers',
  subcategory: 'Basic',
}

const mixed = {
  id: 'dino-mixed',
  category: 'Stickers',
  subcategory: 'Mixed Labels',
  customizationMode: 'fixed-mixed-sheet',
}

const stationery = {
  id: 'happy-bear',
  category: 'Stickers',
  subcategory: 'Stationery Essentials',
}

const mask = {
  id: 'mask-real',
  category: 'HotGoods',
  subcategory: 'Single Item',
}

describe('getFreeShippingOfferAction', () => {
  it('sends a custom name label to customize instead of the cart', () => {
    const action = getFreeShippingOfferAction({
      product: ballerina,
      quantityToAdd: 2,
      cart: [],
    })
    expect(action.kind).toBe('customize')
    if (action.kind === 'customize') {
      expect(action.href).toBe('/stickers/customize?product=ballerina')
      expect(action.href).not.toContain('qty=')
    }
  })

  it('sends Mixed Labels to the mixed customize page', () => {
    const action = getFreeShippingOfferAction({
      product: mixed,
      quantityToAdd: 1,
      cart: [],
    })
    expect(action).toEqual({
      kind: 'customize',
      href: '/stickers/customize/mixed?product=dino-mixed',
      label: 'Customize',
    })
  })

  it('lets Stationery Essentials and Market S add straight to the cart', () => {
    expect(
      getFreeShippingOfferAction({ product: stationery, quantityToAdd: 1, cart: [] })
    ).toEqual({ kind: 'add', label: 'Add to cart' })
    expect(getFreeShippingOfferAction({ product: mask, quantityToAdd: 1, cart: [] })).toEqual({
      kind: 'add',
      label: 'Add to cart',
    })
  })

  it('adds more of a sticker only when that cart line already has a name or preview', () => {
    expect(
      getFreeShippingOfferAction({
        product: ballerina,
        quantityToAdd: 1,
        cart: [{ product: ballerina, quantity: 1, customizations: { stickerSheetBundleId: '1' } }],
      }).kind
    ).toBe('customize')

    expect(
      getFreeShippingOfferAction({
        product: ballerina,
        quantityToAdd: 1,
        cart: [
          {
            product: ballerina,
            quantity: 1,
            customizations: { text: 'Emily', customizedImage: 'data:image/png;base64,xx' },
          },
        ],
      })
    ).toEqual({ kind: 'add', label: 'Add more' })
  })
})
