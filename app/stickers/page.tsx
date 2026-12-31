import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readJsonLdShippingOptions } from '@/lib/server/readJsonLdShippingOptions'
import { readStorefrontStickersHubCms } from '@/lib/server/readStorefrontCmsSnapshot'
import StickersHubClient from './StickersHubClient'

export default async function StickersPage() {
  const [initialProducts, initialShippingOptions, initialCms] = await Promise.all([
    readStorefrontCatalogProducts({ keepLastGood: true }),
    readJsonLdShippingOptions(),
    readStorefrontStickersHubCms(),
  ])
  return (
    <StickersHubClient
      initialProducts={initialProducts}
      initialShippingOptions={initialShippingOptions}
      initialCms={initialCms}
    />
  )
}
