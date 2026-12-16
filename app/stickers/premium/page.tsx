import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import PremiumStickersClient from './PremiumStickersClient'

export default async function PremiumStickersPage() {
  const initialProducts = await readStorefrontCatalogProducts()
  return <PremiumStickersClient initialProducts={initialProducts} />
}
