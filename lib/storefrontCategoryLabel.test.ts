import { describe, expect, it } from 'vitest'
import { storefrontCategoryLabel } from './storefrontCategoryLabel'

describe('storefrontCategoryLabel', () => {
  it('shows Market S for catalog HotGoods', () => {
    expect(storefrontCategoryLabel('HotGoods')).toBe('Market S')
    expect(storefrontCategoryLabel('hot goods')).toBe('Market S')
  })

  it('keeps sticker subcategory-looking names unchanged', () => {
    expect(storefrontCategoryLabel('Stickers')).toBe('Stickers')
    expect(storefrontCategoryLabel('Basic')).toBe('Basic')
  })
})
