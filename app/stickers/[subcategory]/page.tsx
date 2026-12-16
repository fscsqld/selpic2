import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { resolveStickersCollection } from '@/lib/stickersCollectionSeo'
import SubcategoryStickersClient from './SubcategoryStickersClient'

type Props = {
  params: Promise<{ subcategory: string }>
}

export default async function DynamicSubcategoryPage({ params }: Props) {
  const { subcategory } = await params
  const [initialProducts, nav] = await Promise.all([
    readStorefrontCatalogProducts(),
    readStorefrontCmsNav(),
  ])
  const initialCollection = resolveStickersCollection(subcategory, nav.subcategoryItems)
  return (
    <SubcategoryStickersClient
      initialProducts={initialProducts}
      initialCollection={initialCollection}
    />
  )
}
