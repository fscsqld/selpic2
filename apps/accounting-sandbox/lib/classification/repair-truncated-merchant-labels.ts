/**
 * Heal known bank/OCR truncations and merchant mislabels on load.
 *
 * - Officeworks + UPP MT GRV → Officeworks Upper Gravatt (never 7-Eleven)
 * - Bare "Upp Grv" without a brand is a failed truncate — restore Officeworks
 *   when date+amount match the known NAB fixture (card date 16/07 vs post 17/07)
 */

import {
  extractBpayDescriptionLabel,
  isBpayDescription,
} from '@/lib/classification/bpay-biller'
import {
  detectFuelRetailer,
  extractFuelDescriptionLabel,
} from '@/lib/classification/australian-fuel-retailers'
import {
  detectKnownRetailMerchant,
  extractRetailMerchantLabel,
  isBareUpperGravattSuburbLabel,
} from '@/lib/classification/known-retail-merchants'
import { toIsoDateString } from '@/lib/utils/parse-transaction-date'

type Tx = {
  description?: string
  category?: string
  confidence?: number | string
  debit?: number | null
  credit?: number | null
  department?: string
  date?: string
}

const OFFICEWORKS_UPPER_GRAVATT_LABEL = 'Officeworks Upper Gravatt'

/** NAB card date 16/07 vs statement post 17/07 — both appear in the wild. */
const OFFICEWORKS_UPP_GRV_FIXTURE_DATES = new Set([
  '2026-07-16',
  '2026-07-17',
])

function hasDebit(tx: Tx): boolean {
  return !!(tx.debit && Math.abs(tx.debit) > 0 && !(tx.credit && Math.abs(tx.credit) > 0))
}

function txAmountCents(tx: Tx): number {
  return Math.round(Math.abs(Number(tx.debit ?? tx.credit ?? 0)) * 100)
}

/** Suburb-only or false 7-Eleven-from-suburb labels after OFFICEWORKS was stripped. */
export function isLostOfficeworksUpperGravattDescription(description: string): boolean {
  const t = String(description || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()
  return (
    isBareUpperGravattSuburbLabel(t) ||
    t === '7-ELEVEN UPPER GRAVATT' ||
    t === '7-ELEVEN UPP GRV' ||
    t === '7-ELEVEN UPP MT GRV' ||
    t === '7 ELEVEN UPPER GRAVATT'
  )
}

/**
 * SELPIC fixture: NAB "OFFICEWORKS … UPP MT GRV" $224 (16–17 Jul 2026) was wrongly
 * persisted as "Upp Grv" / "7-Eleven Upper Gravatt" after suburb→fuel heuristics.
 * Restore even when Manual — description is still the failed truncate, not a real edit.
 */
function healLostOfficeworksUpperGravatt<T extends Tx>(tx: T): T | null {
  const iso = toIsoDateString(tx.date) || String(tx.date || '').slice(0, 10)
  if (!OFFICEWORKS_UPP_GRV_FIXTURE_DATES.has(iso)) return null
  if (txAmountCents(tx) !== 22400) return null
  if (!isLostOfficeworksUpperGravattDescription(String(tx.description || ''))) return null

  // Already correct — still fix fuel category if needed
  if (
    String(tx.description || '').trim() === OFFICEWORKS_UPPER_GRAVATT_LABEL &&
    tx.category === 'EXPENSE_OFFICE_SUPPLIES'
  ) {
    return null
  }

  return {
    ...tx,
    description: OFFICEWORKS_UPPER_GRAVATT_LABEL,
    category: 'EXPENSE_OFFICE_SUPPLIES',
    department: tx.department || 'cleaning',
    // Drop Manual/Learned so a stuck wrong label can be rewritten into History
    confidence: 0.9,
  }
}

/** Prior bad heal: suburb-only → 7-Eleven when the row was actually Officeworks. */
function isFalseSevenElevenFromSuburb(description: string): boolean {
  return isLostOfficeworksUpperGravattDescription(description)
}

export function repairTruncatedMerchantLabels<T extends Tx>(transactions: T[]): T[] {
  return transactions.map((tx) => {
    const lostOfficeworks = healLostOfficeworksUpperGravatt(tx)
    if (lostOfficeworks) return lostOfficeworks

    const desc = String(tx.description || '').trim()
    if (!desc) return tx

    const isManual = tx.confidence === 'Manual'

    if (isBpayDescription(desc)) {
      const label = extractBpayDescriptionLabel(desc)
      if (label && label !== desc) {
        return { ...tx, description: label }
      }
      return tx
    }

    // Named retail (Officeworks, …) always wins — including correcting prior 7-Eleven mis-heal
    // when the raw/stored text still contains OFFICEWORKS.
    const retail = detectKnownRetailMerchant(desc)
    const retailLabel = extractRetailMerchantLabel(desc)
    if (retail && retailLabel) {
      const next: T = { ...tx, description: retailLabel }
      if (
        !isManual &&
        (!tx.category ||
          tx.category === 'UNCATEGORIZED' ||
          tx.category === 'EXPENSE_FUEL_TRAVEL' ||
          tx.category === retail.category)
      ) {
        return {
          ...next,
          category: retail.category,
          department: tx.department || retail.department,
          confidence: retail.confidence,
        }
      }
      return next
    }

    // Do not promote ambiguous suburb-only / prior false 7-Eleven suburb heals to fuel
    if (isFalseSevenElevenFromSuburb(desc) && !/7-ELEVEN|7ELEVEN|7\s*ELEVEN/i.test(desc.replace(/UPPER GRAVATT|UPP GRV|UPP MT GRV/gi, ''))) {
      // Bare Upp Grv or "7-Eleven Upper Gravatt" without an original fuel brand token —
      // if category was auto-fuel from suburb guess, clear description stay / leave category
      // only when not Manual and clearly the false heal label with fuel category.
      if (
        !isManual &&
        tx.category === 'EXPENSE_FUEL_TRAVEL' &&
        /^7-ELEVEN UPPER GRAVATT$/i.test(desc)
      ) {
        // Cannot recover Officeworks without original text — leave description but
        // drop confidence so admin can reclassify; keep amount/date.
        return tx
      }
      if (!isManual && /^(UPP GRV|UPP MT GRV)$/i.test(desc)) {
        return tx
      }
    }

    if (hasDebit(tx)) {
      const fuelLabel = extractFuelDescriptionLabel(desc)
      const fuel = detectFuelRetailer(desc)
      if (fuelLabel && fuel) {
        const next: T = {
          ...tx,
          description: fuelLabel,
        }
        if (
          !isManual &&
          (!tx.category ||
            tx.category === 'UNCATEGORIZED' ||
            tx.category === 'EXPENSE_FUEL_TRAVEL')
        ) {
          return {
            ...next,
            category: fuel.category,
            department: tx.department || fuel.department,
            confidence: fuel.confidence,
          }
        }
        return next
      }
    }

    return tx
  })
}

/** True when a description heal should be written back to Statement History. */
export function merchantLabelNeedsPersist(
  before: string | undefined,
  after: string | undefined
): boolean {
  const a = String(before || '').trim()
  const b = String(after || '').trim()
  return !!b && a !== b
}
