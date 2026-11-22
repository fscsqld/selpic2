/**
 * Outstanding BAS GST on the Balance Sheet vs period-net 1A−1B.
 *
 * Learned (SELPIC FY): FY net GST Payable $747 ≈ Q4 due $765 − Q3 trading credit $18.
 * After earlier quarters are lodged and any ATO refund is paid into the bank, the
 * liability that remains is the **latest BAS quarter** net.
 *
 * ATO bank deposits (NON_TAXABLE_ATO_GST_REFUND) are Cash — not a GST payable
 * reduction labelled “prior BAS credits”.
 *
 * ATO BPAY remittances (`EXPENSE_ATO_GST_BAS`) settle that liability — subtract
 * payments after the prior quarter end (through as-at) so a $765 GST payment
 * clears the ~$765 Q4 due.
 */

import {
  breakdownGstByBasQuarter,
  type GstQuarterSlice,
} from '@/lib/gst/gst-period-breakdown'
import {
  calculateBusinessMetrics,
  type Transaction,
} from '@/lib/utils/business-calculations'

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100
}

function txDate(tx: Transaction): string {
  return String(tx.date || '').slice(0, 10)
}

/**
 * Sum ATO GST/BAS remittance debits after `afterDate` (exclusive) through `asAtDate`.
 * Used to clear the latest quarter's outstanding payable once BPAY settles it.
 */
export function sumAtoGstBasPaymentsSince(
  transactions: Transaction[],
  afterDate: string,
  asAtDate: string
): number {
  let sum = 0
  for (const tx of transactions) {
    if (tx.category !== 'EXPENSE_ATO_GST_BAS') continue
    const debit = Math.abs(Number(tx.debit) || 0)
    if (debit <= 0) continue
    const d = txDate(tx)
    if (!d || d <= afterDate || d > asAtDate) continue
    sum += debit
  }
  return roundMoney(sum)
}

export type OutstandingBasGstPosition = {
  latestQuarter: GstQuarterSlice | null
  /** max(0, latest quarter 1A − 1B − ATO remittances) — amount still due for that BAS */
  outstandingPayable: number
  /** max(0, latest quarter 1B − 1A) */
  outstandingReceivable: number
  /** max(0, whole-window 1A − 1B) — keeps BS coherent with cash P&L */
  periodNetPayable: number
  /** Prior quarters' net credits already in the window (e.g. Q3 ~$18 refund) */
  settledPriorCreditsInPeriod: number
  /** ATO GST/BAS BPAY debits applied against the latest quarter liability */
  atoGstPaymentsApplied: number
}

/**
 * Latest BAS quarter ending on/before asAtDate that has GST activity in `transactions`.
 */
export function resolveOutstandingBasGstPosition(
  transactions: Transaction[],
  asAtDate: string,
  accountType: 'individual' | 'company' | 'sole_trader' = 'company',
  gstRegistered: boolean = true
): OutstandingBasGstPosition {
  const empty: OutstandingBasGstPosition = {
    latestQuarter: null,
    outstandingPayable: 0,
    outstandingReceivable: 0,
    periodNetPayable: 0,
    settledPriorCreditsInPeriod: 0,
    atoGstPaymentsApplied: 0,
  }
  if (!gstRegistered || accountType === 'individual' || transactions.length === 0) {
    return empty
  }

  const metrics = calculateBusinessMetrics(
    transactions,
    0,
    accountType,
    0,
    gstRegistered
  )
  const periodNet = roundMoney(metrics.gstPayable - metrics.gstClaimable)
  const periodNetPayable = periodNet > 0 ? periodNet : 0

  const slices = breakdownGstByBasQuarter(
    transactions,
    accountType,
    gstRegistered
  ).filter((s) => s.endDate <= asAtDate)

  if (slices.length === 0) {
    return { ...empty, periodNetPayable }
  }

  const latest = slices[slices.length - 1]
  const priorEnd =
    slices.length >= 2 ? slices[slices.length - 2].endDate : '0000-01-01'
  const latestNet = roundMoney(latest.gstPayable - latest.gstClaimable)
  const atoGstPaymentsApplied = sumAtoGstBasPaymentsSince(
    transactions,
    priorEnd,
    asAtDate
  )
  const netAfterPayments = roundMoney(latestNet - atoGstPaymentsApplied)
  const outstandingPayable = netAfterPayments > 0 ? netAfterPayments : 0
  const outstandingReceivable =
    latestNet < 0 && atoGstPaymentsApplied === 0
      ? roundMoney(-latestNet)
      : 0
  const settledPriorCreditsInPeriod = roundMoney(
    Math.max(0, Math.max(0, latestNet) - periodNetPayable)
  )

  return {
    latestQuarter: latest,
    outstandingPayable,
    outstandingReceivable,
    periodNetPayable,
    settledPriorCreditsInPeriod,
    atoGstPaymentsApplied,
  }
}
