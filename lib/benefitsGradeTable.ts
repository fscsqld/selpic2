/** Display helpers for the public VIP table on /benefits. Checkout math lives elsewhere. */

export type BenefitsGradeConfig = {
  code: number
  name?: string
  nameEn?: string
  minAmount?: number
  isActive?: boolean
}

export type BenefitsGradeBenefit = {
  gradeCode: number
  isActive?: boolean
  baseDiscountPercentage?: number
  categoryDiscounts?: Record<string, number>
  freeShipping?: boolean
  minPurchaseAmount?: number
  allowPromoCodeStacking?: boolean
}

export type BenefitsCmsSnapshot = {
  configs: BenefitsGradeConfig[]
  benefits: BenefitsGradeBenefit[]
}

function rows<T>(value: unknown): T[] {
  return Array.isArray(value) ? value.filter((v): v is T => Boolean(v) && typeof v === 'object') : []
}

/** Copy only the fields the table shows; the CMS blob also holds promo codes. */
export function selectBenefitsCms(obj: Record<string, unknown> | null | undefined): BenefitsCmsSnapshot | null {
  const configs = rows<BenefitsGradeConfig>(obj?.vipGradeConfigs).map((c) => ({
    code: c.code,
    name: c.name,
    nameEn: c.nameEn,
    minAmount: c.minAmount,
    isActive: c.isActive,
  }))
  const benefits = rows<BenefitsGradeBenefit>(obj?.vipGradeBenefits).map((b) => ({
    gradeCode: b.gradeCode,
    isActive: b.isActive,
    baseDiscountPercentage: b.baseDiscountPercentage,
    categoryDiscounts: b.categoryDiscounts,
    freeShipping: b.freeShipping,
    minPurchaseAmount: b.minPurchaseAmount,
    allowPromoCodeStacking: b.allowPromoCodeStacking,
  }))
  return configs.length > 0 && benefits.length > 0 ? { configs, benefits } : null
}

function positiveAmount(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function formatBenefitsAmount(value: unknown): string {
  const n = positiveAmount(value)
  return `$${n.toLocaleString('en-AU', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

/** Total spend needed to reach a grade, matching calculateGrade. */
export function formatGradeSpend(config: BenefitsGradeConfig): string {
  if (config.isActive === false) return '—'
  const amount = positiveAmount(config.minAmount)
  if (amount > 0) return `${formatBenefitsAmount(amount)}+`
  return config.code === 0 ? '$0' : '—'
}

/** Basic has nothing to stack unless an admin gives it a discount. */
export function formatPromoStacking(row: {
  code: number
  stickersDiscount: number
  hotGoodsDiscount?: number
  stackingAllowed: boolean
}): string {
  if (row.code === 0 && !(row.stickersDiscount > 0) && !((row.hotGoodsDiscount ?? 0) > 0)) return 'Promo only'
  return row.stackingAllowed ? 'Yes' : 'No'
}

/** The per-order minimum only matters when an admin has set one. */
export function hasOrderMinimum(list: Array<{ minPurchaseAmount?: number }>): boolean {
  return list.some((row) => positiveAmount(row.minPurchaseAmount) > 0)
}
