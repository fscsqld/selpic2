import { describe, expect, it } from 'vitest'
import { cleanTransactionDescription } from '@/lib/dashboard/clean-transaction-description'

describe('cleanTransactionDescription — BPAY vs BP', () => {
  it('labels Internet BPAY with the biller company, not BP petrol', () => {
    expect(cleanTransactionDescription('INTERNET BPAY ATO SELPIC')).toBe('BPAY ATO')
    expect(cleanTransactionDescription('Internet B-Pay ATO')).toBe('BPAY ATO')
  })

  it('still labels real BP fuel merchants as BP', () => {
    expect(cleanTransactionDescription('BP')).toBe('BP')
    expect(cleanTransactionDescription('BP Wishart')).toBe('BP Wishart')
  })
})
