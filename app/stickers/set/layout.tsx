import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { shouldNoindexStickersCollection } from '@/lib/stickersCollectionSeo'

export async function generateMetadata(): Promise<Metadata> {
  const nav = await readStorefrontCmsNav({ keepLastGood: true })
  return buildPublicMetadata({
    path: '/stickers/set',
    title: 'Sticker Sets & Label Bundles',
    description:
      'Sticker sets and label bundles from Selpic — coordinated packs with personalization options for families and gifts across Australia.',
    keywords: ['sticker sets', 'label bundles', 'name label sets', 'Selpic'],
    robots: shouldNoindexStickersCollection('set', nav.subcategoryItems)
      ? { index: false, follow: true }
      : undefined,
  })
}

export default function SetStickersLayout({ children }: { children: React.ReactNode }) {
  return children
}
