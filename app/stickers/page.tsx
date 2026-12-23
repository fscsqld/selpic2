import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readJsonLdShippingOptions } from '@/lib/server/readJsonLdShippingOptions'
import StickersHubClient from './StickersHubClient'

export default async function StickersPage() {
  const [initialProducts, initialShippingOptions] = await Promise.all([
    readStorefrontCatalogProducts(),
    readJsonLdShippingOptions(),
  ])
  return (
    <StickersHubClient
      initialProducts={initialProducts}
      initialShippingOptions={initialShippingOptions}
    />
  )
}
