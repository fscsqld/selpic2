import { describe, expect, it } from 'vitest'
import { formatReviewCountLabel } from './reviewCountLabel'

describe('formatReviewCountLabel', () => {
  it('uses singular copy for one review', () => {
    expect(formatReviewCountLabel(1)).toBe('1 review')
  })

  it('keeps plural copy for zero, two, and invalid counts', () => {
    expect(formatReviewCountLabel(0)).toBe('0 reviews')
    expect(formatReviewCountLabel(2)).toBe('2 reviews')
    expect(formatReviewCountLabel(undefined)).toBe('0 reviews')
  })
})
