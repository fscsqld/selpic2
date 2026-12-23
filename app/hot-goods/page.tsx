import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readJsonLdShippingOptions } from '@/lib/server/readJsonLdShippingOptions'
import HotGoodsClient from './HotGoodsClient'

export default async function HotGoodsPage() {
  const [initialProducts, initialShippingOptions] = await Promise.all([
    readStorefrontCatalogProducts(),
    readJsonLdShippingOptions(),
  ])
  return (
    <HotGoodsClient
      initialProducts={initialProducts}
      initialShippingOptions={initialShippingOptions}
    />
  )
}
