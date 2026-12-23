import { describe, expect, it } from 'vitest'
import { productColorFieldLabel, STICKER_PRINT_COLOR_LABEL } from './stickerPrintColorLabel'

describe('productColorFieldLabel', () => {
  it('labels sticker SKU color as print colour', () => {
    expect(productColorFieldLabel('Stickers')).toBe(STICKER_PRINT_COLOR_LABEL)
  })

  it('keeps Color for other categories', () => {
    expect(productColorFieldLabel('HotGoods')).toBe('Color')
    expect(productColorFieldLabel('PhoneCases')).toBe('Color')
    expect(productColorFieldLabel('')).toBe('Color')
  })
})
