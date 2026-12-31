import type { Metadata } from 'next'
import { buildNoindexMetadata } from '@/lib/seo'

/** Private partner portal. Keep it out of search. */
export const metadata: Metadata = buildNoindexMetadata('/fundraising/lookup', 'Fundraising Partner Portal', 'Sign in to the Selpic fundraising partner portal.')

export default function NoindexLayout({ children }: { children: React.ReactNode }) {
  return children
}
