import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { shouldNoindexStickersCollection } from '@/lib/stickersCollectionSeo'

export async function generateMetadata(): Promise<Metadata> {
  const nav = await readStorefrontCmsNav({ keepLastGood: true })
  return buildPublicMetadata({
    path: '/stickers/office',
    title: 'Office Stickers & Labels',
    description:
      'Office stickers and labels from Selpic for desks, files, and workplace personalization with crisp print and durable finishes.',
    keywords: ['office stickers', 'office labels', 'desk labels', 'Selpic'],
    robots: shouldNoindexStickersCollection('office', nav.subcategoryItems)
      ? { index: false, follow: true }
      : undefined,
  })
}

export default function OfficeStickersLayout({ children }: { children: React.ReactNode }) {
  return children
}
