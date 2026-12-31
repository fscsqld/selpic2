import type { Metadata } from 'next'
import { buildNoindexMetadata } from '@/lib/seo'

/** Game URLs carry customer names in the query string. Keep it out of search. */
export const metadata: Metadata = buildNoindexMetadata('/tetris', 'SELPIC Name Match', 'Selpic name match game.')

export default function NoindexLayout({ children }: { children: React.ReactNode }) {
  return children
}
