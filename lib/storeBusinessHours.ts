/**
 * Canonical Mansfield store / Click & Collect hours.
 * Matches the public Google listing: Mon–Fri 9am–3pm, Sat–Sun closed.
 */

export const STORE_PICKUP_OPEN = '09:00'
export const STORE_PICKUP_CLOSE = '15:00'

export const STORE_HOURS_SHORT = 'Mon–Fri 9am–3pm'
export const STORE_HOURS_FOOTER = 'Hours: Mon–Fri 9am–3pm AEST (Sat–Sun closed)'
export const STORE_HOURS_CUSTOMER_SERVICE =
  'Customer Service Hours: Mon–Fri 9am–3pm (Sat–Sun closed)'
export const STORE_PICKUP_DELIVERY_TIME = 'Mon–Fri 9am–3pm'
export const STORE_PICKUP_COLLECTION_LINE =
  'Collect from our Mansfield store, Mon–Fri 9am–3pm. Sat–Sun closed.'

export type StoreDayHours = { open?: string; close?: string; closed?: boolean }

export const DEFAULT_PICKUP_BUSINESS_HOURS: Record<
  'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday',
  StoreDayHours
> = {
  monday: { open: STORE_PICKUP_OPEN, close: STORE_PICKUP_CLOSE, closed: false },
  tuesday: { open: STORE_PICKUP_OPEN, close: STORE_PICKUP_CLOSE, closed: false },
  wednesday: { open: STORE_PICKUP_OPEN, close: STORE_PICKUP_CLOSE, closed: false },
  thursday: { open: STORE_PICKUP_OPEN, close: STORE_PICKUP_CLOSE, closed: false },
  friday: { open: STORE_PICKUP_OPEN, close: STORE_PICKUP_CLOSE, closed: false },
  saturday: { closed: true },
  sunday: { closed: true },
}

const DAY_LABELS: Array<{ key: keyof typeof DEFAULT_PICKUP_BUSINESS_HOURS; label: string }> = [
  { key: 'monday', label: 'Monday' },
  { key: 'tuesday', label: 'Tuesday' },
  { key: 'wednesday', label: 'Wednesday' },
  { key: 'thursday', label: 'Thursday' },
  { key: 'friday', label: 'Friday' },
  { key: 'saturday', label: 'Saturday' },
  { key: 'sunday', label: 'Sunday' },
]

function formatClock(value: string | undefined, fallback: string): string {
  const raw = String(value || fallback).trim()
  const match = raw.match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return raw
  const hour = Number(match[1])
  const minute = match[2]
  const suffix = hour >= 12 ? 'PM' : 'AM'
  const hour12 = hour % 12 === 0 ? 12 : hour % 12
  return minute === '00' ? `${hour12}:00 ${suffix}` : `${hour12}:${minute} ${suffix}`
}

const LEGACY_CONTACT_HOURS = [
  'Customer Service Hours: Mon–Fri 10am–5pm (Closed on weekends/public holidays)',
  'Customer Service Hours: Mon-Fri 10am-5pm (Closed on weekends/public holidays)',
  'Hours: Mon - Fri: 10am - 5pm AEST (Weekends & Public Holidays Closed)',
]

const LEGACY_PICKUP_DESCRIPTIONS = [
  'Order online and collect from our Mansfield store. We will notify you when it is ready.',
  'Collect from Mansfield store',
]

const LEGACY_PICKUP_DELIVERY_TIMES = [
  'During store business hours',
  'Store hours',
  'Same day pickup (during business hours)',
]

/** Same clock time written in another format ('5:00 PM', '17:00:00') compares equal. */
function clockKey(value: string | undefined): string {
  const raw = String(value || '').trim()
  const h24 = raw.match(/^(\d{1,2}):(\d{2})(?::00)?$/)
  if (h24) return `${h24[1].padStart(2, '0')}:${h24[2]}`
  const h12 = raw.match(/^(\d{1,2}):(\d{2})\s*([AP])M$/i)
  if (!h12) return raw
  const hour = (Number(h12[1]) % 12) + (h12[3].toUpperCase() === 'P' ? 12 : 0)
  return `${String(hour).padStart(2, '0')}:${h12[2]}`
}

function isOpenFromNineUntil(hours: StoreDayHours | undefined, close: string): boolean {
  if (!hours || hours.closed) return false
  return clockKey(hours.open) === '09:00' && clockKey(hours.close) === close
}

