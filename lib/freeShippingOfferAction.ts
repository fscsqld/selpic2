import { getCustomizationPath, isCustomizationRequired } from './productCustomization'

export type FreeShippingOfferCartLine = {
  product?: { id?: string }
  quantity?: number
  customizations?: Record<string, string>
}

export type FreeShippingOfferAction =
  | { kind: 'customize'; href: string; label: 'Customize' }
  | { kind: 'add'; label: 'Add to cart' | 'Add more' }

export function cartLineHasCompletedCustomization(
  customizations?: Record<string, string> | null
): boolean {
  if (!customizations || typeof customizations !== 'object') return false
  if (String(customizations.customizedImage || '').trim()) return true
  if (String(customizations.text || customizations.name || '').trim()) return true
  return false
}

export function freeShippingCustomizeHref(
  product: {
    id: string
    category?: string
    subcategory?: string
    customizationOptions?: unknown[]
    customizationMode?: string
  },
  _quantityToAdd?: number
): string {
  // Pack size and quantity are chosen on the customize page — do not prefill qty.
  return getCustomizationPath(product)
}

/**
 * Custom stickers must open the customize flow unless the same SKU is already
 * in the cart with a completed name/preview. Market S and Stationery can add now.
 */
export function getFreeShippingOfferAction(input: {
  product: {
    id: string
    category?: string
    subcategory?: string
    customizationOptions?: unknown[]
    customizationMode?: string
  }
  quantityToAdd: number
  cart: FreeShippingOfferCartLine[]
}): FreeShippingOfferAction {
  if (!isCustomizationRequired(input.product)) {
    return { kind: 'add', label: 'Add to cart' }
  }
  const completed = (input.cart || []).some((line) => {
    if (String(line?.product?.id || '') !== String(input.product.id)) return false
    return cartLineHasCompletedCustomization(line.customizations)
  })
  if (completed) {
    return { kind: 'add', label: 'Add more' }
  }
  return {
    kind: 'customize',
    href: freeShippingCustomizeHref(input.product, input.quantityToAdd),
    label: 'Customize',
  }
}
