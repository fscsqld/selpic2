import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { findStickersCollectionCmsRow } from '@/lib/stickersCollectionSeo'
import PremiumStickersClient from './PremiumStickersClient'

export default async function PremiumStickersPage() {
  const [initialProducts, nav] = await Promise.all([
    readStorefrontCatalogProducts({ keepLastGood: true }),
    readStorefrontCmsNav({ keepLastGood: true }),
  ])
  const row = findStickersCollectionCmsRow('premium', nav.subcategoryItems)
  return (
    <PremiumStickersClient
      initialProducts={initialProducts}
      initialCollection={
        row ? { title: row.title || '', pageTitle: row.pageTitle || '', pageSubtitle: row.pageSubtitle || '' } : null
      }
    />
  )
}
