import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { findStickersCollectionCmsRow } from '@/lib/stickersCollectionSeo'
import BasicStickersClient from './BasicStickersClient'

export default async function BasicStickersPage() {
  const [initialProducts, nav] = await Promise.all([
    readStorefrontCatalogProducts({ keepLastGood: true }),
    readStorefrontCmsNav({ keepLastGood: true }),
  ])
  const row = findStickersCollectionCmsRow('basic', nav.subcategoryItems)
  return (
    <BasicStickersClient
      initialProducts={initialProducts}
      initialCollection={
        row ? { title: row.title || '', pageTitle: row.pageTitle || '', pageSubtitle: row.pageSubtitle || '' } : null
      }
    />
  )
}
