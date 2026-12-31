import type { Metadata } from 'next'
import { buildNoindexMetadata } from '@/lib/seo'

/** Token-based unsubscribe page. Keep it out of search. */
export const metadata: Metadata = buildNoindexMetadata('/fundraising/outreach/unsubscribe', 'Unsubscribe', 'Unsubscribe from Selpic fundraising emails.')

export default function NoindexLayout({ children }: { children: React.ReactNode }) {
  return children
}
