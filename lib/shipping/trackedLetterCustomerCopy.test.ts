import { describe, expect, it } from 'vitest'
import { CMS_TRACKED_LETTER_DEFAULT_PRICE } from './ausPostRetailRates'
import {
  formatAudPrice,
  marketSUntrackedLetterCartEstimateCopy,
  resolveTrackedLetterListPrice,
  trackedLetterCheckoutPriceHint,
} from './trackedLetterCustomerCopy'

describe('Tracked Letter customer copy', () => {
  it('uses the live CMS Tracked Letter price, not the old $8.10 default', () => {
    const price = resolveTrackedLetterListPrice([
      { id: 'tracked-letter', price: 5.6, isActive: true },
    ])
    expect(price).toBe(5.6)
    expect(marketSUntrackedLetterCartEstimateCopy(price)).toContain('Tracked Letter (~$5.60)')
    expect(marketSUntrackedLetterCartEstimateCopy(price)).not.toContain('$8.10')
    expect(trackedLetterCheckoutPriceHint(price)).toBe(' (~$5.60 AusPost)')
  })

  it('falls back to the code default when the CMS list has not loaded yet', () => {
    expect(resolveTrackedLetterListPrice(null)).toBe(CMS_TRACKED_LETTER_DEFAULT_PRICE)
    expect(formatAudPrice(CMS_TRACKED_LETTER_DEFAULT_PRICE)).toBe('$8.10')
  })

  it('omits Tracked Letter copy when Admin has turned that option off', () => {
    expect(
      resolveTrackedLetterListPrice([{ id: 'tracked-letter', price: 5.6, isActive: false }])
    ).toBeNull()
    expect(marketSUntrackedLetterCartEstimateCopy(null)).not.toContain('Tracked Letter')
    expect(trackedLetterCheckoutPriceHint(null)).toBe('')
  })
})
