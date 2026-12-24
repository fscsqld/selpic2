import { describe, expect, it } from 'vitest'
import {
  displayGstIncluded,
  formatGstIncludedAud,
  gstIncludedInInclusiveAmount,
} from './gstInclusive'

describe('GST included display', () => {
  it('takes 1/11 of a GST-inclusive amount and rounds to cents', () => {
    expect(gstIncludedInInclusiveAmount(11)).toBe(1)
    expect(gstIncludedInInclusiveAmount(7.5)).toBe(0.68)
    expect(gstIncludedInInclusiveAmount(19.99)).toBe(1.82)
  })

  it('returns 0 for empty, negative, or invalid amounts', () => {
    expect(gstIncludedInInclusiveAmount(0)).toBe(0)
    expect(gstIncludedInInclusiveAmount(-5)).toBe(0)
    expect(gstIncludedInInclusiveAmount(Number.NaN)).toBe(0)
  })

  it('uses a stored GST amount when it is positive, otherwise infers from the total', () => {
    expect(displayGstIncluded(22, 1.5)).toBe(1.5)
    expect(displayGstIncluded(22, 0)).toBe(2)
    expect(displayGstIncluded(22, null)).toBe(2)
    expect(formatGstIncludedAud(11)).toBe('$1.00')
  })
})
