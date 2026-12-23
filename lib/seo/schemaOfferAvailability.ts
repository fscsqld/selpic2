import { isProductOutOfStock } from '../likedProductStock'
import {
  isMarketSPreorderOpen,
  type MarketSPreorderFields,
} from '../marketSPreorder'

export type SchemaOfferAvailabilityProduct = MarketSPreorderFields & {
  inStock?: boolean
  stockQuantity?: number
}

/**
 * Google Offer.availability for a catalog SKU.
 * Open Market S pre-order is PreOrder even when warehouse stock is 0.
 */
export function schemaOrgOfferAvailability(
  product: SchemaOfferAvailabilityProduct | null | undefined
): string {
  if (isMarketSPreorderOpen(product)) return 'https://schema.org/PreOrder'
  if (isProductOutOfStock(product)) return 'https://schema.org/OutOfStock'
  return 'https://schema.org/InStock'
}
