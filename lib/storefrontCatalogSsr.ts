import type { Product } from '@/lib/store'

/**
 * First paint / crawler HTML uses the server catalog.
 * After the client store hydrates with products, prefer the live store
 * so admin edits and catalog sync still update the page.
 */
export function pickStorefrontProducts(
  storeProducts: Product[],
  initialProducts: Product[] | undefined,
  storeHydrated: boolean
): Product[] {
  if (storeHydrated && storeProducts.length > 0) {
    if (initialProducts && initialProducts.length > 0) {
      const byId = new Map(initialProducts.map((p) => [p.id, p]))
      for (const product of storeProducts) byId.set(product.id, product)
      // New array every call — listing clients must memoize the result
      // (useStorefrontProducts). Do not put this return value into a
      // useEffect dep that then setStates, or React will loop.
      return Array.from(byId.values())
    }
    return storeProducts
  }
  if (initialProducts && initialProducts.length > 0) return initialProducts
  return storeProducts
}
