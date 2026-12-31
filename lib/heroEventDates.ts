/**
 * Hero event banner dates. The homepage compares stored instants directly,
 * so a picked day is stored as the start or end of that day in Brisbane (UTC+10, no DST).
 */
const BRISBANE_OFFSET_MS = 10 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

function brisbaneMidnight(input: string): number {
  return /^\d{4}-\d{2}-\d{2}$/.test(input || '') ? Date.parse(`${input}T00:00:00+10:00`) : NaN
}

export function heroEventStartFromInput(input: string): Date | undefined {
  const ms = brisbaneMidnight(input)
  return Number.isFinite(ms) ? new Date(ms) : undefined
}

/** Last millisecond of the picked day, so the banner stays up for the whole end date. */
export function heroEventEndFromInput(input: string): Date | undefined {
  const ms = brisbaneMidnight(input)
  return Number.isFinite(ms) ? new Date(ms + DAY_MS - 1) : undefined
}

/** YYYY-MM-DD for <input type="date">. Legacy UTC-midnight values map to the same day. */
export function heroEventDateToInput(value: Date | string | null | undefined): string {
  if (!value) return ''
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? new Date(ms + BRISBANE_OFFSET_MS).toISOString().slice(0, 10) : ''
}
