import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readJsonLdShippingOptions } from '@/lib/server/readJsonLdShippingOptions'
import { readStorefrontHotGoodsHubCms } from '@/lib/server/readStorefrontCmsSnapshot'
import HotGoodsClient from './HotGoodsClient'

export default async function HotGoodsPage() {
  const [initialProducts, initialShippingOptions, initialHubCms] = await Promise.all([
    readStorefrontCatalogProducts(),
    readJsonLdShippingOptions(),
    readStorefrontHotGoodsHubCms(),
  ])
  return (
    <HotGoodsClient
      initialProducts={initialProducts}
      initialShippingOptions={initialShippingOptions}
      initialHeroSlides={initialHubCms.heroSlides}
      initialCategoryTitle={initialHubCms.categoryTitle}
      initialCategoryDescription={initialHubCms.categoryDescription}
    />
  )
}
