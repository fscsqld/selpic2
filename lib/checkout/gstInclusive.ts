/**
 * Storefront prices are GST-inclusive (Australia 10%).
 * Included GST is 1/11 of the GST-inclusive payable amount — display only, never added to the total.
 */

export function gstIncludedInInclusiveAmount(amount: number): number {
  const n = Number(amount)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round((n / 11) * 100) / 100
}

/** Prefer a stored GST amount when present; otherwise infer from the inclusive total. */
export function displayGstIncluded(
  amountInclusive: number,
  storedGst?: number | null
): number {
  if (typeof storedGst === 'number' && Number.isFinite(storedGst) && storedGst > 0) {
    return Math.round(storedGst * 100) / 100
  }
  return gstIncludedInInclusiveAmount(amountInclusive)
}

export function formatGstIncludedAud(
  amountInclusive: number,
  storedGst?: number | null
): string {
  return `$${displayGstIncluded(amountInclusive, storedGst).toFixed(2)}`
}
