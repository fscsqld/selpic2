import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import HotGoodsClient from './HotGoodsClient'

export default async function HotGoodsPage() {
  const initialProducts = await readStorefrontCatalogProducts()
  return <HotGoodsClient initialProducts={initialProducts} />
}
