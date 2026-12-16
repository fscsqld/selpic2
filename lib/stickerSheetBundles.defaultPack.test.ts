import { describe, expect, it } from 'vitest'
import { defaultStickerPackBundle } from './stickerSheetBundles'

describe('defaultStickerPackBundle', () => {
  it('picks the cheapest pack so listing from-price matches customize default', () => {
    const picked = defaultStickerPackBundle([
      { id: '4', sheets: 4, price: 9.99 },
      { id: '1', sheets: 1, price: 3.45 },
      { id: '2', sheets: 2, price: 6.5 },
    ])
    expect(picked?.id).toBe('1')
    expect(picked?.price).toBe(3.45)
  })

  it('returns undefined for an empty list', () => {
    expect(defaultStickerPackBundle([])).toBeUndefined()
  })
})
