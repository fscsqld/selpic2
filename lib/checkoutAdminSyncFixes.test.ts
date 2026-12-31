import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  cms: {} as any,
  overrides: null as any,
  configError: false,
  writes: [] as any[],
  orders: [] as any[],
  ordersError: false,
  orderReads: 0,
  grade: 0,
}))

vi.mock('server-only', () => ({}))

vi.mock('@/lib/supabase/admin', () => {
  const client = {
    from(table: string) {
      if (table === 'game_promo_registrations') {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({ data: null, error: null }),
        }
        return chain
      }
      if (table === 'orders') {
        db.orderReads++
        const chain: any = {
          select: () => chain,
          not: () => chain,
          order: () => chain,
          range: async () => (db.ordersError ? { data: null, error: { message: 'down' } } : { data: db.orders, error: null }),
        }
        return chain
      }
      let key = ''
      const chain: any = {
        select: () => chain,
        eq: (_col: string, value: string) => {
          key = value
          return chain
        },
        maybeSingle: async () => {
          if (db.configError) return { data: null, error: { message: 'down' } }
          const value = key.includes('vip') ? db.overrides : db.cms
          return { data: value ? { value } : null, error: null }
        },
        upsert: async (row: any) => {
          db.writes.push(row)
          return { error: null }
        },
      }
      return chain
    },
  }
  return { getSupabaseAdmin: () => client, isSupabaseConfigured: () => true }
})

vi.mock('@/lib/server/resolveStorefrontVipGrade', () => ({
  resolveStorefrontVipGradeFromOrders: async () => ({ gradeCode: db.grade, totalSales: 0, orders: [], fromManualOverride: false }),
  countPromoUsageForEmail: () => 0,
}))

vi.mock('@/lib/server/readRegisteredGamePromo', () => ({
  readRegisteredGamePromo: async () => null,
}))

import { useContentStore } from '@/lib/contentStore'
import { calculateGrade } from '@/lib/vipGradeConfig'
import { formatPromoStacking } from '@/lib/benefitsGradeTable'
import { reconcileLocalVipOverride } from '@/lib/vipManualGradeOverride'
import {
  brisbaneTodayInputValue,
  formatWindowDate,
  fromDateInputValue,
  isWithinDateWindow,
  resolveWindowEnd,
  resolveWindowStart,
  toDateInputValue,
  toDateTimeLocalInputValue,
} from '@/lib/checkout/brisbaneDateWindow'
import {
  addableCheckoutPaymentTypes,
  describeThresholdShippingRule,
  fixedFeeForSave,
  paymentOrderLimitMessage,
  preselectedCheckoutPaymentId,
  vipMaxAmountForSave,
} from '@/lib/checkout/checkoutAdminGuards'
import { getPaymentFee } from '@/lib/checkout/paymentFee'
import {
  countPromoUsageByCode,
  effectivePromoUsageCount,
  validatePromoCodeForCheckout,
} from '@/lib/checkout/promoCheckoutDiscount'
import {
  computeVipCheckoutBenefit,
  resolveVipMarketSDiscount,
  vipDisplaySubtotal,
} from '@/lib/checkout/vipCheckoutDiscount'
import { applyServerCheckoutMoney } from '@/lib/orders/applyServerCheckoutMoney'
import { applyServerShippingToDraft } from '@/lib/orders/applyServerShippingToDraft'
import { readCmsShippingConfig } from '@/lib/server/cmsShippingConfig'
import {
  clearVipManualGradeOverride,
  getVipManualGradeOverrideForEmail,
  listVipManualGradeOverrides,
  upsertVipManualGradeOverride,
} from '@/lib/server/vipManualGradeOverridesStore'
import {
  chargedShippingContextForCart,
  computeChargedShippingPrice,
  resolveFreeShippingThreshold,
} from '@/lib/shipping/computeChargedShippingPrice'
import { getCartShippingRequirement, mergeShippingOptionsForCart } from '@/lib/shipping/productShippingEligibility'

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')
const store = () => useContentStore.getState() as any

