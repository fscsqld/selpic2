import 'server-only'

import { catalogRecordsToProducts } from '@/lib/catalogHydration'
import { readCatalogSnapshot } from '@/lib/server/catalogStore'
import { keepLastGoodRender } from '@/lib/seo/revalidationGuard'
import type { Product } from '@/lib/store'

/** Published catalog for SSR listing / PDP HTML. */
export async function readStorefrontCatalogProducts(
  opts: { keepLastGood?: boolean } = {}
): Promise<Product[]> {
  let failed = false
  const snapshot = await readCatalogSnapshot({ onRemoteError: () => (failed = true) })
  if (failed && opts.keepLastGood) keepLastGoodRender('catalog')
  return catalogRecordsToProducts(snapshot.products)
}
