import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatBenefitsAmount, formatGradeSpend, hasOrderMinimum, selectBenefitsCms } from './benefitsGradeTable'
import { calculateGrade } from './vipGradeConfig'

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')

describe('benefits grade table', () => {
  const configs = [
    { code: 0, minAmount: 0, maxAmount: 100 },
    { code: 1, minAmount: 100, maxAmount: 3000 },
    { code: 4, minAmount: 3000 },
  ]

  it('shows the same thresholds checkout uses', () => {
    expect(configs.map(formatGradeSpend)).toEqual(['$0', '$100+', '$3,000+'])
    for (const c of configs) expect(calculateGrade(c.minAmount, configs)).toBe(c.code)
  })

  it('does not invent a threshold for missing or inactive grades', () => {
    expect(formatGradeSpend({ code: 2 })).toBe('—')
    expect(formatGradeSpend({ code: 2, minAmount: 0 })).toBe('—')
    expect(formatGradeSpend({ code: 2, minAmount: 300, isActive: false })).toBe('—')
    expect(formatBenefitsAmount(49.5)).toBe('$49.50')
  })

  it('shows the order minimum column only when one is set', () => {
    expect(hasOrderMinimum([{ minPurchaseAmount: 0 }, {}])).toBe(false)
    expect(hasOrderMinimum([{ minPurchaseAmount: 0 }, { minPurchaseAmount: 20 }])).toBe(true)
  })

  it('passes only table fields to the page', () => {
    const cms = selectBenefitsCms({
      promoCodes: [{ code: 'SECRET' }],
      vipGradeConfigs: [{ code: 1, minAmount: 150, benefits: ['internal'] }],
      vipGradeBenefits: [{ gradeCode: 1, baseDiscountPercentage: 5, additionalBenefits: ['internal'] }],
    })
    expect(cms?.configs[0].minAmount).toBe(150)
    expect(JSON.stringify(cms)).not.toMatch(/SECRET|internal/)
    expect(selectBenefitsCms(null)).toBeNull()
    expect(selectBenefitsCms({ vipGradeConfigs: configs })).toBeNull()
  })
})

describe('promo code logging', () => {
  it('keeps promo codes out of the browser console', () => {
    for (const file of ['lib/contentStore.ts', 'app/checkout/page.tsx', 'components/GamePromoCodeSync.tsx']) {
      const calls = read(file).match(/console\.(log|info|debug|warn|table)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g) || []
      for (const call of calls) {
        const args = call
          .replace(/^console\.\w+\(\s*(['"`])(?:(?!\1)[\s\S])*\1/, '')
          .replace(/promoCode\.discount(Type|Value)/g, '')
        expect(args, `${file}: ${call}`).not.toMatch(/promoCode|normalizedCode|pending\.code|\.code\)|^\s*,\s*validation\s*\)$/)
      }
    }
  })
})
