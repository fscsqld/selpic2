import { CMS_TRACKED_LETTER_DEFAULT_PRICE } from './ausPostRetailRates'
import { TRACKED_LETTER_OPTION_ID } from './productShippingEligibility'

export type TrackedLetterPriceSource = {
  id?: string
  price?: number
  isActive?: boolean
}

function roundAud(value: number): number {
  return Number(value.toFixed(2))
}

/** Live Tracked Letter list price from Admin CMS; code default only when the row is missing. */
export function resolveTrackedLetterListPrice(
  options: TrackedLetterPriceSource[] | null | undefined
): number | null {
  if (!Array.isArray(options) || options.length === 0) {
    return CMS_TRACKED_LETTER_DEFAULT_PRICE
  }
  const row = options.find((option) => String(option?.id || '') === TRACKED_LETTER_OPTION_ID)
  if (!row || row.isActive === false) return null
  const price = Number(row.price)
  if (!Number.isFinite(price) || price < 0) return CMS_TRACKED_LETTER_DEFAULT_PRICE
  return roundAud(price)
}

export function formatAudPrice(price: number): string {
  return `$${roundAud(price).toFixed(2)}`
}

export function marketSUntrackedLetterCartEstimateCopy(
  trackedLetterPrice: number | null
): string {
  const trackedBit =
    trackedLetterPrice == null
      ? 'Parcel Post is available at checkout.'
      : `Tracked Letter (~${formatAudPrice(trackedLetterPrice)}) and Parcel Post are available at checkout.`
  return `Untracked letter is the default estimate for 1–3 Market S Single Item packs at 20 mm / 500 g or under. Extra sticker items can share that letter. ${trackedBit}`
}

export function trackedLetterCheckoutPriceHint(trackedLetterPrice: number | null): string {
  if (trackedLetterPrice == null) return ''
  return ` (~${formatAudPrice(trackedLetterPrice)} AusPost)`
}
