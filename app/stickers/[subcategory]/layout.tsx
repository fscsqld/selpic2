import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import {
  resolveStickersCollection,
  shouldNoindexStickersCollection,
  stickersCollectionDocumentTitle,
  stickersCollectionMetaDescription,
} from '@/lib/stickersCollectionSeo'

type Props = {
  children: React.ReactNode
  params: Promise<{ subcategory: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { subcategory } = await params
  const slug = (subcategory || '').trim().toLowerCase()
  const nav = await readStorefrontCmsNav()
  const collection = resolveStickersCollection(slug, nav.subcategoryItems)
  const noindex = shouldNoindexStickersCollection(slug, nav.subcategoryItems)
  return buildPublicMetadata({
    path: `/stickers/${encodeURIComponent(collection.slug || slug)}`,
    title: stickersCollectionDocumentTitle(collection),
    description: stickersCollectionMetaDescription(collection),
    keywords: [collection.title, collection.pageTitle, 'stickers', 'name labels', 'Selpic'],
    robots: noindex ? { index: false, follow: true } : undefined,
  })
}

export default function DynamicStickersSubcategoryLayout({ children }: Props) {
  return children
}
