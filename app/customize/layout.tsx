import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'

/** /customize only redirects to Custom Design Studio — keep it out of the index. */
export const metadata: Metadata = buildPublicMetadata({
  path: '/custom-design',
  title: 'Custom Design Studio',
  description:
    'Personalise Selpic name stickers in Custom Design Studio and preview your proof before you buy.',
  keywords: ['custom design studio', 'custom design', 'sticker artwork help', 'design to print'],
  robots: { index: false, follow: true },
})

export default function CustomizeLayout({ children }: { children: React.ReactNode }) {
  return children
}
