import { describe, expect, it } from 'vitest'
import { schemaOrgOfferAvailability } from './schemaOfferAvailability'

describe('schemaOrgOfferAvailability', () => {
  it('marks open Market S pre-order as PreOrder at stock 0', () => {
    expect(
      schemaOrgOfferAvailability({
        category: 'HotGoods',
        salesMode: 'preorder',
        preorderSupplierConfirmed: true,
        preorderShipsFrom: '2027-01-31',
        stockQuantity: 0,
        inStock: false,
      })
    ).toBe('https://schema.org/PreOrder')
  })

  it('marks closed pre-order as OutOfStock', () => {
    expect(
      schemaOrgOfferAvailability({
        category: 'HotGoods',
        salesMode: 'preorder',
        preorderSupplierConfirmed: true,
        preorderShipsFrom: '2027-01-31',
        preorderClosesAt: '2020-01-01T00:00:00.000Z',
        stockQuantity: 0,
        inStock: false,
      })
    ).toBe('https://schema.org/OutOfStock')
  })

  it('keeps ordinary in-stock and sold-out SKUs', () => {
    expect(schemaOrgOfferAvailability({ inStock: true, stockQuantity: 4 })).toBe(
      'https://schema.org/InStock'
    )
    expect(schemaOrgOfferAvailability({ inStock: false, stockQuantity: 0 })).toBe(
      'https://schema.org/OutOfStock'
    )
  })
})
