import type { Metadata } from 'next'
import { buildNoindexMetadata } from '@/lib/seo'

/** Internal test page. Keep it out of search. */
export const metadata: Metadata = buildNoindexMetadata('/test-sidebar', 'Sidebar Test', 'Internal layout test page.')

export default function NoindexLayout({ children }: { children: React.ReactNode }) {
  return children
}
