import { describe, expect, it } from 'vitest'
import {
  detectFuelRetailer,
  extractFuelDescriptionLabel,
} from '@/lib/classification/australian-fuel-retailers'
import {
  detectKnownRetailMerchant,
  extractRetailMerchantLabel,
} from '@/lib/classification/known-retail-merchants'
import { cleanTransactionDescription } from '@/lib/dashboard/clean-transaction-description'
import { repairTruncatedMerchantLabels } from '@/lib/classification/repair-truncated-merchant-labels'
import { detectSelpicCompanyRule } from '@/lib/classification/selpic-company-rules'

const OFFICEWORKS_NAB =
  'V3055 16/07 OFFICEWORKS 0431 UPP MT GRV 74363966197'

describe('Officeworks Upper Gravatt — never 7-Eleven', () => {
  it('detects Officeworks brand and label with Upper Gravatt', () => {
    expect(detectKnownRetailMerchant(OFFICEWORKS_NAB)?.brand).toBe('Officeworks')
    expect(extractRetailMerchantLabel(OFFICEWORKS_NAB)).toBe('Officeworks Upper Gravatt')
  })

  it('does not classify Officeworks + UPP MT GRV as fuel', () => {
    expect(detectFuelRetailer(OFFICEWORKS_NAB)).toBeNull()
    expect(extractFuelDescriptionLabel(OFFICEWORKS_NAB)).toBeNull()
  })

  it('display cleaner shows Officeworks Upper Gravatt', () => {
    expect(cleanTransactionDescription(OFFICEWORKS_NAB)).toBe('Officeworks Upper Gravatt')
  })

  it('company rule → office supplies', () => {
    expect(
      detectSelpicCompanyRule(OFFICEWORKS_NAB, 224, null)?.category
    ).toBe('EXPENSE_OFFICE_SUPPLIES')
  })

  it('hydrate repairs full NAB line and prior false 7-Eleven $224 fixture', () => {
    const fromRaw = repairTruncatedMerchantLabels([
      {
        date: '2026-07-17',
        description: OFFICEWORKS_NAB,
        debit: 224,
        credit: null,
        category: 'UNCATEGORIZED',
      },
    ])
    expect(fromRaw[0].description).toBe('Officeworks Upper Gravatt')
    expect(fromRaw[0].category).toBe('EXPENSE_OFFICE_SUPPLIES')

    const fromBadHeal = repairTruncatedMerchantLabels([
      {
        date: '2026-07-17',
        description: '7-Eleven Upper Gravatt',
        debit: 224,
        credit: null,
        category: 'EXPENSE_FUEL_TRAVEL',
      },
    ])
    expect(fromBadHeal[0].description).toBe('Officeworks Upper Gravatt')
    expect(fromBadHeal[0].category).toBe('EXPENSE_OFFICE_SUPPLIES')

    const fromUppGrv = repairTruncatedMerchantLabels([
      {
        date: '17/07/2026',
        description: 'Upp Grv',
        debit: 224,
        credit: null,
        category: 'EXPENSE_FUEL_TRAVEL',
      },
    ])
    expect(fromUppGrv[0].description).toBe('Officeworks Upper Gravatt')
    expect(fromUppGrv[0].category).toBe('EXPENSE_OFFICE_SUPPLIES')
  })

  it('heals Upp Grv $224 on card date 16/07 and stuck Manual rows', () => {
    const fromCardDate = repairTruncatedMerchantLabels([
      {
        date: '2026-07-16',
        description: 'Upp Grv',
        debit: 224,
        credit: null,
        category: 'EXPENSE_FUEL_TRAVEL',
        confidence: 'Manual',
      },
    ])
    expect(fromCardDate[0].description).toBe('Officeworks Upper Gravatt')
    expect(fromCardDate[0].category).toBe('EXPENSE_OFFICE_SUPPLIES')
  })

  it('display cleaner maps bare Upp Grv to Officeworks Upper Gravatt', () => {
    expect(cleanTransactionDescription('Upp Grv')).toBe('Officeworks Upper Gravatt')
    expect(cleanTransactionDescription('UPP MT GRV')).toBe('Officeworks Upper Gravatt')
  })

  it('bare Gravatt East) without Officeworks can still be 7-Eleven location hint', () => {
    expect(detectFuelRetailer('Gravatt East)')?.brand).toBe('7-Eleven')
  })
})