// Mirrors the live CMS pricing config (Dec 2026).
function liveCms(): any {
  const ship = (id: string, name: string, price: number, order: number, extra: any = {}) => ({
    id, name, price, order, type: 'delivery', deliveryTime: '2–8 business days',
    tracking: true, insurance: false, isActive: true, isDefault: false, ...extra,
  })
  const vip = (gradeCode: number, base: number, extra: any = {}) => ({
    id: `vip-${gradeCode}`, gradeCode, gradeName: `G${gradeCode}`, isActive: true,
    baseDiscountPercentage: base, freeShipping: gradeCode >= 2, allowPromoCodeStacking: true,
    minPurchaseAmount: 0, ...extra,
  })
  const pay = (type: string, order: number, extra: any = {}) => ({
    id: `payment-${type}`, type, name: type, order, isActive: true, isDefault: false,
    fee: 0, feeType: 'fixed', requiresAuth: true, ...extra,
  })
  return {
    shippingOptions: [
      ship('market-s-untracked-letter', 'Untracked letter (Market S singles)', 3.7, 0, { tracking: false, alwaysFree: false, freeShippingWhenThresholdMet: true }),
      ship('standard-letter', 'Standard Letter', 3.7, 1, { tracking: false, isDefault: true, alwaysFree: false, freeShippingWhenThresholdMet: true, discountWhenThresholdMet: 0 }),
      ship('tracked-letter', 'Tracked Letter', 5.6, 2, { alwaysFree: false, freeShippingWhenThresholdMet: false, discountWhenThresholdMet: 2.4 }),
      ship('express-post', 'Express Post', 15.2, 3, { insurance: true, discountWhenThresholdMet: 2.4 }),
      ship('parcel-post', 'Parcel Post (Goods)', 11.7, 4, { alwaysFree: false, freeShippingWhenThresholdMet: false, discountWhenThresholdMet: 2.4 }),
      ship('local-pickup', 'Click & Collect (Mansfield)', 0, 5, { type: 'pickup', tracking: false, deliveryTime: 'Mon–Fri 9am–3pm' }),
    ],
    freeShippingSettings: { enabled: true, threshold: 70, message: 'Free shipping on orders over $70' },
    vipGradeConfigs: [
      { code: 0, minAmount: 0, maxAmount: 100, isActive: true },
      { code: 1, minAmount: 100, maxAmount: 300, isActive: true },
      { code: 2, minAmount: 300, maxAmount: 1000, isActive: true },
      { code: 3, minAmount: 1000, maxAmount: 3000, isActive: true },
      { code: 4, minAmount: 3000, isActive: true },
    ],
    vipGradeBenefits: [
      vip(0, 0),
      vip(1, 5, { maxDiscountAmount: 10000 }),
      vip(2, 10, { maxDiscountAmount: 20000 }),
      vip(3, 20, { maxDiscountAmount: 50000, categoryDiscounts: { HotGoods: 5 } }),
      vip(4, 50, { maxDiscountAmount: 100000, categoryDiscounts: { HotGoods: 10 }, minPurchaseAmount: undefined }),
    ],
    paymentOptions: [
      pay('stripe', 0), pay('card', 1, { isActive: false }), pay('paypal', 2),
      pay('bank', 3, { isDefault: true }), pay('cash', 4),
    ],
    promoCodes: [
      { id: 'p1', code: 'TESTTEN', isActive: true, discountType: 'percentage', discountValue: 10, usageCount: 0,
        startDate: '2020-01-01T00:00:00.000Z', endDate: '2099-01-01T00:00:00.000Z' },
    ],
  }
}

function load(mutate?: (cms: any) => void) {
  const cms = liveCms()
  mutate?.(cms)
  db.cms = JSON.parse(JSON.stringify(cms))
  ;(useContentStore as any).setState(cms)
}

const sticker = (price: number) => ({
  productId: 's1', name: 'Label', category: 'Stickers', subcategory: 'Basic',
  shippingClass: 'letter', shippingWeightGrams: 20, price, quantity: 1,
})
const mask = (price: number) => ({
  productId: 'm1', name: 'Mask', category: 'HotGoods', subcategory: 'Single Item', isHotGoods: true, price, quantity: 1,
})
const bundle = (price: number) => ({ ...mask(price), productId: 'b1', subcategory: 'Family Bundle' })

