'use client'

import { useMemo } from 'react'
import { useStore, type Product } from '@/lib/store'
import { pickStorefrontProducts } from '@/lib/storefrontCatalogSsr'

/**
 * Stable catalog list for listing pages.
 * pickStorefrontProducts() allocates a new merged array on every call after
 * the store hydrates, so the result must be memoized. An unmemoized list
 * must never sit in a useEffect dependency that then calls setState.
 */
export function useStorefrontProducts(initialProducts: Product[] = []): Product[] {
  const storeProducts = useStore((state) => state.products)
  const storeHydrated = useStore((state) => state._hasHydrated)
  return useMemo(
    () => pickStorefrontProducts(storeProducts, initialProducts, storeHydrated),
    [storeProducts, initialProducts, storeHydrated]
  )
}
