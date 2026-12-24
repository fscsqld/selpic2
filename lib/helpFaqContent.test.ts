import { describe, expect, it } from 'vitest'
import {
  HELP_FAQ_CATEGORIES,
  HELP_FAQ_ITEMS,
  helpFaqAnswerText,
  helpFaqPlainCorpus,
} from './helpFaqContent'

describe('helpFaqContent', () => {
  it('keeps every FAQ answer in the crawlable corpus', () => {
    expect(HELP_FAQ_ITEMS.length).toBeGreaterThanOrEqual(17)
    for (const item of HELP_FAQ_ITEMS) {
      expect(item.q.trim().length).toBeGreaterThan(0)
      expect(helpFaqAnswerText(item).trim().length).toBeGreaterThan(20)
    }
    const corpus = helpFaqPlainCorpus()
    expect(corpus).toContain('authorised supplier arrangements')
    expect(corpus).toContain('registered with AICIS')
    expect(corpus).toContain('Mansfield, QLD')
  })

  it('keeps category coverage and linked policy answers', () => {
    const categoryIds = new Set(HELP_FAQ_CATEGORIES.map((category) => category.id))
    for (const item of HELP_FAQ_ITEMS) {
      expect(categoryIds.has(item.categoryId)).toBe(true)
    }
    const refundLinked = HELP_FAQ_ITEMS.filter((item) =>
      item.answer.some((part) => typeof part !== 'string' && part.href === '/refund')
    )
    expect(refundLinked.length).toBeGreaterThanOrEqual(3)
    expect(helpFaqAnswerText(refundLinked[0])).toContain('Refund Policy')
  })
})
