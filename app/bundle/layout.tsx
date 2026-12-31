import type { Metadata } from 'next'
import { buildNoindexMetadata } from '@/lib/seo'

/** Legacy bundle list; empty in the live catalog. Keep it out of search. */
export const metadata: Metadata = buildNoindexMetadata('/bundle', 'Bundle Products', 'Selpic bundle products.')

export default function NoindexLayout({ children }: { children: React.ReactNode }) {
  return children
}
