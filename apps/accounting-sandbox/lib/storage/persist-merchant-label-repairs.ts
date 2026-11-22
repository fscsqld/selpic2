/**
 * Write hydrated merchant description / category heals back into Statement History
 * so refresh does not keep showing "Upp Grv" from IndexedDB forever.
 */

import { patchStatementTransactions } from '@/lib/storage/statement-transaction-scope'
import { indexedDBStorage } from '@/lib/storage/indexed-db'

type Patchable = {
  id?: string
  date: string
  description: string
  debit?: number | null
  credit?: number | null
  category?: string
  confidence?: number | string
  department?: string
}

export async function persistHydratedMerchantFieldsToStatements(
  ledgerAfterHydrate: Patchable[]
): Promise<number> {
  if (typeof window === 'undefined') return 0
  if (!ledgerAfterHydrate.length) return 0

  let updated = 0
  try {
    await indexedDBStorage.init()
    const statements = await indexedDBStorage.getAllStatements()
    for (const statement of statements) {
      if (!statement?.transactions?.length) continue
      const patched = patchStatementTransactions(
        statement.transactions as Patchable[],
        ledgerAfterHydrate
      )
      const before = JSON.stringify(statement.transactions)
      const after = JSON.stringify(patched)
      if (before === after) continue
      await indexedDBStorage.updateStatement(statement.id, {
        ...statement,
        transactions: patched,
      })
      updated++
    }
  } catch (err) {
    console.warn('[persistHydratedMerchantFieldsToStatements] skipped:', err)
  }
  return updated
}
