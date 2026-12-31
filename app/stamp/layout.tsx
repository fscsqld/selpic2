import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { shouldNoindexCategoryHub } from '@/lib/stickersCollectionSeo'

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export async function generateMetadata(): Promise<Metadata> {
  const nav = await readStorefrontCmsNav({ keepLastGood: true })
  return buildPublicMetadata({
    path: '/stamp',
    title: 'Custom Stamps & Labeling Tools',
    description:
      'Create custom stamps and practical labeling tools with Selpic for office, home, and business workflows with clear, durable impressions.',
    keywords: ['custom stamps', 'labeling tools', 'stamp printing', 'office stamp australia'],
    robots: shouldNoindexCategoryHub('/stamp', nav.categoryItems)
      ? { index: false, follow: true }
      : undefined,
  })
}

export default function StampLayout({ children }: { children: React.ReactNode }) {
  return children
}
