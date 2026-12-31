import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'

/** Shows reward codes saved in one browser, so crawlers only ever see the empty state. */
export const metadata: Metadata = buildPublicMetadata({
  path: '/promo-codes',
  title: 'Promo Codes',
  description:
    'View Name Match reward codes saved for checkout. Enter a code at checkout to apply the discount.',
  robots: { index: false, follow: true },
})

export default function PromoCodesLayout({ children }: { children: React.ReactNode }) {
  return children
}
