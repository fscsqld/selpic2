import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { shouldNoindexCategoryHub } from '@/lib/stickersCollectionSeo'

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export async function generateMetadata(): Promise<Metadata> {
  const nav = await readStorefrontCmsNav({ keepLastGood: true })
  return buildPublicMetadata({
    path: '/phone-cases',
    title: 'Custom Phone Cases',
    description:
      'Design custom phone cases with Selpic using your own artwork, photos, or brand graphics with quality materials and vivid color print.',
    keywords: ['custom phone case', 'personalized phone case', 'phone case printing australia'],
    robots: shouldNoindexCategoryHub('/phone-cases', nav.categoryItems)
      ? { index: false, follow: true }
      : undefined,
  })
}

export default function PhoneCasesLayout({ children }: { children: React.ReactNode }) {
  return children
}
