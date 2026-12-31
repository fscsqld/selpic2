import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { shouldNoindexStickersCollection } from '@/lib/stickersCollectionSeo'

/** Parent stickers/layout sets hub SEO; this layout overrides canonical for /stickers/basic. */
export async function generateMetadata(): Promise<Metadata> {
  const nav = await readStorefrontCmsNav({ keepLastGood: true })
  return buildPublicMetadata({
  path: '/stickers/basic',
  title: 'Basic Name Labels & Stickers',
  description:
    'Shop Basic stickers and name labels at Selpic — durable materials, clear print, and easy personalization for everyday use in Australia.',
  keywords: ['basic stickers', 'name labels', 'school labels australia', 'Selpic'],
  robots: shouldNoindexStickersCollection('basic', nav.subcategoryItems)
    ? { index: false, follow: true }
    : undefined,
  })
}

export default function BasicStickersLayout({ children }: { children: React.ReactNode }) {
  return children
}
