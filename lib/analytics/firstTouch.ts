import {
  classifyTrafficSource,
  isDirectSource,
  parseUtmFromSearch,
  sanitizeReferrer,
  sanitizeUtmValue,
} from './attribution'

export const FIRST_TOUCH_KEY = 'selpic_touch'

export type StoredFirstTouch = {
  utmSource: string
  utmMedium: string
  utmCampaign: string
  utmContent: string
  utmTerm: string
  referrer: string
  landingPath: string
  capturedAt: number
}

function readStoredTouch(): StoredFirstTouch | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(FIRST_TOUCH_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredFirstTouch>
    if (!parsed || typeof parsed !== 'object') return null
    return {
      utmSource: sanitizeUtmValue(parsed.utmSource || ''),
      utmMedium: sanitizeUtmValue(parsed.utmMedium || ''),
      utmCampaign: sanitizeUtmValue(parsed.utmCampaign || ''),
      utmContent: sanitizeUtmValue(parsed.utmContent || ''),
      utmTerm: sanitizeUtmValue(parsed.utmTerm || ''),
      referrer: sanitizeReferrer(parsed.referrer || ''),
      landingPath: typeof parsed.landingPath === 'string' && parsed.landingPath.startsWith('/')
        ? parsed.landingPath.slice(0, 200)
        : '/',
      capturedAt: typeof parsed.capturedAt === 'number' ? parsed.capturedAt : 0,
    }
  } catch {
    return null
  }
}

function writeStoredTouch(touch: StoredFirstTouch): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(touch))
  } catch {
    // Ignore private-mode quota errors; pageview can still send the current hit.
  }
}

function currentHit(landingPath: string, search: string, referrer: string): StoredFirstTouch {
  const utm = parseUtmFromSearch(search)
  return {
    utmSource: utm.source,
    utmMedium: utm.medium,
    utmCampaign: utm.campaign,
    utmContent: utm.content,
    utmTerm: utm.term,
    referrer,
    landingPath,
    capturedAt: Date.now(),
  }
}

function classifiedFromTouch(touch: StoredFirstTouch) {
  return classifyTrafficSource({
    utm_source: touch.utmSource,
    utm_medium: touch.utmMedium,
    utm_campaign: touch.utmCampaign,
    utm_content: touch.utmContent,
    utm_term: touch.utmTerm,
    referrer: touch.referrer,
  })
}

/**
 * Persist first-touch attribution for this browser.
 * A later Direct/internal navigation keeps the original source.
 * A later UTM landing upgrades a Direct first visit so ad clicks are not lost.
 */
export function captureAndGetFirstTouch(input?: {
  landingPath?: string
  search?: string
  referrer?: string
}): StoredFirstTouch {
  const landingPath =
    input?.landingPath ||
    (typeof window !== 'undefined' ? window.location.pathname || '/' : '/')
  const search =
    input?.search ?? (typeof window !== 'undefined' ? window.location.search || '' : '')
  const referrer = sanitizeReferrer(
    input?.referrer ?? (typeof document !== 'undefined' ? document.referrer || '' : '')
  )

  const hit = currentHit(landingPath, search, referrer)
  const stored = readStoredTouch()
  if (!stored) {
    writeStoredTouch(hit)
    return hit
  }

  if (hit.utmSource && isDirectSource(classifiedFromTouch(stored))) {
    writeStoredTouch(hit)
    return hit
  }

  return stored
}

export function firstTouchPageviewFields(touch: StoredFirstTouch): {
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  utmContent?: string
  utmTerm?: string
  referrer?: string
  landingPath?: string
} {
  return {
    utmSource: touch.utmSource || undefined,
    utmMedium: touch.utmMedium || undefined,
    utmCampaign: touch.utmCampaign || undefined,
    utmContent: touch.utmContent || undefined,
    utmTerm: touch.utmTerm || undefined,
    referrer: touch.referrer || undefined,
    landingPath: touch.landingPath || undefined,
  }
}
