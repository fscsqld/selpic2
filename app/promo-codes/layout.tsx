import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'

export const metadata: Metadata = buildPublicMetadata({
  path: '/promo-codes',
  title: 'Promo Codes',
  description:
    'View Tetris reward codes saved for checkout. Enter a code at checkout to apply the discount.',
  keywords: ['selpic promo code', 'discount code', 'community reward'],
})

export default function PromoCodesLayout({ children }: { children: React.ReactNode }) {
  return children
}
