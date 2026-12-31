/**
 * Validity windows for promo codes and VIP events (client + server).
 *
 * Admin date pickers store a calendar day as UTC midnight. Such values mean a whole
 * Brisbane day (UTC+10, no daylight saving). Timestamps with a time of day are exact.
 */

export type DateWindowValue = string | Date | null | undefined

const DAY_MS = 24 * 60 * 60 * 1000
const BRISBANE_OFFSET_MS = 10 * 60 * 60 * 1000

function toMs(value: DateWindowValue): number {
  if (value === null || value === undefined || value === '') return NaN
  return new Date(value).getTime()
}

export function isDateOnlyValue(value: DateWindowValue): boolean {
  const ms = toMs(value)
  return Number.isFinite(ms) && ms % DAY_MS === 0
}

/** First valid instant: 00:00 Brisbane for date-only values. */
export function resolveWindowStart(value: string | Date): Date {
  const date = new Date(value)
  return isDateOnlyValue(date) ? new Date(date.getTime() - BRISBANE_OFFSET_MS) : date
}

/** Last valid instant: 23:59:59.999 Brisbane for date-only values. */
export function resolveWindowEnd(value: string | Date): Date {
  const date = new Date(value)
  return isDateOnlyValue(date) ? new Date(date.getTime() - BRISBANE_OFFSET_MS + DAY_MS - 1) : date
}

export function isWithinDateWindow(start: DateWindowValue, end: DateWindowValue, now = new Date()): boolean {
  if (!start || !end) return false
  return now >= resolveWindowStart(start) && now <= resolveWindowEnd(end)
}

/** YYYY-MM-DD for an <input type="date">. */
export function toDateInputValue(value: DateWindowValue): string {
  const ms = toMs(value)
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : ''
}

/** Today's Brisbane calendar day as YYYY-MM-DD. */
export function brisbaneTodayInputValue(now = new Date(), addDays = 0): string {
  return new Date(now.getTime() + BRISBANE_OFFSET_MS + addDays * DAY_MS).toISOString().slice(0, 10)
}

/** Stored value for a picked day. An unchanged day keeps the original timestamp. */
export function fromDateInputValue(input: string, original?: DateWindowValue): Date {
  if (original && toDateInputValue(original) === input) return new Date(original)
  return new Date(input)
}

/** Show the picked calendar day in every browser time zone. */
export function formatWindowDate(value: DateWindowValue): string {
  const ms = toMs(value)
  if (!Number.isFinite(ms)) return '—'
  const date = new Date(ms)
  return isDateOnlyValue(date) ? date.toLocaleDateString(undefined, { timeZone: 'UTC' }) : date.toLocaleDateString()
}

/** YYYY-MM-DDTHH:mm in local time, matching how `new Date(input)` reads <input type="datetime-local">. */
export function toDateTimeLocalInputValue(value: DateWindowValue): string {
  const ms = toMs(value)
  if (!Number.isFinite(ms)) return ''
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
