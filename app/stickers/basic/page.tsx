import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import BasicStickersClient from './BasicStickersClient'

export default async function BasicStickersPage() {
  const initialProducts = await readStorefrontCatalogProducts()
  return <BasicStickersClient initialProducts={initialProducts} />
}
