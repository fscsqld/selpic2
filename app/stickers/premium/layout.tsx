import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { shouldNoindexStickersCollection } from '@/lib/stickersCollectionSeo'

export async function generateMetadata(): Promise<Metadata> {
  const nav = await readStorefrontCmsNav({ keepLastGood: true })
  return buildPublicMetadata({
  path: '/stickers/premium',
  title: 'Premium Stickers & Labels',
  description:
    'Premium stickers and waterproof name labels from Selpic with higher-end finishes and sharp personalization for school and gifts.',
  keywords: ['premium stickers', 'waterproof name labels', 'Selpic australia'],
  robots: shouldNoindexStickersCollection('premium', nav.subcategoryItems)
    ? { index: false, follow: true }
    : undefined,
  })
}

export default function PremiumStickersLayout({ children }: { children: React.ReactNode }) {
  return children
}
