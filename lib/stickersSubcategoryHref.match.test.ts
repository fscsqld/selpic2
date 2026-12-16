import { describe, expect, it } from 'vitest'
import { productMatchesStickersSubcategorySlug } from './stickersSubcategoryHref'

describe('productMatchesStickersSubcategorySlug', () => {
  it('matches /stickers/stationery to Stationery Essentials SKUs', () => {
    expect(productMatchesStickersSubcategorySlug('Stationery Essentials', 'stationery')).toBe(true)
    expect(productMatchesStickersSubcategorySlug('Basic', 'stationery')).toBe(false)
  })

  it('matches mixed-labels slug to Mixed Labels SKUs', () => {
    expect(productMatchesStickersSubcategorySlug('Mixed Labels', 'mixed-labels')).toBe(true)
  })
})
