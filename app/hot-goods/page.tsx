import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readJsonLdShippingOptions } from '@/lib/server/readJsonLdShippingOptions'
import { readStorefrontHotGoodsHubCms } from '@/lib/server/readStorefrontCmsSnapshot'
import HotGoodsClient from './HotGoodsClient'

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export default async function HotGoodsPage() {
  const [initialProducts, initialShippingOptions, initialHubCms] = await Promise.all([
    readStorefrontCatalogProducts({ keepLastGood: true }),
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
      initialAuthorisedBrands={initialHubCms.authorisedBrands}
    />
  )
}
