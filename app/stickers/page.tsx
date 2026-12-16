import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import StickersHubClient from './StickersHubClient'

export default async function StickersPage() {
  const initialProducts = await readStorefrontCatalogProducts()
  return <StickersHubClient initialProducts={initialProducts} />
}
