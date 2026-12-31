import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readStorefrontHomeCmsSnapshot } from '@/lib/server/readStorefrontCmsSnapshot'
import HomeClient from './HomeClient'

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export default async function HomePage() {
  const [initialCms, initialProducts] = await Promise.all([
    readStorefrontHomeCmsSnapshot(),
    readStorefrontCatalogProducts({ keepLastGood: true }),
  ])
  return <HomeClient initialCms={initialCms} initialProducts={initialProducts} />
}