/** Build the draft the way checkout does, then run both server validators. */
async function checkout(item: any, grade: number | null, extra: any = {}) {
  const applyVip = grade !== null
  db.grade = grade ?? 0
  const subtotal = item.price * item.quantity
  const lines = [{ productId: item.productId, category: item.category, price: subtotal }]
  const vip = applyVip ? store().getVIPGradeBenefitForCheckout(grade, subtotal, lines) : null
  const all = store().getActiveShippingOptions()
  const req = getCartShippingRequirement([{ product: item, quantity: item.quantity }])
  const options = mergeShippingOptionsForCart(all, req, {
    marketSLetterFreeWhenThresholdMet: store().freeShippingSettings.marketSUntrackedLetterFreeWhenThresholdMet,
  }) as any[]
  expect(options.length).toBeGreaterThan(0)
  const charged: Record<string, number> = {}
  for (const option of options) {
    const price = computeChargedShippingPrice(
      option, subtotal, store().freeShippingSettings, Boolean(vip?.freeShipping),
      chargedShippingContextForCart(req.requiresParcel, all)
    )
    const draft: any = {
      items: [item], subtotal, shippingOptionId: option.id, shippingPrice: price, paymentFee: 0,
      discount: vip?.discount || 0, vipGradeCode: grade ?? 0, customer: { email: 'a@example.com' }, ...extra,
    }
    const shipped = await applyServerShippingToDraft(draft, { applyVip })
    const paid = await applyServerCheckoutMoney({ orderDraft: shipped, sessionEmail: 'a@example.com', paymentType: 'stripe', applyVip })
    expect(paid.discount).toBeCloseTo(extra.discount ?? vip?.discount ?? 0, 2)
    charged[option.id] = shipped.shippingPrice as number
  }
  return { charged, discount: vip?.discount || 0 }
}

