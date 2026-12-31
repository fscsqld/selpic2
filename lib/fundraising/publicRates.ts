import { DEFAULT_FUNDRAISING_SETTINGS, type FundraisingSettings } from '@/lib/fundraising/types'

/** The only fundraising settings that may reach the public landing page. */
export type PublicFundraisingRates = {
  parentDisplayRate: number
  donationRate: number
  partnershipTermMonths: number
}

function toNumber(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && value.trim()) return Number(value)
  return NaN
}

function rateOr(value: unknown, fallback: number): number {
  const n = toNumber(value)
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : fallback
}

export function toPublicFundraisingRates(
  settings: Partial<FundraisingSettings> | null | undefined
): PublicFundraisingRates {
  const months = Math.floor(toNumber(settings?.partnershipTermMonths))
  return {
    parentDisplayRate: rateOr(settings?.parentDisplayRate, DEFAULT_FUNDRAISING_SETTINGS.parentDisplayRate),
    donationRate: rateOr(settings?.donationRate, DEFAULT_FUNDRAISING_SETTINGS.donationRate),
    partnershipTermMonths:
      Number.isFinite(months) && months > 0 ? months : DEFAULT_FUNDRAISING_SETTINGS.partnershipTermMonths,
  }
}

/** Never throws; falls back to defaults on error or timeout. */
export async function loadPublicFundraisingRates(
  load: () => Promise<Partial<FundraisingSettings>>,
  timeoutMs = 5000
): Promise<PublicFundraisingRates> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const settings = await Promise.race([
      load(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs)
      }),
    ])
    return toPublicFundraisingRates(settings)
  } catch {
    return toPublicFundraisingRates(null)
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Apply configured values to the default FAQ wording. */
export function applyPublicFundraisingRates(text: string, rates: PublicFundraisingRates): string {
  const months = rates.partnershipTermMonths
  return text
    .replace('12-month terms', `${months}-month terms`)
    .replace('extend another year', months === 12 ? 'extend another year' : `extend for another ${months} month${months === 1 ? '' : 's'}`)
    .replace('(e.g. 5% OFF)', `(e.g. ${rates.parentDisplayRate}% OFF)`)
}

/** Fields edited on Admin → Fundraising → Settings. */
export const FUNDRAISING_GLOBAL_DEFAULT_FIELDS = [
  'parentDisplayRate',
  'donationRate',
  'partnershipTermMonths',
  'renewalNoticeDays',
  'inactivityMonths',
  'legalRetentionYears',
] as const

export type FundraisingGlobalDefaults = Pick<
  FundraisingSettings,
  (typeof FUNDRAISING_GLOBAL_DEFAULT_FIELDS)[number]
>

/** Merge the global-default fields over current server settings, keeping outreach settings intact. */
export function mergeFundraisingGlobalDefaults(
  current: FundraisingSettings,
  patch: Partial<FundraisingSettings>
): { ok: true; settings: FundraisingSettings } | { ok: false; error: string } {
  const next = { ...current }
  for (const key of FUNDRAISING_GLOBAL_DEFAULT_FIELDS) {
    if (patch[key] === undefined) continue
    const n = toNumber(patch[key])
    const isRate = key === 'parentDisplayRate' || key === 'donationRate'
    const min = isRate || key === 'renewalNoticeDays' ? 0 : 1
    if (!Number.isFinite(n) || n < min || (isRate && n > 100)) {
      return { ok: false, error: `Invalid value for ${key}. Use ${isRate ? '0 to 100' : `${min} or more`}.` }
    }
    next[key] = n
  }
  next.updatedAt = new Date().toISOString()
  return { ok: true, settings: next }
}
