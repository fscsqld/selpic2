import { describe, expect, it } from 'vitest'
import { extractBpayDescriptionLabel } from '@/lib/classification/bpay-biller'
import { cleanTransactionDescription } from '@/lib/dashboard/clean-transaction-description'
import { patchStatementTransactions } from '@/lib/storage/statement-transaction-scope'

describe('BPAY biller company labels', () => {
  it('keeps ATO as the biller company', () => {
    expect(extractBpayDescriptionLabel('INTERNET BPAY 75556 ATO')).toBe('BPAY ATO')
    expect(extractBpayDescriptionLabel('INTERNET BPAY ATO SELPIC')).toBe('BPAY ATO')
    expect(cleanTransactionDescription('INTERNET BPAY 75556 ATO')).toBe('BPAY ATO')
  })

  it('keeps other known billers', () => {
    expect(extractBpayDescriptionLabel('INTERNET BPAY 2143 BRISBANE CITY COUNCIL')).toBe(
      'BPAY Brisbane City Council'
    )
    expect(extractBpayDescriptionLabel('Internet BPAY TELSTRA')).toBe('BPAY Telstra')
  })

  it('keeps Signet as Signet — never ATO (office supplies BPAY)', () => {
    expect(extractBpayDescriptionLabel('BPAY Bp Signet Pty Ltd')).toBe('BPAY Signet Pty Ltd')
    expect(cleanTransactionDescription('BPAY Bp Signet Pty Ltd')).toBe('BPAY Signet Pty Ltd')
    expect(extractBpayDescriptionLabel('INTERNET BPAY SIGNET PTY LTD GST')).toBe(
      'BPAY Signet Pty Ltd'
    )
  })

  it('does not collapse BPAY+biller to bare BPAY in the display cleaner', () => {
    expect(cleanTransactionDescription('BPAY ATO')).toBe('BPAY ATO')
  })
})

describe('Manual persist across AU vs ISO dates', () => {
  it('patches statement row when ledger date is ISO and statement date is AU', () => {
    const statementRow = {
      date: '17/07/2026',
      description: 'Upp Grv',
      debit: 224,
      credit: null as number | null,
      category: 'UNCATEGORIZED',
    }
    const ledger = [
      {
        date: '2026-07-17',
        description: 'Officeworks Upper Gravatt',
        debit: 224,
        credit: null as number | null,
        category: 'EXPENSE_OFFICE_SUPPLIES',
        confidence: 'Manual',
      },
    ]
    const patched = patchStatementTransactions([statementRow], ledger)
    expect(patched[0].category).toBe('EXPENSE_OFFICE_SUPPLIES')
    expect(patched[0].description).toBe('Officeworks Upper Gravatt')
    expect(patched[0].confidence).toBe('Manual')
  })
})