beforeEach(() => {
  Object.assign(db, { overrides: null, configError: false, writes: [], orders: [], ordersError: false, orderReads: 0, grade: 0 })
  for (const m of ['log', 'warn', 'info', 'debug'] as const) vi.spyOn(console, m).mockImplementation(() => {})
  load()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('live config parity', () => {
  it('keeps live prices and discounts for every grade and guests', async () => {
    const rates = [0, 5, 10, 20, 50]
    const marketS = [0, 0, 0, 5, 10]
    for (const grade of [null, 0, 1, 2, 3, 4]) {
      const g = grade ?? 0
      const low = await checkout(sticker(40), grade)
      expect(low.discount).toBe((40 * rates[g]) / 100)
      expect(low.charged['standard-letter']).toBe(g >= 2 ? 0 : 3.7)
      expect(low.charged['tracked-letter']).toBe(g >= 2 ? 0 : 5.6)
      expect(low.charged['parcel-post']).toBe(g >= 2 ? 6.1 : 11.7)
      expect(low.charged['express-post']).toBe(g >= 2 ? 9.6 : 15.2)
      expect(low.charged['local-pickup']).toBe(0)
      const high = await checkout(sticker(100), grade)
      expect(high.charged['tracked-letter']).toBe(0)
      expect(high.charged['parcel-post']).toBe(0)
      expect(high.charged['express-post']).toBe(9.6)
      const single = await checkout(mask(10), grade)
      expect(single.discount).toBe((10 * marketS[g]) / 100)
      expect(single.charged['market-s-untracked-letter']).toBe(g >= 2 ? 0 : 3.7)
      expect(single.charged['tracked-letter']).toBe(g >= 2 ? 0 : 5.6)
      expect(single.charged['parcel-post']).toBe(g >= 2 ? 6.1 : 11.7)
      const parcel = await checkout(bundle(50), grade)
      expect(parcel.charged['parcel-post']).toBe(g >= 2 ? 0 : 11.7)
      expect(parcel.charged['express-post']).toBe(g >= 2 ? 3.5 : 15.2)
    }
  })

  it('moves VIP cover to Parcel Post when the cart outgrows a letter', async () => {
    expect((await checkout({ ...mask(10), quantity: 3 }, 2)).charged['parcel-post']).toBe(6.1)
    expect((await checkout({ ...mask(10), quantity: 4 }, 2)).charged['parcel-post']).toBe(0)
    expect((await checkout({ ...mask(25), quantity: 2 }, 2)).charged['parcel-post']).toBe(0)
    expect((await checkout({ ...sticker(1), quantity: 26 }, 2)).charged['parcel-post']).toBe(0)
  })

  it('keeps promo discounts for guests and members', async () => {
    await checkout(sticker(40), null, { promoCode: 'TESTTEN', discount: 4 })
    await checkout(sticker(40), 1, { promoCode: 'TESTTEN', discount: 6 })
  })

  it('keeps grades for contiguous ranges', () => {
    const configs = liveCms().vipGradeConfigs
    const samples = [[-5, 0], [0, 0], [99.99, 0], [100, 1], [299, 1], [300, 2], [1000, 3], [2999, 3], [3000, 4], [1e6, 4]]
    for (const [amount, grade] of samples) expect(calculateGrade(amount, configs)).toBe(grade)
    expect(calculateGrade(NaN, configs)).toBe(0)
  })
})

describe('VIP parity', () => {
  const event = { eventStartDate: '2020-01-01T00:00:00.000Z', eventEndDate: '2099-01-01T00:00:00.000Z' }

  it('applies the order minimum to VIP free shipping on both sides', async () => {
    load((cms) => { cms.vipGradeBenefits[2].minPurchaseAmount = 50 })
    expect((await checkout(sticker(40), 2)).charged['standard-letter']).toBe(3.7)
    expect((await checkout(sticker(50), 2)).charged['standard-letter']).toBe(0)
  })

  it('gives guests no Basic benefits', async () => {
    load((cms) => Object.assign(cms.vipGradeBenefits[0], { baseDiscountPercentage: 10, freeShipping: true }))
    expect((await checkout(sticker(40), null)).charged['standard-letter']).toBe(3.7)
    const member = await checkout(sticker(40), 0)
    expect(member.charged['standard-letter']).toBe(0)
    expect(member.discount).toBe(4)
  })

  it('passes applyVip to both server shipping checks', () => {
    for (const file of ['app/api/stripe/checkout/route.ts', 'lib/orders/sanitizeStorefrontBankOrderDraft.ts']) {
      expect(read(file)).toMatch(/applyServerShippingToDraft\(\w+, \{ applyVip \}\)/)
    }
  })

  it('applies event cap and event free shipping on both sides', async () => {
    load((cms) => Object.assign(cms.vipGradeBenefits[1], event, {
      eventDiscountPercentage: 20, eventMaxDiscountAmount: 6, eventFreeShipping: true,
    }))
    const result = await checkout(sticker(40), 1)
    expect(result.discount).toBe(6)
    expect(result.charged['standard-letter']).toBe(0)
  })

  it('ignores event overrides outside the event', async () => {
    load((cms) => Object.assign(cms.vipGradeBenefits[1], {
      eventStartDate: '2020-01-01T00:00:00.000Z', eventEndDate: '2020-02-01T00:00:00.000Z',
      eventMaxDiscountAmount: 1, eventFreeShipping: true,
    }))
    const result = await checkout(sticker(40), 1)
    expect(result.discount).toBe(2)
    expect(result.charged['standard-letter']).toBe(3.7)
  })

  it('falls back to the highest reached grade in a gap', () => {
    const configs = liveCms().vipGradeConfigs
    configs[2].minAmount = 400
    configs[4].maxAmount = 5000
    expect(calculateGrade(350, configs)).toBe(1)
    expect(calculateGrade(9000, configs)).toBe(4)
    expect(calculateGrade(350, [...configs].reverse())).toBe(1)
    expect(calculateGrade(50, [{ code: 1, minAmount: 100, maxAmount: 200 }])).toBe(0)
    expect(vipMaxAmountForSave('')).toBeUndefined()
    expect(vipMaxAmountForSave(0)).toBeUndefined()
    expect(vipMaxAmountForSave(300)).toBe(300)
  })
})

describe('threshold, fees and promo limits', () => {
  it('honors a zero threshold and defaults invalid ones', async () => {
    expect(resolveFreeShippingThreshold(0)).toBe(0)
    expect(resolveFreeShippingThreshold('55')).toBe(55)
    for (const bad of [undefined, null, '', 'abc', NaN, Infinity]) expect(resolveFreeShippingThreshold(bad)).toBe(70)
    load((cms) => { cms.freeShippingSettings.threshold = 0 })
    expect((await readCmsShippingConfig()).freeShippingSettings.threshold).toBe(0)
    expect((await checkout(sticker(10), null)).charged['standard-letter']).toBe(0)
  })

  const draft = (extra: any = {}): any => ({
    items: [sticker(40)], subtotal: 40, shippingPrice: 0, paymentFee: 0, discount: 0, customer: {}, ...extra,
  })
  const pay = (extra: any = {}, paymentType = 'stripe') =>
    applyServerCheckoutMoney({ orderDraft: draft(extra), sessionEmail: 'a@example.com', paymentType })

  it('charges no fee for the fallback Stripe option', async () => {
    load((cms) => Object.assign(cms.paymentOptions[0], { fee: 2, isActive: false }))
    expect((await pay()).paymentFee).toBe(0)
    load((cms) => Object.assign(cms.paymentOptions[0], { fee: 2 }))
    expect((await pay({ paymentFee: 2 })).paymentFee).toBe(2)
    await expect(pay()).rejects.toThrow(/fee mismatch/)
  })

  it('enforces the total promo limit from the ledger only when set', async () => {
    const promo = { promoCode: 'testten', discount: 4 }
    db.orders = [{ promoCode: 'TESTTEN', status: 'paid' }, { promoCode: 'testten', status: 'pending' }, { promoCode: 'TESTTEN', status: 'cancelled' }]
    await pay(promo)
    expect(db.orderReads).toBe(0)
    load((cms) => { cms.promoCodes[0].usageLimit = 3 })
    expect((await pay(promo)).discount).toBe(4)
    load((cms) => { cms.promoCodes[0].usageLimit = 2 })
    await expect(pay(promo)).rejects.toThrow(/usage limit/)
    db.ordersError = true
    expect((await pay(promo)).discount).toBe(4)
    expect(db.writes).toHaveLength(0)
  })

  it('counts usage per code', () => {
    const counts = countPromoUsageByCode([{ promoCode: ' a1 ' }, { promoCode: 'A1' }, { promoCode: '' }, null])
    expect(counts).toEqual({ A1: 2 })
    expect(effectivePromoUsageCount({ code: 'a1', usageCount: 1 }, counts)).toBe(2)
    expect(effectivePromoUsageCount({ code: 'a1', usageCount: 1 }, null)).toBe(1)
  })
})

describe('Brisbane date windows', () => {
  const day = '2027-07-23T00:00:00.000Z'

  it('covers the whole Brisbane day', () => {
    expect(resolveWindowStart(day).toISOString()).toBe('2027-07-22T14:00:00.000Z')
    expect(resolveWindowEnd(day).toISOString()).toBe('2027-07-23T13:59:59.999Z')
    expect(isWithinDateWindow(day, day, new Date('2027-07-23T00:00:00+10:00'))).toBe(true)
    expect(isWithinDateWindow(day, day, new Date('2027-07-23T23:59:59+10:00'))).toBe(true)
    expect(isWithinDateWindow(day, day, new Date('2027-07-24T00:00:00+10:00'))).toBe(false)
    expect(isWithinDateWindow(day, undefined)).toBe(false)
  })

  it('leaves exact timestamps alone', () => {
    const exact = '2027-07-23T05:30:00.000Z'
    expect(resolveWindowStart(exact).toISOString()).toBe(exact)
    expect(resolveWindowEnd(exact).toISOString()).toBe(exact)
    expect(fromDateInputValue('2027-07-23', exact).toISOString()).toBe(exact)
    expect(fromDateInputValue('2027-07-24', exact).toISOString()).toBe('2027-07-24T00:00:00.000Z')
  })

  it('agrees on client and server at the edges', () => {
    const promo = { id: 'p', code: 'EDGE', isActive: true, discountType: 'fixed', discountValue: 1, usageCount: 0, startDate: day, endDate: day }
    const benefit = { id: 'v', gradeCode: 1, isActive: true, baseDiscountPercentage: 10, eventStartDate: day, eventEndDate: day, eventFreeShipping: true }
    ;(useContentStore as any).setState({ promoCodes: [promo], vipGradeBenefits: [benefit] })
    vi.useFakeTimers()
    for (const [at, ok] of [
      ['2027-07-22T23:59:59+10:00', false], ['2027-07-23T00:00:01+10:00', true],
      ['2027-07-23T20:00:00+10:00', true], ['2027-07-24T00:00:01+10:00', false],
    ] as const) {
      vi.setSystemTime(new Date(at))
      expect(validatePromoCodeForCheckout(promo, 50).valid).toBe(ok)
      expect(store().validatePromoCode('EDGE', 50).valid).toBe(ok)
      expect(computeVipCheckoutBenefit([benefit], 1, 50)?.freeShipping).toBe(ok)
      expect(store().getVIPGradeBenefitForCheckout(1, 50).freeShipping).toBe(ok)
    }
  })

  it('round-trips admin inputs', () => {
    expect(toDateInputValue(fromDateInputValue('2027-07-23'))).toBe('2027-07-23')
    expect(toDateInputValue(day)).toBe('2027-07-23')
    expect(brisbaneTodayInputValue(new Date('2027-07-22T15:00:00Z'))).toBe('2027-07-23')
    expect(formatWindowDate(day)).toBe(new Date(day).toLocaleDateString(undefined, { timeZone: 'UTC' }))
    expect(formatWindowDate('nope')).toBe('—')
    const local = new Date(2027, 6, 23, 15, 45)
    expect(toDateTimeLocalInputValue(local.toISOString())).toBe('2027-07-23T15:45')
    expect(new Date(toDateTimeLocalInputValue(local)).getTime()).toBe(local.getTime())
  })
})

describe('manual VIP overrides', () => {
  const row = { email: 'a@example.com', gradeCode: 3, reason: 'gift', updatedAt: '2026-12-01T00:00:00Z' }

  it('aborts writes when the read fails', async () => {
    db.configError = true
    expect((await upsertVipManualGradeOverride({ email: 'b@example.com', gradeCode: 1 })).ok).toBe(false)
    expect((await clearVipManualGradeOverride(row.email)).ok).toBe(false)
    expect((await listVipManualGradeOverrides()).ok).toBe(false)
    expect(await getVipManualGradeOverrideForEmail(row.email)).toBeNull()
    expect(db.writes).toHaveLength(0)
  })

  it('lists and preserves other overrides', async () => {
    expect(await listVipManualGradeOverrides()).toEqual({ ok: true, overrides: [] })
    db.overrides = { updatedAt: '', byEmail: { [row.email]: row } }
    expect(await listVipManualGradeOverrides()).toEqual({ ok: true, overrides: [row] })
    await upsertVipManualGradeOverride({ email: 'b@example.com', gradeCode: 1 })
    expect(Object.keys(db.writes[0].value.byEmail)).toHaveLength(2)
  })

  it('reconciles local profiles with the server', () => {
    const user = { email: 'A@example.com', currentGrade: 0 }
    const patch = reconcileLocalVipOverride(user, [row])
    expect(patch).toMatchObject({ currentGrade: 3, manualGradeOverride: true, gradeOverrideReason: 'gift' })
    expect(reconcileLocalVipOverride({ ...user, ...patch }, [row])).toBeNull()
    expect(reconcileLocalVipOverride({ ...user, ...patch }, [])).toMatchObject({ manualGradeOverride: false })
    expect(reconcileLocalVipOverride(user, [])).toBeNull()
  })
})

describe('admin guards', () => {
  it('keeps the Market S letter and Stripe on', () => {
    const id = 'market-s-untracked-letter'
    store().toggleShippingOptionActive(id)
    store().updateShippingOption(id, { isActive: false, price: 4 })
    expect(store().getShippingOption(id)).toMatchObject({ isActive: true, price: 4 })
    store().togglePaymentOptionActive('payment-stripe')
    store().deletePaymentOption('payment-stripe')
    expect(store().getPaymentOption('payment-stripe').isActive).toBe(true)
    store().togglePaymentOptionActive('payment-bank')
    expect(store().getPaymentOption('payment-bank').isActive).toBe(false)
  })

  it('keeps a single default shipping option', () => {
    store().updateShippingOption('tracked-letter', { isDefault: true })
    expect(store().getDefaultShippingOption().id).toBe('tracked-letter')
    store().addShippingOption({ name: 'New', price: 5, isActive: true, isDefault: true, order: 9 })
    expect(store().shippingOptions.filter((o: any) => o.isDefault)).toHaveLength(1)
  })

  it('rejects duplicate promo codes and VIP benefits', () => {
    store().addPromoCode({ code: ' testten ', isActive: true })
    expect(store().promoCodes).toHaveLength(1)
    store().updatePromoCode('p1', { code: 'TESTTEN', discountValue: 12 })
    expect(store().promoCodes[0].discountValue).toBe(12)
    store().addVIPGradeBenefit({ gradeCode: 1, isActive: true, baseDiscountPercentage: 1 })
    expect(store().vipGradeBenefits).toHaveLength(5)
    store().addVIPGradeBenefit({ gradeCode: 1, isActive: false, baseDiscountPercentage: 1 })
    const added = store().vipGradeBenefits[5]
    store().toggleVIPGradeBenefitActive(added.id)
    expect(store().vipGradeBenefits[5].isActive).toBe(false)
  })

  it('describes what checkout really does', () => {
    const { paymentOptions } = liveCms()
    expect(preselectedCheckoutPaymentId(paymentOptions)).toBe('payment-stripe')
    expect(preselectedCheckoutPaymentId(paymentOptions.slice(1))).toBeNull()
    expect(addableCheckoutPaymentTypes(paymentOptions)).toEqual([])
    expect(addableCheckoutPaymentTypes([{ type: 'stripe' }]).map((t) => t.type)).toEqual(['bank'])
    expect(describeThresholdShippingRule({ id: 'express-post' })).toMatch(/difference/)
    expect(describeThresholdShippingRule({ id: 'tracked-letter' })).toMatch(/is free/)
    expect(paymentOrderLimitMessage({ minOrderAmount: 10, maxOrderAmount: 20 }, 30)).toBe('Maximum order: $20')
    expect(paymentOrderLimitMessage({ minOrderAmount: 10 }, 5)).toBe('Minimum order: $10')
    expect(paymentOrderLimitMessage({}, 5)).toBeNull()
    const stale = { fee: 3, feeType: 'percentage', feePercentage: 0 }
    expect(getPaymentFee({ ...stale, fee: fixedFeeForSave(stale) }, 50)).toBe(0)
    expect(fixedFeeForSave({ fee: 3, feeType: 'fixed' })).toBe(3)
  })
})

describe('VIP display', () => {
  it('keeps live /benefits output', () => {
    const rows = liveCms().vipGradeBenefits.map((b: any) => ({
      code: b.gradeCode, stickersDiscount: b.baseDiscountPercentage,
      hotGoodsDiscount: resolveVipMarketSDiscount(b), stackingAllowed: b.allowPromoCodeStacking !== false,
    }))
    expect(rows.map((r: any) => r.hotGoodsDiscount)).toEqual([0, 0, 0, 5, 10])
    expect(rows.map(formatPromoStacking)).toEqual(['Promo only', 'Yes', 'Yes', 'Yes', 'Yes'])
  })

  it('follows actual values', () => {
    expect(resolveVipMarketSDiscount(undefined)).toBe(0)
    expect(resolveVipMarketSDiscount({ gradeCode: 4 })).toBe(10)
    expect(resolveVipMarketSDiscount({ gradeCode: 3, categoryDiscounts: { 'Market S': 0 } })).toBe(0)
    expect(formatPromoStacking({ code: 4, stickersDiscount: 50, stackingAllowed: false })).toBe('No')
    expect(formatPromoStacking({ code: 0, stickersDiscount: 5, stackingAllowed: true })).toBe('Yes')
  })

  it('shows profile benefits above a high order minimum', () => {
    expect(vipDisplaySubtotal({ minPurchaseAmount: 0 })).toBe(100)
    expect(vipDisplaySubtotal(undefined)).toBe(100)
    load((cms) => { cms.vipGradeBenefits[2].minPurchaseAmount = 250 })
    const subtotal = vipDisplaySubtotal(store().getActiveVIPGradeBenefit(2))
    expect(store().getVIPGradeBenefitForCheckout(2, subtotal).freeShipping).toBe(true)
  })
})
