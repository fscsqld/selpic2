import 'server-only'

import { catalogRecordsToProducts } from '@/lib/catalogHydration'
import { readCatalogProducts } from '@/lib/server/catalogStore'
import type { Product } from '@/lib/store'

/** Published catalog for SSR listing / PDP HTML. */
export async function readStorefrontCatalogProducts(): Promise<Product[]> {
  const records = await readCatalogProducts()
  return catalogRecordsToProducts(records)
}
