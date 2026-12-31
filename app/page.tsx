import type { Metadata } from 'next'
import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readStorefrontHomeCmsSnapshot } from '@/lib/server/readStorefrontCmsSnapshot'
import { getPublicSiteUrl } from '@/lib/publicSiteUrl'
import HomeClient from './HomeClient'

const homeUrl = getPublicSiteUrl()

/**
 * Vercel regenerates the ISR homepage under its internal `/index` path, so the root
 * layout's relative canonical './' would leak `/index`. Keep this absolute.
 * Do not set `openGraph` here: it replaces the root layout's share image and fields.
 */
export const metadata: Metadata = {
  alternates: { canonical: homeUrl },
}

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export default async function HomePage() {
  const [initialCms, initialProducts] = await Promise.all([
    readStorefrontHomeCmsSnapshot(),
    readStorefrontCatalogProducts({ keepLastGood: true }),
  ])
  return <HomeClient initialCms={initialCms} initialProducts={initialProducts} />
}
