import { describe, expect, it } from 'vitest'
import { descriptionsMatch, extractMerchantName } from '@/lib/storage/user-mappings'

describe('BPAY user-mapping fuzzy — do not share across billers', () => {
  it('extracts biller without the BPAY channel token', () => {
    expect(extractMerchantName('BPAY ATO')).toBe('ATO')
    expect(extractMerchantName('BPAY Bp Signet Pty Ltd')).toContain('SIGNET')
    expect(extractMerchantName('BPAY Bp Signet Pty Ltd')).not.toContain('BPAY')
  })

  it('does not fuzzy-match BPAY ATO to BPAY Signet', () => {
    expect(
      descriptionsMatch('BPAY ATO', 'BPAY Bp Signet Pty Ltd', true)
    ).toBe(false)
  })
})
