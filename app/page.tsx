import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readStorefrontHomeCmsSnapshot } from '@/lib/server/readStorefrontCmsSnapshot'
import HomeClient from './HomeClient'

export default async function HomePage() {
  const [initialCms, initialProducts] = await Promise.all([
    readStorefrontHomeCmsSnapshot(),
    readStorefrontCatalogProducts(),
  ])
  return <HomeClient initialCms={initialCms} initialProducts={initialProducts} />
}