/**
 * Upgrade the old seeded week (Mon–Fri 9–5, Sat 9–1, Sun closed) to the Google listing.
 * Only that exact full week is migrated, so admin edits to any day are kept.
 */
export function migrateLegacyPickupBusinessHours(
  hours?: Partial<Record<keyof typeof DEFAULT_PICKUP_BUSINESS_HOURS, StoreDayHours>> | null
): typeof DEFAULT_PICKUP_BUSINESS_HOURS {
  const source = hours && typeof hours === 'object' ? hours : {}
  const isLegacyWeek =
    (['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const).every((day) =>
      isOpenFromNineUntil(source[day], '17:00')
    ) &&
    isOpenFromNineUntil(source.saturday, '13:00') &&
    source.sunday?.closed === true
  if (!isLegacyWeek) {
    return {
      monday: source.monday || DEFAULT_PICKUP_BUSINESS_HOURS.monday,
      tuesday: source.tuesday || DEFAULT_PICKUP_BUSINESS_HOURS.tuesday,
      wednesday: source.wednesday || DEFAULT_PICKUP_BUSINESS_HOURS.wednesday,
      thursday: source.thursday || DEFAULT_PICKUP_BUSINESS_HOURS.thursday,
      friday: source.friday || DEFAULT_PICKUP_BUSINESS_HOURS.friday,
      saturday: source.saturday || DEFAULT_PICKUP_BUSINESS_HOURS.saturday,
      sunday: source.sunday || DEFAULT_PICKUP_BUSINESS_HOURS.sunday,
    }
  }
  return { ...DEFAULT_PICKUP_BUSINESS_HOURS }
}

export function migrateLegacyPickupLocations<T extends { isDefault?: boolean; id?: string; businessHours?: any }>(
  locations: T[] | undefined
): T[] {
  if (!Array.isArray(locations)) return []
  return locations.map((location) => {
    const isMansfield =
      location?.isDefault === true || String(location?.id || '') === 'pickup-mansfield-1'
    if (!isMansfield) return location
    return {
      ...location,
      businessHours: migrateLegacyPickupBusinessHours(location.businessHours),
    }
  })
}

export function migrateLegacyPickupShippingOptions<
  T extends { id?: string; type?: string; description?: string; deliveryTime?: string },
>(options: T[] | undefined): T[] {
  if (!Array.isArray(options)) return []
  return options.map((option) => {
    const isPickup =
      String(option?.id || '') === 'local-pickup' ||
      String(option?.id || '') === 'click-collect-mansfield' ||
      option?.type === 'pickup'
    if (!isPickup) return option
    const description = String(option.description || '').trim()
    const deliveryTime = String(option.deliveryTime || '').trim()
    return {
      ...option,
      description: LEGACY_PICKUP_DESCRIPTIONS.includes(description)
        ? 'Order online and collect from our Mansfield store, Mon–Fri 9am–3pm. We will notify you when it is ready.'
        : option.description,
      deliveryTime: LEGACY_PICKUP_DELIVERY_TIMES.includes(deliveryTime)
        ? STORE_PICKUP_DELIVERY_TIME
        : option.deliveryTime,
    }
  })
}

export function migrateLegacyContactHoursContentItems<
  T extends { section?: string; title?: string; content?: string },
>(items: T[] | undefined): T[] {
  if (!Array.isArray(items)) return []
  return items.map((item) => {
    if (item?.section !== 'refund' || item?.title !== 'Contact Hours') return item
    const content = String(item.content || '').trim()
    if (!LEGACY_CONTACT_HOURS.includes(content)) {
      return item
    }
    return { ...item, content: STORE_HOURS_CUSTOMER_SERVICE }
  })
}

/** Human-readable weekly hours for pickup emails and admin collection messages. */
export function formatPickupBusinessHours(
  hours?: Partial<Record<keyof typeof DEFAULT_PICKUP_BUSINESS_HOURS, StoreDayHours>> | null
): string {
  const source = hours && Object.keys(hours).length > 0 ? hours : DEFAULT_PICKUP_BUSINESS_HOURS
  return DAY_LABELS.map(({ key, label }) => {
    const day = source[key] || DEFAULT_PICKUP_BUSINESS_HOURS[key]
    if (!day || day.closed) return `${label}: Closed`
    return `${label}: ${formatClock(day.open, STORE_PICKUP_OPEN)} - ${formatClock(day.close, STORE_PICKUP_CLOSE)}`
  }).join('\n')
}
