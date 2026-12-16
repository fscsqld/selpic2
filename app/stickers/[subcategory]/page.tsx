import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import SubcategoryStickersClient from './SubcategoryStickersClient'

export default async function DynamicSubcategoryPage() {
  const initialProducts = await readStorefrontCatalogProducts()
  return <SubcategoryStickersClient initialProducts={initialProducts} />
}
