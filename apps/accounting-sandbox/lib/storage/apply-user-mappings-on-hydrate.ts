/**
 * Re-apply saved merchant → category mappings on ledger hydrate.
 * Skips Manual / Learned rows (admin override wins).
 */

import { findUserMapping } from '@/lib/storage/user-mappings'

type Tx = {
  description?: string
  category?: string
  department?: string
  confidence?: number | string
}

export function applyUserMappingsOnHydrate<T extends Tx>(transactions: T[]): T[] {
  if (typeof window === 'undefined') return transactions

  return transactions.map((tx) => {
    if (tx.confidence === 'Manual' || tx.confidence === 'Learned') return tx
    const mapping = findUserMapping(String(tx.description || ''))
    if (!mapping) return tx
    if (tx.category === mapping.category && (!mapping.department || tx.department === mapping.department)) {
      return tx
    }
    return {
      ...tx,
      category: mapping.category,
      ...(mapping.department ? { department: mapping.department } : {}),
      confidence: 'Learned' as const,
    }
  })
}
