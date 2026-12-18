import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'

export const metadata: Metadata = buildPublicMetadata({
  path: '/hot-goods',
  title: 'Market S · K-Beauty',
  description:
    'Shop Market S K-beauty essentials at Selpic — sheet masks, curated care packs, and Australia-wide shipping from Brisbane.',
  keywords: [
    'Market S',
    'K-beauty Australia',
    'sheet masks australia',
    'Korean skincare Australia',
    'DERMAFIX',
    'Brisbane',
    'Selpic',
  ],
})

export default function HotGoodsLayout({ children }: { children: React.ReactNode }) {
  return children
}
