/** Storefront / admin label for sticker SKU `color` (name print colour, not label stock). */
export const STICKER_PRINT_COLOR_LABEL = 'Print color'

export function productColorFieldLabel(category?: string | null): string {
  return String(category || '').trim() === 'Stickers' ? STICKER_PRINT_COLOR_LABEL : 'Color'
}
