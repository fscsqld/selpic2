import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { shouldNoindexStickersCollection } from '@/lib/stickersCollectionSeo'

export async function generateMetadata(): Promise<Metadata> {
  const nav = await readStorefrontCmsNav({ keepLastGood: true })
  return buildPublicMetadata({
    path: '/stickers/kids',
    title: 'Kids Stickers & Name Labels',
    description:
      'Kids stickers and name labels from Selpic — fun designs, tough materials, and easy customization for lunchboxes, bottles, and school gear.',
    keywords: ['kids stickers', 'kids name labels', 'school labels', 'Selpic'],
    robots: shouldNoindexStickersCollection('kids', nav.subcategoryItems)
      ? { index: false, follow: true }
      : undefined,
  })
}

export default function KidsStickersLayout({ children }: { children: React.ReactNode }) {
  return children
}
